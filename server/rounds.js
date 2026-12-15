const fs = require('fs');
const path = require('path');
const { nanoid } = require('nanoid');
const { logger } = require('./lib/logger');
const { AppError } = require('./middleware/errors');
const { loadItemDefinitions } = require('./services/itemService');

const RARITY_ORDER = ['common', 'uncommon', 'rare', 'unique', 'legendary'];

function nextRarity(rarity) {
  const i = RARITY_ORDER.indexOf(rarity);
  if (i < 0 || i >= RARITY_ORDER.length - 1) return null;
  return RARITY_ORDER[i + 1];
}

const TICK_INTERVAL_MS = 1000;
const BOSSES_DIR = path.join(__dirname, '..', 'public', 'bosses');
const ALLOWED_IMAGE_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp', '.svg', '.gif']);
const BASE_DROP_CHANCE = 0.05; // ~1 item per 20 correct keypresses
const MAX_BOSS_HP = 100000000;
const MAX_BOSS_REGEN = 1000000;
const MAX_CHARS_PER_BATCH = 50;

function listBossImages() {
  try {
    if (!fs.existsSync(BOSSES_DIR)) return [];
    return fs
      .readdirSync(BOSSES_DIR)
      .filter((name) => ALLOWED_IMAGE_EXT.has(path.extname(name).toLowerCase()))
      .sort((a, b) => a.localeCompare(b, 'ru'))
      .map((file) => ({ file, url: `/public/bosses/${encodeURIComponent(file)}` }));
  } catch {
    return [];
  }
}

function isAllowedBossImage(image) {
  if (typeof image !== 'string' || !image) return false;
  const clean = image.replace(/^\/public\/bosses\//, '');
  if (clean !== path.basename(clean)) return false;
  const ext = path.extname(clean).toLowerCase();
  if (!ALLOWED_IMAGE_EXT.has(ext)) return false;
  return fs.existsSync(path.join(BOSSES_DIR, clean));
}

function normalizeBossImage(image) {
  const clean = String(image || '').replace(/^\/public\/bosses\//, '');
  return `/public/bosses/${clean}`;
}

function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n));
}

function round1(n) {
  return Math.round(n * 10) / 10;
}

function getPlayerModifiers(items, accountMods = {}) {
  let damageAdd = 0;
  let autoDamagePerSec = 0;
  let critChanceAdd = 0;
  let damageMultiplier = 1;
  let critMultiplier = 1;
  let autoDamageMultiplier = 1;
  let streakMultiplier = 1;
  let regenReduction = 0;
  let dropChanceMultiplier = 1;
  for (const it of items || []) {
    damageAdd += Number(it.damageAdd) || 0;
    autoDamagePerSec += Number(it.autoDamagePerSec) || 0;
    critChanceAdd += Number(it.critChanceAdd) || 0;
    regenReduction += Number(it.regenReduction) || 0;
    if (Number(it.damageMultiplier) > 0) damageMultiplier *= Number(it.damageMultiplier);
    if (Number(it.critMultiplier) > 0) critMultiplier *= Number(it.critMultiplier);
    if (Number(it.autoDamageMultiplier) > 0) autoDamageMultiplier *= Number(it.autoDamageMultiplier);
    if (Number(it.streakMultiplier) > 0) streakMultiplier *= Number(it.streakMultiplier);
    if (Number(it.dropChanceMultiplier) > 0) dropChanceMultiplier *= Number(it.dropChanceMultiplier);
  }
  // Small permanent account buffs from completed quests (already capped server-side).
  const acct = accountMods && typeof accountMods === 'object' ? accountMods : {};
  critChanceAdd += Number(acct.critChanceAdd) || 0;
  regenReduction += Number(acct.regenReduction) || 0;
  if (Number(acct.damageMultiplier) > 0) damageMultiplier *= Number(acct.damageMultiplier);
  if (Number(acct.critMultiplier) > 0) critMultiplier *= Number(acct.critMultiplier);
  if (Number(acct.autoDamageMultiplier) > 0) autoDamageMultiplier *= Number(acct.autoDamageMultiplier);
  if (Number(acct.streakMultiplier) > 0) streakMultiplier *= Number(acct.streakMultiplier);
  if (Number(acct.dropChanceMultiplier) > 0) dropChanceMultiplier *= Number(acct.dropChanceMultiplier);
  return {
    damageAdd,
    autoDamagePerSec,
    critChanceAdd,
    damageMultiplier,
    critMultiplier,
    autoDamageMultiplier,
    streakMultiplier,
    regenReduction: clamp(regenReduction, 0, 0.5),
    dropChanceMultiplier
  };
}

