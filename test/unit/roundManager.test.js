const { test } = require('node:test');
const assert = require('node:assert/strict');
const RoundManager = require('../../server/rounds');

const BOSS = { name: 'Дракон', image: 'dragon.svg', maxHp: 100000, regen: 0 };

function createFakeIo() {
  const events = [];
  return {
    events,
    emit(event, payload) {
      events.push({ event, payload });
    },
    eventsByName(name) {
      return events.filter((e) => e.event === name);
    }
  };
}

function setup(t) {
  const io = createFakeIo();
  const rm = new RoundManager(io);
  t.after(() => rm._stopTicking());
  return { io, rm };
}

function fixedRandom(value, fn) {
  const original = Math.random;
  Math.random = () => value;
  try {
    return fn();
  } finally {
    Math.random = original;
  }
}

test('start() validates boss config', (t) => {
  const { rm } = setup(t);

  assert.throws(() => rm.start({}), /Укажите имя босса/);
  assert.throws(() => rm.start({ ...BOSS, name: 'x'.repeat(41) }), /Имя босса слишком длинное/);
  assert.throws(() => rm.start({ ...BOSS, maxHp: 0 }), /Здоровье босса должно быть больше 0/);
  assert.throws(() => rm.start({ ...BOSS, maxHp: 'abc' }), /Здоровье босса должно быть больше 0/);
  assert.throws(() => rm.start({ ...BOSS, maxHp: 100000001 }), /Слишком большое здоровье босса/);
  assert.throws(() => rm.start({ ...BOSS, regen: -1 }), /Регенерация не может быть отрицательной/);
  assert.throws(() => rm.start({ ...BOSS, regen: 1000001 }), /Слишком большая регенерация/);
  assert.throws(() => rm.start({ ...BOSS, image: 'nope.svg' }), /Выберите картинку босса из списка/);
  assert.throws(() => rm.start({ ...BOSS, image: '../secret.svg' }), /Выберите картинку босса из списка/);
  assert.throws(() => rm.start({ ...BOSS, image: '' }), /Выберите картинку босса из списка/);
});

test('start() returns active state with boss and loads item definitions', (t) => {
  const { io, rm } = setup(t);

  const state = rm.start({ ...BOSS, image: '/public/bosses/dragon.svg', maxHp: '1500', regen: '2.55' });

  assert.equal(state.active, true);
  assert.equal(state.status, 'active');
  assert.equal(typeof state.id, 'string');
  assert.equal(state.totalChars, 0);
  assert.equal(state.totalDamage, 0);
  assert.deepEqual(state.participants, []);
  assert.deepEqual(state.boss, {
    name: 'Дракон',
    image: '/public/bosses/dragon.svg',
    maxHp: 1500,
    hp: 1500,
    regen: 2.6,
    defeated: false
  });
  assert.ok(rm.round.itemDefs.length > 0, 'item definitions are loaded from public/items');
  assert.equal(io.eventsByName('round:started').length, 1);
  assert.deepEqual(io.eventsByName('round:started')[0].payload.id, state.id);
});

test('start() is idempotent while a round is active', (t) => {
  const { io, rm } = setup(t);
  const first = rm.start(BOSS);
  const second = rm.start({ ...BOSS, name: 'Другой босс', maxHp: 5 });
  assert.equal(second.id, first.id);
  assert.equal(second.boss.name, 'Дракон');
  assert.equal(io.eventsByName('round:started').length, 1);
});

test('addHit() is ignored when inactive or input is invalid', (t) => {
  const { io, rm } = setup(t);

  assert.equal(rm.addHit({ userId: 'u1', alias: 'Ann', chars: 5, cpm: 100, accuracy: 100 }), null);

  rm.start(BOSS);
  assert.equal(rm.addHit({ userId: '', alias: 'Ann', chars: 5, cpm: 100, accuracy: 100 }), null);
  assert.equal(rm.addHit({ userId: 'u1', alias: 'Ann', chars: 0, cpm: 100, accuracy: 100 }), null);
  assert.equal(rm.addHit({ userId: 'u1', alias: 'Ann', chars: -5, cpm: 100, accuracy: 100 }), null);
  assert.equal(rm.addHit({ userId: 'u1', alias: 'Ann', chars: 'abc', cpm: 100, accuracy: 100 }), null);

  const state = rm.current();
  assert.equal(state.totalChars, 0);
  assert.equal(state.totalDamage, 0);
  assert.equal(state.participants.length, 0);
  assert.equal(io.eventsByName('boss:hit').length, 0);
});

