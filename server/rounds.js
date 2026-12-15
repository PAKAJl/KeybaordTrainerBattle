const fs = require('fs');
const path = require('path');
const { nanoid } = require('nanoid');
const { loadItemDefinitions } = require('./services/itemService');
const { logger } = require('./lib/logger');

const RARITY_ORDER = ['common', 'uncommon', 'rare', 'unique', 'legendary'];
function nextRarity(rarity) {
  const i = RARITY_ORDER.indexOf(rarity);
  if (i < 0 || i >= RARITY_ORDER.length - 1) return null;
  return RARITY_ORDER[i + 1];
}

const TICK_INTERVAL_MS = 1000;
const BOSSES_DIR = path.join(__dirname, '..', 'public', 'bosses');
const ALLOWED_IMAGE_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp', '.svg', '.gif']);
const BASE_DROP_CHANCE = 0.05; // ~1 item per 20 correct keypresses (global roll)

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

function clamp(n, min, max) { return Math.min(max, Math.max(min, n)); }
function round1(n) { return Math.round(n * 10) / 10; }

function getPlayerModifiers(items) {
  let damageAdd = 0;
  let autoDamagePerSec = 0;
  let critChanceAdd = 0;
  let damageMultiplier = 1;
  let critMultiplier = 1;
  let autoDamageMultiplier = 1;
  for (const it of items || []) {
    damageAdd += Number(it.damageAdd) || 0;
    autoDamagePerSec += Number(it.autoDamagePerSec) || 0;
    critChanceAdd += Number(it.critChanceAdd) || 0;
    if (Number(it.damageMultiplier) > 0) damageMultiplier *= Number(it.damageMultiplier);
    if (Number(it.critMultiplier) > 0) critMultiplier *= Number(it.critMultiplier);
    if (Number(it.autoDamageMultiplier) > 0) autoDamageMultiplier *= Number(it.autoDamageMultiplier);
  }
  return { damageAdd, autoDamagePerSec, critChanceAdd, damageMultiplier, critMultiplier, autoDamageMultiplier };
}

function computeHitDamage({ cpm, streak, accuracy, mods }) {
  const safeCpm = Math.max(0, Number(cpm) || 0);
  const safeStreak = Math.max(0, Number(streak) || 0);
  const safeAccuracy = clamp(Number(accuracy) || 0, 0, 100);
  const accuracyFactor = safeAccuracy / 100;
  const base = (safeCpm + safeStreak) * accuracyFactor;
  const pre = base + (mods.damageAdd || 0);
  const critChance = clamp(accuracyFactor / 2 + (mods.critChanceAdd || 0), 0, 0.95);
  const crit = Math.random() < critChance;
  const critMult = 3 * (mods.critMultiplier || 1);
  const damage = round1(pre * (mods.damageMultiplier || 1) * (crit ? critMult : 1));
  return { damage, crit, critChance, base: round1(base) };
}

class RoundManager {
  constructor(io) {
    this.io = io;
    this.round = null;
    this.tickTimer = null;
  }

  isActive() { return Boolean(this.round && this.round.status === 'active'); }
  current() { return this._state(); }