function computeHitDamage({ cpm, streak, accuracy, mods, random = Math.random }) {
  const safeCpm = Math.max(0, Number(cpm) || 0);
  const safeStreak = Math.max(0, Number(streak) || 0);
  const safeAccuracy = clamp(Number(accuracy) || 0, 0, 100);
  const accuracyFactor = safeAccuracy / 100;
  const streakFactor = Number(mods.streakMultiplier) > 0 ? Number(mods.streakMultiplier) : 1;
  const base = (safeCpm + safeStreak * streakFactor) * accuracyFactor;
  const pre = base + (mods.damageAdd || 0);
  const critChance = clamp(accuracyFactor / 2 + (mods.critChanceAdd || 0), 0, 0.95);
  const crit = random() < critChance;
  const critMult = 3 * (mods.critMultiplier || 1);
  const damage = round1(pre * (mods.damageMultiplier || 1) * (crit ? critMult : 1));
  return { damage, crit, critChance, base: round1(base) };
}

// In-memory manager for the currently active round (session).
// Two modes:
//  - classic: only chars / speed / accuracy (no boss);
//  - boss battle: a boss with HP (and optional regen), damage per keystroke,
//    crits, item drops and item merges.
// Emits: popup { alias, chars } (classic), boss:hit, boss:auto, boss:defeated,
//        item:drop, item:merge, tick, round:started, round:finished.
class RoundManager {
  constructor(io, options = {}) {
    this.io = io;
    this.round = null;
    this.tickTimer = null;
    this.random = typeof options.random === 'function' ? options.random : Math.random;
  }

  isActive() {
    return Boolean(this.round && this.round.status === 'active');
  }

  // Active or already won but not finished yet.
  isOpen() {
    return Boolean(this.round && (this.round.status === 'active' || this.round.status === 'victory'));
  }

  current() {
    return this._state();
  }

  tickPayload() {
    return this._state();
  }

  start(bossConfig) {
    if (this.isOpen()) return this.current();

    let boss = null;
    let itemDefs = [];

    if (bossConfig !== undefined && bossConfig !== null) {
      const cfg = typeof bossConfig === 'object' ? bossConfig : {};
      const name = String(cfg.name || '').trim();
      const image = String(cfg.image || '').trim();
      const maxHp = Number(cfg.maxHp);
      const regenRaw = cfg.regen === undefined || cfg.regen === null || cfg.regen === '' ? 0 : Number(cfg.regen);

      if (!name) throw new AppError(400, 'invalid_boss', 'Укажите имя босса');
      if (name.length > 40) throw new AppError(400, 'invalid_boss', 'Имя босса слишком длинное (макс. 40)');
      if (!Number.isFinite(maxHp) || maxHp <= 0) {
        throw new AppError(400, 'invalid_boss', 'Здоровье босса должно быть больше 0');
      }
      if (maxHp > MAX_BOSS_HP) throw new AppError(400, 'invalid_boss', 'Слишком большое здоровье босса');
      if (!Number.isFinite(regenRaw) || regenRaw < 0) {
        throw new AppError(400, 'invalid_boss', 'Регенерация не может быть отрицательной');
      }
      if (regenRaw > MAX_BOSS_REGEN) throw new AppError(400, 'invalid_boss', 'Слишком большая регенерация');
      if (!isAllowedBossImage(image)) {
        throw new AppError(400, 'invalid_boss', 'Выберите картинку босса из списка');
      }

      const hp = Math.round(maxHp);
      boss = {
        name,
        image: normalizeBossImage(image),
        maxHp: hp,
        hp,
        regen: round1(regenRaw),
        defeated: false
      };
      itemDefs = loadItemDefinitions();
    }

    this.round = {
      id: nanoid(8),
      startedAt: new Date(),
      status: 'active',
      totalChars: 0,
      totalDamage: 0,
      boss,
      itemDefs,
      participants: new Map() // userId -> { alias, chars, cpm, accuracy, ... }
    };

    this.io.emit('round:started', this._state());
    this._startTicking();
    logger.info('round started', {
      roundId: this.round.id,
      boss: boss ? boss.name : null,
      hp: boss ? boss.maxHp : null,
      regen: boss ? boss.regen : null,
      items: itemDefs.length
    });
    return this.current();
  }

  // ================= Classic (no boss) =================
  _addClassicTyping({ userId, alias, chars, cpm, accuracy }) {
    let p = this.round.participants.get(userId);
    if (!p) {
      p = { alias: alias || 'Аноним', chars: 0, cpm: 0, accuracy: 0 };
      this.round.participants.set(userId, p);
    }
    if (alias) p.alias = alias;
    p.chars += chars;
    p.cpm = Math.round(cpm);
    p.accuracy = Math.round(accuracy);
    this.round.totalChars += chars;

    // Kahoot-style floating label with the student's pseudonym
    this.io.emit('popup', { alias: p.alias, chars });
  }

