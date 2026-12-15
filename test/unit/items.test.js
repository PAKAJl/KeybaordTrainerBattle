const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadItemDefinitions } = require('../../server/services/itemService');
const RoundManager = require('../../server/rounds');

test('all bundled items load with paired images and balanced new effect fields', () => {
  const defs = loadItemDefinitions();
  const byId = new Map(defs.map((d) => [d.id, d]));
  const expectedNew = [
    'linen_band',
    'spark_charm',
    'moss_shield',
    'wind_feather',
    'ember_ring',
    'warden_amulet',
    'falcon_eye',
    'spring_cape',
    'merchant_purse',
    'obsidian_edge',
    'storm_harness',
    'alchemist_flask',
    'guardian_aegis',
    'celestial_lyre',
    'chrono_compass'
  ];
  for (const id of expectedNew) {
    const item = byId.get(id);
    assert.ok(item, `missing item ${id}`);
    assert.ok(item.image.startsWith('/public/items/'));
    assert.ok(item.dropChance > 0 && item.dropChance <= 0.04, `${id} drop chance out of range`);
    assert.ok(item.streakMultiplier >= 1 && item.streakMultiplier <= 1.5);
    assert.ok(item.regenReduction >= 0 && item.regenReduction <= 0.3);
    assert.ok(item.dropChanceMultiplier >= 1 && item.dropChanceMultiplier <= 1.5);
  }
  // Legacy items without the new JSON fields get neutral defaults.
  const club = byId.get('wooden_club');
  assert.equal(club.streakMultiplier, 1);
  assert.equal(club.regenReduction, 0);
  assert.equal(club.dropChanceMultiplier, 1);

  // Legendary new items stay roughly in line with existing legendaries.
  for (const id of ['celestial_lyre', 'chrono_compass']) {
    assert.ok(byId.get(id).dropChance <= 0.0012);
  }
});

test('getPlayerModifiers merges item effects with capped account buffs', () => {
  const mods = RoundManager.getPlayerModifiers(
    [
      {
        damageAdd: 10,
        damageMultiplier: 1.1,
        streakMultiplier: 1.2,
        critChanceAdd: 0.02,
        critMultiplier: 1.1,
        autoDamagePerSec: 20,
        autoDamageMultiplier: 1.1,
        regenReduction: 0.05,
        dropChanceMultiplier: 1.1
      }
    ],
    {
      damageMultiplier: 1.02,
      critChanceAdd: 0.01,
      critMultiplier: 1.03,
      autoDamageMultiplier: 1.05,
      dropChanceMultiplier: 1.05,
      regenReduction: 0.02
    }
  );
  assert.ok(Math.abs(mods.damageMultiplier - 1.1 * 1.02) < 1e-9);
  assert.ok(Math.abs(mods.streakMultiplier - 1.2) < 1e-9);
  assert.ok(Math.abs(mods.critChanceAdd - 0.03) < 1e-9);
  assert.ok(Math.abs(mods.critMultiplier - 1.1 * 1.03) < 1e-9);
  assert.ok(Math.abs(mods.autoDamageMultiplier - 1.1 * 1.05) < 1e-9);
  assert.ok(Math.abs(mods.regenReduction - 0.07) < 1e-9);
  assert.ok(Math.abs(mods.dropChanceMultiplier - 1.1 * 1.05) < 1e-9);
});

test('computeHitDamage applies streakMultiplier to the streak part only', () => {
  const mods = { damageAdd: 0, damageMultiplier: 1, critChanceAdd: -1, critMultiplier: 1, streakMultiplier: 1.25 };
  const hit = RoundManager.computeHitDamage({
    cpm: 100,
    streak: 8,
    accuracy: 100,
    mods,
    random: () => 0.99
  });
  // (100 + 8 * 1.25) * 1 = 110
  assert.equal(hit.damage, 110);
  assert.equal(hit.crit, false);
});

test('account regen buff weakens boss regen without exceeding caps', (t) => {
  const io = { emit() {} };
  const rm = new RoundManager(io);
  t.after(() => rm._stopTicking());
  rm.random = () => 0.99; // no crit, no drop
  rm.start({ name: 'Регенератор', image: 'slime.svg', maxHp: 1000, regen: 100 });
  rm.addTyping({
    userId: 'u1',
    alias: 'Ann',
    chars: 1,
    cpm: 100,
    accuracy: 100,
    streak: 0,
    accountMods: { regenReduction: 0.1 }
  });
  const hpAfterHit = rm.current().boss.hp;
  rm.applyRegen();
  // 100 regen * (1 - 0.1) = 90
  assert.equal(rm.current().boss.hp, Math.round((hpAfterHit + 90) * 10) / 10);
});