  start(bossConfig = {}) {
    if (this.isActive()) return this.current();

    const name = String(bossConfig.name || '').trim();
    const image = String(bossConfig.image || '').trim();
    const maxHp = Number(bossConfig.maxHp);
    const regen = Number(bossConfig.regen);

    if (!name) throw new Error('Укажите имя босса');
    if (name.length > 40) throw new Error('Имя босса слишком длинное (макс. 40)');
    if (!Number.isFinite(maxHp) || maxHp <= 0) throw new Error('Здоровье босса должно быть больше 0');
    if (maxHp > 100000000) throw new Error('Слишком большое здоровье босса');
    if (!Number.isFinite(regen) || regen < 0) throw new Error('Регенерация не может быть отрицательной');
    if (regen > 1000000) throw new Error('Слишком большая регенерация');
    if (!isAllowedBossImage(image)) throw new Error('Выберите картинку босса из списка');

    this.round = {
      id: nanoid(8),
      startedAt: new Date(),
      status: 'active',
      totalChars: 0,
      totalDamage: 0,
      boss: {
        name,
        image: normalizeBossImage(image),
        maxHp: Math.round(maxHp),
        hp: Math.round(maxHp),
        regen: round1(regen),
        defeated: false
      },
      itemDefs: loadItemDefinitions(),
      participants: new Map() // userId -> { alias, chars, damage, cpm, accuracy, streak, crits, hits, items }
    };

    this.io.emit('round:started', this._state());
    this._startTicking();
    logger.info('round started', {
      roundId: this.round.id,
      boss: name,
      maxHp,
      regen,
      items: this.round.itemDefs.length
    });
    return this.current();
  }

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
      autoDamageMultiplier: def.autoDamageMultiplier
    };
  }

  _mergeItems(player) {
    // Merge 5 items of same rarity (except legendary) into 1 random item of next rarity.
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
        // pool of next rarity defs; fallback to any higher rarity if none
        let pool = defs.filter((d) => d.rarity === nr);
        if (!pool.length) {
          for (let i = RARITY_ORDER.indexOf(nr) + 1; i < RARITY_ORDER.length; i++) {
            pool = defs.filter((d) => d.rarity === RARITY_ORDER[i]);
            if (pool.length) break;
          }
        }
        if (!pool.length) continue; // cannot merge without target def
        // consume 5 items of this rarity
        const consumed = [];
        const keep = [];
        let removed = 0;
        for (const it of player.items) {
          if (it.rarity === rarity && removed < 5) { consumed.push(it.uid); removed += 1; }
          else keep.push(it);
        }
        player.items = keep;
        const def = pool[Math.floor(Math.random() * pool.length)];
        const merged = this._makeItemInstance(def);
        player.items.push(merged);
        merges.push({ fromRarity: rarity, toRarity: merged.rarity, consumed, item: merged });
        changed = true;
        break; // restart scan (cascades)
      }
    }
    return merges;
  }

  _rollItemDrop(player) {
    if (!this.round) return null;
    const defs = this.round.itemDefs || [];
    if (!defs.length) return null;
    const avgItems = this._avgItems();
    const playerItems = (player.items || []).length;
    // Redistribution: fewer items => higher chance. Equal => factor 1.
    const factor = clamp((avgItems + 1) / (playerItems + 1), 0.25, 2.5);

    // One global roll per keypress (stable regardless of item pool size).
    const dropChance = clamp(BASE_DROP_CHANCE * factor, 0.01, 0.12);
    if (Math.random() >= dropChance) return null;

    // Pick one item by weight (dropChance in JSON is used as relative weight).
    let totalWeight = 0;
    const weights = defs.map((def) => {
      const w = Math.max(0, Number(def.dropChance) || 0);
      totalWeight += w;
      return w;
    });
    if (totalWeight <= 0) return null;

    let roll = Math.random() * totalWeight;
    let chosen = defs[defs.length - 1];
    for (let i = 0; i < defs.length; i += 1) {
      roll -= weights[i];
      if (roll <= 0) { chosen = defs[i]; break; }
    }

    const instance = this._makeItemInstance(chosen);
    player.items.push(instance);
    return instance;
  }

  addHit({ userId, alias, chars = 0, cpm = 0, accuracy = 0, streak = 0 }) {
    if (!this.isActive() || !userId) return null;
    const count = clamp(Math.floor(Number(chars) || 0), 0, 50);
    if (count <= 0) return null;

    let p = this.round.participants.get(userId);
    if (!p) {
      p = { alias: alias || 'Аноним', chars: 0, damage: 0, cpm: 0, accuracy: 0, streak: 0, crits: 0, hits: 0, items: [] };
      this.round.participants.set(userId, p);
    }
    if (alias) p.alias = alias;
    p.cpm = Math.round(Number(cpm) || 0);
    p.accuracy = Math.round(clamp(Number(accuracy) || 0, 0, 100));
    p.streak = Math.max(0, Math.floor(Number(streak) || 0));

    let totalDamage = 0;
    let critCount = 0;
    const dropped = [];
    for (let i = 0; i < count; i += 1) {
      const perCharStreak = Math.max(0, p.streak - (count - 1 - i));
      const mods = getPlayerModifiers(p.items);
      const hit = computeHitDamage({ cpm: p.cpm, streak: perCharStreak, accuracy: p.accuracy, mods });
      totalDamage += hit.damage;
      if (hit.crit) critCount += 1;

      // Roll item drop for this correct keypress
      const drop = this._rollItemDrop(p);
      if (drop) dropped.push(drop);
    }
    totalDamage = round1(totalDamage);

    p.chars += count;
    p.hits += count;
    p.damage = round1(p.damage + totalDamage);
    p.crits += critCount;
    this.round.totalChars += count;
    this.round.totalDamage = round1(this.round.totalDamage + totalDamage);

    if (!this.round.boss.defeated) {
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

    // Emit item drops (separately, so client can animate)
    for (const item of dropped) {
      this.io.emit('item:drop', { userId, alias: p.alias, item });
    }

    // Merge 5 same-rarity (non-legendary) into 1 random higher rarity
    if (dropped.length > 0) {
      const merges = this._mergeItems(p);
      for (const m of merges) {
        this.io.emit('item:merge', { userId, alias: p.alias, ...m });
      }
    }
    return { ...payload, dropped };
  }

  applyRegen() {
    if (!this.round || this.round.boss.defeated) return;
    if (this.round.status !== 'active') return;
    const regen = Number(this.round.boss.regen) || 0;
    if (regen <= 0) return;
    this.round.boss.hp = round1(Math.min(this.round.boss.maxHp, this.round.boss.hp + regen));
  }

  applyAutoDamage() {
    if (!this.round || this.round.boss.defeated) return;
    if (this.round.status !== 'active') return;
    let totalAuto = 0;
    const perUser = [];
    for (const [userId, p] of this.round.participants.entries()) {
      const mods = getPlayerModifiers(p.items);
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
    // Notify clients about auto-damage (for UI feedback / boss hp sync)
    this.io.emit('boss:auto', {
      totalDamage: round1(totalAuto),
      bossHp: this.round.boss.hp,
      bossMaxHp: this.round.boss.maxHp,
      perUser
    });
  }

  tickPayload() { return this._state(); }

  finish(label) {
    if (!this.round || (this.round.status !== 'active' && this.round.status !== 'victory')) return null;
    const state = this._state();
    this.round.status = 'finished';
    this._stopTicking();
    this.io.emit('round:finished', { id: state.id, label, boss: state.boss });
    logger.info('round finished', {
      roundId: state.id,
      label,
      totalChars: this.round.totalChars,
      totalDamage: this.round.totalDamage,
      participantsCount: state.participants.length
    });

    const active = state.participants
      .filter((p) => p.chars > 0 || p.damage > 0)
      .map((p) => ({
        alias: p.alias,
        userId: p.userId,
        chars: p.chars,
        damage: p.damage,
        cpm: p.cpm,
        accuracy: p.accuracy,
        crits: p.crits,
        itemsCount: (p.items || []).length,
        share: p.share
      }));

    const avg = (key) => active.length ? Math.round(active.reduce((s, p) => s + (Number(p[key]) || 0), 0) / active.length) : 0;

    const snapshot = {
      label,
      startedAt: this.round.startedAt,
      finishedAt: new Date(),
      totalChars: this.round.totalChars,
      totalDamage: this.round.totalDamage,
      participantsCount: active.length,
      avgCpm: avg('cpm'),
      avgAccuracy: avg('accuracy'),
      boss: { ...this.round.boss },
      participants: active
    };
    this.round = null;
    return snapshot;
  }

  _state() {
    if (!this.round) {
      return { active: false, totalChars: 0, totalDamage: 0, boss: null, participants: [] };
    }
    const totalDamage = this.round.totalDamage || 0;
    const participants = [...this.round.participants.entries()]
      .map(([userId, p]) => ({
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
      }))
      .sort((a, b) => b.damage - a.damage || b.chars - a.chars);

    return {
      active: this.round.status === 'active',
      victory: this.round.status === 'victory',
      status: this.round.status,
      id: this.round.id,
      startedAt: this.round.startedAt,
      totalChars: this.round.totalChars,
      totalDamage: totalDamage,
      boss: { ...this.round.boss },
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
    if (this.tickTimer) { clearInterval(this.tickTimer); this.tickTimer = null; }
  }
}

RoundManager.listBossImages = listBossImages;
RoundManager.isAllowedBossImage = isAllowedBossImage;
module.exports = RoundManager;