test('addHit() accumulates chars, damage, boss hp and emits boss:hit', (t) => {
  const { io, rm } = setup(t);
  rm.start(BOSS);

  fixedRandom(0.99, () => {
    const first = rm.addHit({ userId: 'u1', alias: 'Ann', chars: 5, cpm: 100, accuracy: 100, streak: 0 });
    // accuracy 100%, no crit with random 0.99: each of 5 chars deals 100 damage
    assert.equal(first.damage, 500);
    assert.equal(first.crit, false);
    assert.equal(first.crits, 0);
    assert.equal(first.hits, 5);
    assert.equal(first.bossHp, 99500);
    assert.equal(first.bossMaxHp, 100000);
    assert.equal(first.defeated, false);
    assert.deepEqual(first.dropped, []);

    // Second batch: rounding of cpm/accuracy, accuracy is clamped to [0, 100]
    const second = rm.addHit({ userId: 'u1', alias: 'Аня', chars: 2, cpm: 80.6, accuracy: 150, streak: 4.9 });
    // cpm = 81, accuracy = 100, streak = 4 (floor); per char streak = 3 and 4
    // per-char damage: (81 + 3) * 1 = 84, (81 + 4) * 1 = 85 -> 169
    assert.equal(second.damage, 169);
    assert.equal(second.alias, 'Аня');
  });

  const state = rm.current();
  assert.equal(state.totalChars, 7);
  assert.equal(state.totalDamage, 669);
  assert.equal(state.boss.hp, 99331);
  assert.equal(state.participants.length, 1);
  assert.deepEqual(
    {
      userId: state.participants[0].userId,
      alias: state.participants[0].alias,
      chars: state.participants[0].chars,
      damage: state.participants[0].damage,
      cpm: state.participants[0].cpm,
      accuracy: state.participants[0].accuracy,
      streak: state.participants[0].streak,
      share: state.participants[0].share
    },
    { userId: 'u1', alias: 'Аня', chars: 7, damage: 669, cpm: 81, accuracy: 100, streak: 4, share: 100 }
  );

  const hits = io.eventsByName('boss:hit');
  assert.equal(hits.length, 2);
  assert.equal(hits[0].payload.userId, 'u1');
  assert.equal(hits[0].payload.damage, 500);
  assert.equal(hits[1].payload.alias, 'Аня');
  assert.equal(hits[1].payload.damage, 169);
});

test('addHit() clamps chars to 50 per batch and uses default alias for new players', (t) => {
  const { rm } = setup(t);
  rm.start(BOSS);

  fixedRandom(0.99, () => {
    const result = rm.addHit({ userId: 'big', alias: '', chars: 999, cpm: 10, accuracy: 100 });
    assert.equal(result.hits, 50);
    assert.equal(result.damage, 500); // 50 * (10 + 0) * 1
  });

  const state = rm.current();
  assert.equal(state.totalChars, 50);
  assert.equal(state.participants[0].alias, 'Аноним');
  assert.equal(state.participants[0].chars, 50);
});

test('crit rolls triple damage (times crit multiplier) and report crit flags', (t) => {
  const { io, rm } = setup(t);
  rm.start(BOSS);

  fixedRandom(0, () => {
    // With random 0: accuracy 100 -> crit chance 0.5 -> crit; an item also drops.
    const result = rm.addHit({ userId: 'u1', alias: 'Crit', chars: 1, cpm: 100, accuracy: 100 });
    // base per char = 100, crit multiplier = 3 -> 300 damage
    assert.equal(result.damage, 300);
    assert.equal(result.crit, true);
    assert.equal(result.crits, 1);
    assert.equal(result.dropped.length, 1);
    assert.equal(io.eventsByName('item:drop').length, 1);
  });

  const state = rm.current();
  assert.equal(state.participants[0].crits, 1);
  assert.equal(state.participants[0].itemsCount, 1);
  assert.equal(state.participants[0].items.length, 1);
  assert.equal(state.participants[0].damage, 300);
});