  // ================= Boss battle =================
  _avgItems() {
    if (!this.round || this.round.participants.size === 0) return 0;
    let sum = 0;
    for (const p of this.round.participants.values()) sum += (p.items || []).length;
    return sum / this.round.participants.size;
  }

  _makeItemInstance(def) {
    return {
      uid: nanoid(6),
      id: def.id,
      name: def.name,
      rarity: def.rarity,
      image: def.image,
      damageMultiplier: def.damageMultiplier,
      damageAdd: def.damageAdd,
      autoDamagePerSec: def.autoDamagePerSec,
      critChanceAdd: def.critChanceAdd,
      critMultiplier: def.critMultiplier,
      autoDamageMultiplier: def.autoDamageMultiplier,
      streakMultiplier: def.streakMultiplier,
      regenReduction: def.regenReduction,
      dropChanceMultiplier: def.dropChanceMultiplier
    };
  }

  // Merge 5 items of the same rarity (except legendary) into 1 random item of the next rarity.
  _mergeItems(player) {
    const merges = [];
    if (!this.round) return merges;
    const defs = this.round.itemDefs || [];
    let changed = true;
    while (changed) {
      changed = false;
      for (const rarity of RARITY_ORDER) {
        if (rarity === 'legendary') continue;
        const nr = nextRarity(rarity);
        if (!nr) continue;
        const same = (player.items || []).filter((it) => it.rarity === rarity);
        if (same.length < 5) continue;
        let pool = defs.filter((d) => d.rarity === nr);
        if (!pool.length) {
          for (let i = RARITY_ORDER.indexOf(nr) + 1; i < RARITY_ORDER.length; i++) {
            pool = defs.filter((d) => d.rarity === RARITY_ORDER[i]);
            if (pool.length) break;
          }
        }
        if (!pool.length) continue; // cannot merge without target def
        const consumed = [];
        const keep = [];
        let removed = 0;
        for (const it of player.items) {
          if (it.rarity === rarity && removed < 5) {
            consumed.push(it.uid);
            removed += 1;
          } else {
            keep.push(it);
          }
        }
        player.items = keep;
        const def = pool[Math.floor(this.random() * pool.length)];
        const merged = this._makeItemInstance(def);
        player.items.push(merged);
        merges.push({ fromRarity: rarity, toRarity: merged.rarity, consumed, item: merged });
        changed = true;
        break; // restart scanning so merges can cascade
      }
    }
    return merges;
  }

  _rollItemDrop(player, accountMods = {}) {
    if (!this.round) return null;
    const defs = this.round.itemDefs || [];
    if (!defs.length) return null;
    const avgItems = this._avgItems();
    const playerItems = (player.items || []).length;
    // Redistribution: fewer items => higher chance. Equal => factor 1.
    const factor = clamp((avgItems + 1) / (playerItems + 1), 0.25, 2.5);
    // Item/buff drop bonuses are capped so loot never explodes.
    const dropBonus = clamp(getPlayerModifiers(player.items, accountMods).dropChanceMultiplier, 0.5, 2.5);
    const dropChance = clamp(BASE_DROP_CHANCE * factor * dropBonus, 0.01, 0.18);
    if (this.random() >= dropChance) return null;

    let totalWeight = 0;
    const weights = defs.map((def) => {
      const w = Math.max(0, Number(def.dropChance) || 0);
      totalWeight += w;
      return w;
    });
    if (totalWeight <= 0) return null;

    let roll = this.random() * totalWeight;
    let chosen = defs[defs.length - 1];
    for (let i = 0; i < defs.length; i += 1) {
      roll -= weights[i];
      if (roll <= 0) {
        chosen = defs[i];
        break;
      }
    }

    const instance = this._makeItemInstance(chosen);
    player.items.push(instance);
    return instance;
  }