test('item drops emit item:drop and merging 5 same-rarity items upgrades one item', (t) => {
  const { io, rm } = setup(t);
  rm.start(BOSS);

  fixedRandom(0, () => rm.addHit({ userId: 'u1', alias: 'Lucky', chars: 1, cpm: 10, accuracy: 100 }));
  const dropEvent = io.eventsByName('item:drop')[0];
  assert.equal(dropEvent.payload.userId, 'u1');
  assert.equal(dropEvent.payload.alias, 'Lucky');
  assert.equal(typeof dropEvent.payload.item.uid, 'string');
  assert.equal(typeof dropEvent.payload.item.name, 'string');

  const player = rm.round.participants.get('u1');
  const def = rm.round.itemDefs.find((d) => d.rarity === 'common');
  assert.ok(def, 'test data needs common items');
  player.items = Array.from({ length: 5 }, () => rm._makeItemInstance(def));

  fixedRandom(0, () => {
    const merges = rm._mergeItems(player);
    assert.equal(merges.length, 1);
    assert.equal(merges[0].fromRarity, 'common');
    assert.equal(merges[0].consumed.length, 5);
    assert.ok(['uncommon', 'rare', 'unique', 'legendary'].includes(merges[0].toRarity));
    assert.equal(player.items.length, 1);
    assert.equal(player.items[0].rarity, merges[0].toRarity);
  });
});

test('defeating the boss sets victory, stops hits and allows finishing', (t) => {
  const { io, rm } = setup(t);
  rm.start({ ...BOSS, maxHp: 150, name: 'Слизень', image: 'slime.svg' });

  fixedRandom(0.99, () => {
    const first = rm.addHit({ userId: 'u1', alias: 'Ann', chars: 1, cpm: 100, accuracy: 100 });
    assert.equal(first.damage, 100);
    assert.equal(first.defeated, false);
    assert.equal(rm.current().active, true);

    const second = rm.addHit({ userId: 'u1', alias: 'Ann', chars: 1, cpm: 100, accuracy: 100 });
    assert.equal(second.damage, 100);
    assert.equal(second.defeated, true);
    assert.equal(second.bossHp, 0);
  });

  assert.equal(io.eventsByName('boss:defeated').length, 1);
  const state = rm.current();
  assert.equal(state.active, false);
  assert.equal(state.victory, true);
  assert.equal(state.status, 'victory');
  assert.equal(state.boss.hp, 0);
  assert.equal(state.boss.defeated, true);

  // Hits are ignored after victory
  assert.equal(rm.addHit({ userId: 'u1', alias: 'Ann', chars: 1, cpm: 100, accuracy: 100 }), null);

  const snapshot = rm.finish('Победа');
  assert.equal(snapshot.label, 'Победа');
  assert.equal(snapshot.boss.defeated, true);
  assert.equal(snapshot.boss.hp, 0);
  assert.equal(snapshot.boss.maxHp, 150);
  assert.equal(snapshot.boss.name, 'Слизень');
  assert.equal(snapshot.totalDamage, 200);
  assert.equal(snapshot.participants[0].damage, 200);
  assert.equal(snapshot.participants[0].chars, 2);

  const finished = io.eventsByName('round:finished');
  assert.equal(finished.length, 1);
  assert.equal(finished[0].payload.label, 'Победа');
  assert.equal(finished[0].payload.boss.defeated, true);
  assert.equal(rm.finish('again'), null);
});

test('applyRegen() heals the boss up to max hp and applyAutoDamage() deals item damage', (t) => {
  const { io, rm } = setup(t);
  rm.start({ ...BOSS, maxHp: 1000, regen: 10 });

  fixedRandom(0.99, () => rm.addHit({ userId: 'u1', alias: 'Ann', chars: 1, cpm: 100, accuracy: 100 }));
  assert.equal(rm.current().boss.hp, 900);

  rm.applyRegen();
  assert.equal(rm.current().boss.hp, 910);
  for (let i = 0; i < 20; i += 1) rm.applyRegen();
  assert.equal(rm.current().boss.hp, 1000);

  // Auto damage: +5/sec with x2 multiplier = 10/sec
  rm.round.participants.get('u1').items.push({ uid: 'auto1', rarity: 'common', autoDamagePerSec: 5, autoDamageMultiplier: 2 });
  rm.applyAutoDamage();

  assert.equal(rm.current().boss.hp, 990);
  assert.equal(rm.current().participants[0].damage, 110); // 100 hit + 10 auto
  const auto = io.eventsByName('boss:auto');
  assert.equal(auto.length, 1);
  assert.equal(auto[0].payload.totalDamage, 10);
  assert.equal(auto[0].payload.bossHp, 990);
  assert.deepEqual(auto[0].payload.perUser, [{ userId: 'u1', alias: 'Ann', damage: 10 }]);
});

test('finish() returns a snapshot with damage shares, averages and sorted participants', (t) => {
  const { io, rm } = setup(t);
  const started = rm.start({ ...BOSS, maxHp: 100000 });

  fixedRandom(0.99, () => {
    rm.addHit({ userId: 'u1', alias: 'Ann', chars: 10, cpm: 100, accuracy: 100 });
    rm.addHit({ userId: 'u2', alias: 'Bob', chars: 10, cpm: 50, accuracy: 100 });
    rm.addHit({ userId: 'u3', alias: 'Zero', chars: 0, cpm: 900, accuracy: 100 });
  });

  const snapshot = rm.finish('2Б, урок 3');

  assert.equal(snapshot.label, '2Б, урок 3');
  assert.equal(snapshot.totalChars, 20);
  assert.equal(snapshot.totalDamage, 1500);
  assert.equal(snapshot.participantsCount, 2);
  assert.equal(snapshot.avgCpm, 75);
  assert.equal(snapshot.avgAccuracy, 100);
  assert.ok(snapshot.startedAt instanceof Date);
  assert.ok(snapshot.finishedAt instanceof Date);
  assert.equal(snapshot.boss.name, 'Дракон');
  assert.deepEqual(
    snapshot.participants.map((p) => p.alias),
    ['Ann', 'Bob']
  );
  const [ann, bob] = snapshot.participants;
  assert.deepEqual(
    { userId: ann.userId, chars: ann.chars, damage: ann.damage, cpm: ann.cpm, accuracy: ann.accuracy, share: ann.share },
    { userId: 'u1', chars: 10, damage: 1000, cpm: 100, accuracy: 100, share: 66.7 }
  );
  assert.deepEqual(
    { userId: bob.userId, chars: bob.chars, damage: bob.damage, cpm: bob.cpm, accuracy: bob.accuracy, share: bob.share },
    { userId: 'u2', chars: 10, damage: 500, cpm: 50, accuracy: 100, share: 33.3 }
  );
  assert.equal(typeof ann.itemsCount, 'number');

  const finished = io.eventsByName('round:finished');
  assert.equal(finished.length, 1);
  assert.deepEqual(finished[0].payload, { id: started.id, label: '2Б, урок 3', boss: snapshot.boss });

  const after = rm.current();
  assert.deepEqual(after, { active: false, totalChars: 0, totalDamage: 0, boss: null, participants: [] });
  assert.equal(rm.finish('x'), null);
});

test('finish() works for an empty round and computes zero averages', (t) => {
  const { rm } = setup(t);
  rm.start(BOSS);
  const snapshot = rm.finish('empty');
  assert.equal(snapshot.totalChars, 0);
  assert.equal(snapshot.totalDamage, 0);
  assert.equal(snapshot.participantsCount, 0);
  assert.equal(snapshot.avgCpm, 0);
  assert.equal(snapshot.avgAccuracy, 0);
  assert.deepEqual(snapshot.participants, []);
});

test('participants are sorted by damage and share is computed from total damage', (t) => {
  const { rm } = setup(t);
  rm.start(BOSS);

  fixedRandom(0.99, () => {
    rm.addHit({ userId: 'low', alias: 'Low', chars: 1, cpm: 10, accuracy: 100 });
    rm.addHit({ userId: 'high', alias: 'High', chars: 1, cpm: 1000, accuracy: 100 });
    rm.addHit({ userId: 'mid', alias: 'Mid', chars: 1, cpm: 100, accuracy: 100 });
  });

  const state = rm.current();
  assert.deepEqual(
    state.participants.map((p) => p.alias),
    ['High', 'Mid', 'Low']
  );
  const shares = state.participants.map((p) => p.share);
  assert.deepEqual(shares, [90.1, 9, 0.9]);
});

test('static helpers: listBossImages() and isAllowedBossImage()', () => {
  const images = RoundManager.listBossImages();
  assert.ok(Array.isArray(images));
  const files = images.map((i) => i.file);
  assert.ok(files.includes('dragon.svg'));
  assert.ok(files.includes('robot.svg'));
  assert.ok(files.includes('slime.svg'));
  for (const img of images) {
    assert.equal(img.url, `/public/bosses/${encodeURIComponent(img.file)}`);
  }

  assert.equal(RoundManager.isAllowedBossImage('dragon.svg'), true);
  assert.equal(RoundManager.isAllowedBossImage('/public/bosses/slime.svg'), true);
  assert.equal(RoundManager.isAllowedBossImage('../package.json'), false);
  assert.equal(RoundManager.isAllowedBossImage('nope.svg'), false);
  assert.equal(RoundManager.isAllowedBossImage(''), false);
  assert.equal(RoundManager.isAllowedBossImage(null), false);
});