  _addBossTyping({ userId, alias, chars, cpm, accuracy, streak, accountMods }) {
    const count = clamp(Math.floor(Number(chars) || 0), 0, MAX_CHARS_PER_BATCH);
    if (count <= 0) return null;

    let p = this.round.participants.get(userId);
    if (!p) {
      p = {
        alias: alias || 'Аноним',
        chars: 0,
        damage: 0,
        cpm: 0,
        accuracy: 0,
        streak: 0,
        crits: 0,
        hits: 0,
        items: [],
        accountMods: {}
      };
      this.round.participants.set(userId, p);
    }
    if (accountMods && typeof accountMods === 'object') p.accountMods = accountMods;
    if (alias) p.alias = alias;
    p.cpm = Math.round(Number(cpm) || 0);
    p.accuracy = Math.round(clamp(Number(accuracy) || 0, 0, 100));
    p.streak = Math.max(0, Math.floor(Number(streak) || 0));

    let totalDamage = 0;
    let critCount = 0;
    const dropped = [];
    for (let i = 0; i < count; i += 1) {
      const perCharStreak = Math.max(0, p.streak - (count - 1 - i));
      const mods = getPlayerModifiers(p.items, p.accountMods);
      const hit = computeHitDamage({
        cpm: p.cpm,
        streak: perCharStreak,
        accuracy: p.accuracy,
        mods,
        random: this.random
      });
      totalDamage += hit.damage;
      if (hit.crit) critCount += 1;

      const drop = this._rollItemDrop(p, p.accountMods);
      if (drop) dropped.push(drop);
    }
    totalDamage = round1(totalDamage);

    p.chars += count;
    p.hits += count;
    p.damage = round1(p.damage + totalDamage);
    p.crits += critCount;
    this.round.totalChars += count;
    this.round.totalDamage = round1(this.round.totalDamage + totalDamage);

    if (this.round.boss && !this.round.boss.defeated) {
      this.round.boss.hp = round1(Math.max(0, this.round.boss.hp - totalDamage));
      if (this.round.boss.hp <= 0) {
        this.round.boss.hp = 0;
        this.round.boss.defeated = true;
        this.round.status = 'victory';
        this._stopTicking();
        logger.info('boss defeated', { roundId: this.round.id });
        this.io.emit('boss:defeated', this._state());
      }
    }

    const payload = {
      alias: p.alias,
      userId,
      damage: totalDamage,
      crit: critCount > 0,
      crits: critCount,
      hits: count,
      bossHp: this.round.boss.hp,
      bossMaxHp: this.round.boss.maxHp,
      defeated: this.round.boss.defeated
    };
    this.io.emit('boss:hit', payload);

    for (const item of dropped) {
      this.io.emit('item:drop', { userId, alias: p.alias, item });
    }

    if (dropped.length > 0) {
      const merges = this._mergeItems(p);
      for (const m of merges) {
        this.io.emit('item:merge', { userId, alias: p.alias, ...m });
      }
    }
    return { ...payload, dropped };
  }

  addTyping({ userId, alias, chars = 0, cpm = 0, accuracy = 0, streak = 0, accountMods }) {
    if (!this.isActive() || !userId || chars <= 0) return null;
    if (this.round.boss) {
      return this._addBossTyping({ userId, alias, chars, cpm, accuracy, streak, accountMods });
    }
    this._addClassicTyping({ userId, alias, chars, cpm, accuracy });
    return null;
  }

  applyRegen() {
    if (!this.round || !this.round.boss || this.round.boss.defeated) return;
    if (this.round.status !== 'active') return;
    const regen = Number(this.round.boss.regen) || 0;
    if (regen <= 0) return;
    // Item/buff regen weakening stacks across active participants but is capped.
    let reduction = 0;
    for (const p of this.round.participants.values()) {
      reduction += getPlayerModifiers(p.items, p.accountMods).regenReduction;
    }
    reduction = clamp(reduction, 0, 0.4);
    const effectiveRegen = round1(regen * (1 - reduction));
    if (effectiveRegen <= 0) return;
    this.round.boss.hp = round1(Math.min(this.round.boss.maxHp, this.round.boss.hp + effectiveRegen));
  }

  applyAutoDamage() {
    if (!this.round || !this.round.boss || this.round.boss.defeated) return;
    if (this.round.status !== 'active') return;
    let totalAuto = 0;
    const perUser = [];
    for (const [userId, p] of this.round.participants.entries()) {
      const mods = getPlayerModifiers(p.items, p.accountMods);
      const auto = (mods.autoDamagePerSec || 0) * (mods.autoDamageMultiplier || 1);
      if (auto <= 0) continue;
      const dmg = round1(auto);
      p.damage = round1((p.damage || 0) + dmg);
      totalAuto += dmg;
      perUser.push({ userId, alias: p.alias, damage: dmg });
    }
    if (totalAuto <= 0) return;
    this.round.totalDamage = round1(this.round.totalDamage + totalAuto);
    this.round.boss.hp = round1(Math.max(0, this.round.boss.hp - totalAuto));
    if (this.round.boss.hp <= 0) {
      this.round.boss.hp = 0;
      this.round.boss.defeated = true;
      this.round.status = 'victory';
      this._stopTicking();
      logger.info('boss defeated by auto-damage', { roundId: this.round.id });
      this.io.emit('boss:defeated', this._state());
    }
    this.io.emit('boss:auto', {
      totalDamage: round1(totalAuto),
      bossHp: this.round.boss.hp,
      bossMaxHp: this.round.boss.maxHp,
      perUser
    });
  }

  // Finishes the open round (active or won) and returns the snapshot for persistence.
  finish(label) {
    if (!this.isOpen()) return null;
    const state = this._state();
    const boss = this.round.boss;
    this.round.status = 'finished';
    this._stopTicking();
    const finishPayload = boss
      ? { id: state.id, label, boss: state.boss }
      : { id: state.id, label };
    this.io.emit('round:finished', finishPayload);
    logger.info('round finished', {
      roundId: state.id,
      label,
      totalChars: state.totalChars,
      totalDamage: state.totalDamage,
      boss: boss ? boss.name : null,
      bossDefeated: boss ? boss.defeated : null,
      participantsCount: state.participants.length
    });

    const active = state.participants
      .filter((p) => p.chars > 0 || (p.damage || 0) > 0)
      .map((p) =>
        boss
          ? {
              alias: p.alias,
              userId: p.userId,
              chars: p.chars,
              damage: p.damage,
              cpm: p.cpm,
              accuracy: p.accuracy,
              crits: p.crits,
              itemsCount: p.itemsCount,
              share: p.share
            }
          : {
              alias: p.alias,
              userId: p.userId,
              chars: p.chars,
              cpm: p.cpm,
              accuracy: p.accuracy,
              share: p.share
            }
      );
    const avg = (key) =>
      active.length ? Math.round(active.reduce((s, p) => s + (Number(p[key]) || 0), 0) / active.length) : 0;

    const snapshot = {
      label,
      startedAt: this.round.startedAt,
      finishedAt: new Date(),
      totalChars: this.round.totalChars,
      participantsCount: active.length,
      avgCpm: avg('cpm'),
      avgAccuracy: avg('accuracy'),
      participants: active
    };
    if (boss) {
      snapshot.totalDamage = this.round.totalDamage;
      snapshot.boss = { ...boss };
    }
    this.round = null;
    return snapshot;
  }

  _state() {
    if (!this.round) {
      return {
        active: false,
        victory: false,
        status: 'idle',
        totalChars: 0,
        totalDamage: 0,
        boss: null,
        participants: []
      };
    }
    const round = this.round;
    const hasBoss = Boolean(round.boss);
    const totalChars = round.totalChars;
    const totalDamage = round.totalDamage || 0;

    const participants = [...round.participants.entries()]
      .map(([userId, p]) => {
        if (!hasBoss) {
          return {
            userId,
            alias: p.alias,
            chars: p.chars,
            cpm: p.cpm,
            accuracy: p.accuracy,
            share: totalChars > 0 ? Math.round((p.chars / totalChars) * 1000) / 10 : 0
          };
        }
        return {
          userId,
          alias: p.alias,
          chars: p.chars,
          damage: p.damage,
          cpm: p.cpm,
          accuracy: p.accuracy,
          streak: p.streak,
          crits: p.crits,
          items: p.items || [],
          itemsCount: (p.items || []).length,
          share: totalDamage > 0 ? Math.round((p.damage / totalDamage) * 1000) / 10 : 0
        };
      })
      .sort((a, b) =>
        hasBoss ? b.damage - a.damage || b.chars - a.chars : b.chars - a.chars
      );

    return {
      active: round.status === 'active',
      victory: round.status === 'victory',
      status: round.status,
      id: round.id,
      startedAt: round.startedAt,
      totalChars,
      totalDamage,
      boss: round.boss ? { ...round.boss } : null,
      participants
    };
  }

  _startTicking() {
    this._stopTicking();
    this.tickTimer = setInterval(() => {
      if (!this.round) return this._stopTicking();
      if (this.round.status === 'active') {
        this.applyRegen();
        this.applyAutoDamage();
      }
      this.io.emit('tick', this._state());
      if (this.round.status === 'finished') this._stopTicking();
    }, TICK_INTERVAL_MS);
  }

  _stopTicking() {
    if (this.tickTimer) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
  }
}

RoundManager.listBossImages = listBossImages;
RoundManager.isAllowedBossImage = isAllowedBossImage;
RoundManager.computeHitDamage = computeHitDamage;
RoundManager.getPlayerModifiers = getPlayerModifiers;

module.exports = RoundManager;
