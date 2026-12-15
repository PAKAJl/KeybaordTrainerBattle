const { test } = require('node:test');
const assert = require('node:assert/strict');
const RoundManager = require('../../server/rounds');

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

test('start() returns an active round and emits round:started once', (t) => {
  const { io, rm } = setup(t);

  const state = rm.start();
  assert.equal(state.active, true);
  assert.equal(state.totalChars, 0);
  assert.deepEqual(state.participants, []);
  assert.equal(typeof state.id, 'string');
  assert.ok(state.id.length > 0);
  assert.ok(state.startedAt instanceof Date || typeof state.startedAt === 'string');

  assert.equal(io.eventsByName('round:started').length, 1);

  // Second start is idempotent: same round, no new event
  const again = rm.start();
  assert.equal(again.id, state.id);
  assert.equal(io.eventsByName('round:started').length, 1);
});

test('addTyping() is ignored when no round is active or input is invalid', (t) => {
  const { io, rm } = setup(t);

  rm.addTyping({ userId: 'u1', alias: 'Ann', chars: 5, cpm: 100, accuracy: 100 });
  assert.equal(rm.current().totalChars, 0);

  rm.start();
  rm.addTyping({ userId: '', alias: 'Ann', chars: 5 });
  rm.addTyping({ userId: 'u1', alias: 'Ann', chars: 0 });
  rm.addTyping({ userId: 'u1', alias: 'Ann', chars: -3 });

  assert.equal(rm.current().totalChars, 0);
  assert.equal(rm.current().participants.length, 0);
  assert.equal(io.eventsByName('popup').length, 0);
});

test('addTyping() accumulates chars, updates participant fields and emits popup', (t) => {
  const { io, rm } = setup(t);
  rm.start();

  rm.addTyping({ userId: 'u1', alias: 'Ann', chars: 5, cpm: 120.4, accuracy: 96.6 });
  rm.addTyping({ userId: 'u1', alias: 'Аня', chars: 3, cpm: 130.6, accuracy: 95.2 });

  const state = rm.current();
  assert.equal(state.totalChars, 8);
  assert.equal(state.participants.length, 1);
  assert.deepEqual(state.participants[0], {
    userId: 'u1',
    alias: 'Аня',
    chars: 8,
    cpm: 131,
    accuracy: 95,
    share: 100
  });

  const popups = io.eventsByName('popup');
  assert.equal(popups.length, 2);
  assert.deepEqual(popups[0].payload, { alias: 'Ann', chars: 5 });
  assert.deepEqual(popups[1].payload, { alias: 'Аня', chars: 3 });
});

test('current() sorts participants by chars desc and computes rounded shares', (t) => {
  const { rm } = setup(t);
  rm.start();

  rm.addTyping({ userId: 'u1', alias: 'One', chars: 1, cpm: 60, accuracy: 100 });
  rm.addTyping({ userId: 'u2', alias: 'Two', chars: 2, cpm: 60, accuracy: 100 });
  rm.addTyping({ userId: 'u3', alias: 'Three', chars: 0, cpm: 60, accuracy: 100 });

  const state = rm.current();
  assert.deepEqual(
    state.participants.map((p) => p.alias),
    ['Two', 'One']
  );
  // 2/3 = 66.7%, 1/3 = 33.3%
  assert.equal(state.participants[0].share, 66.7);
  assert.equal(state.participants[1].share, 33.3);
  assert.equal(state.totalChars, 3);
});

test('finish() returns a snapshot, emits round:finished and resets the active round', (t) => {
  const { io, rm } = setup(t);
  const started = rm.start();

  rm.addTyping({ userId: 'u1', alias: 'Ann', chars: 10, cpm: 100, accuracy: 90 });
  rm.addTyping({ userId: 'u2', alias: 'Bob', chars: 20, cpm: 200, accuracy: 80 });
  rm.addTyping({ userId: 'u3', alias: 'Zero', chars: 0, cpm: 500, accuracy: 50 });

  const snapshot = rm.finish('2Б, урок 3');

  assert.equal(snapshot.label, '2Б, урок 3');
  assert.equal(snapshot.totalChars, 30);
  assert.equal(snapshot.participantsCount, 2);
  assert.equal(snapshot.avgCpm, 150);
  assert.equal(snapshot.avgAccuracy, 85);
  assert.ok(snapshot.startedAt instanceof Date);
  assert.ok(snapshot.finishedAt instanceof Date);
  assert.deepEqual(
    snapshot.participants.map((p) => p.alias),
    ['Bob', 'Ann']
  );
  assert.deepEqual(snapshot.participants[0], {
    alias: 'Bob',
    userId: 'u2',
    chars: 20,
    cpm: 200,
    accuracy: 80,
    share: 66.7
  });

  const finished = io.eventsByName('round:finished');
  assert.equal(finished.length, 1);
  assert.deepEqual(finished[0].payload, { id: started.id, label: '2Б, урок 3' });

  const after = rm.current();
  assert.equal(after.active, false);
  assert.equal(after.totalChars, 0);
  assert.deepEqual(after.participants, []);
  assert.equal(rm.finish('x'), null);
});

test('finish() on empty round returns zero averages', (t) => {
  const { rm } = setup(t);
  rm.start();

  const snapshot = rm.finish('empty');
  assert.equal(snapshot.totalChars, 0);
  assert.equal(snapshot.participantsCount, 0);
  assert.equal(snapshot.avgCpm, 0);
  assert.equal(snapshot.avgAccuracy, 0);
  assert.deepEqual(snapshot.participants, []);
});

test('tick payload has round metadata while active', (t) => {
  const { rm } = setup(t);
  const started = rm.start();
  rm.addTyping({ userId: 'u1', alias: 'Ann', chars: 4, cpm: 100, accuracy: 100 });

  const state = rm.current();
  assert.equal(state.active, true);
  assert.equal(state.id, started.id);
  assert.equal(state.startedAt, started.startedAt);
  assert.equal(state.totalChars, 4);
});

// ================= Boss battle mode =================

const BOSS = { name: 'Слизь-ошибка', image: 'slime.svg', maxHp: 5000, regen: 0 };

test('boss start() validates the boss config', (t) => {
  const { rm } = setup(t);
  assert.throws(() => rm.start({}), /Укажите имя босса/);
  assert.throws(() => rm.start({ ...BOSS, name: 'x'.repeat(41) }), /Имя босса слишком длинное/);
  assert.throws(() => rm.start({ ...BOSS, maxHp: 0 }), /Здоровье босса должно быть больше 0/);
  assert.throws(() => rm.start({ ...BOSS, maxHp: -5 }), /Здоровье босса должно быть больше 0/);
  assert.throws(() => rm.start({ ...BOSS, maxHp: 100000001 }), /Слишком большое здоровье босса/);
  assert.throws(() => rm.start({ ...BOSS, regen: -1 }), /Регенерация не может быть отрицательной/);
  assert.throws(() => rm.start({ ...BOSS, image: '../server/app.js' }), /Выберите картинку босса из списка/);
  assert.throws(() => rm.start({ ...BOSS, image: 'missing.svg' }), /Выберите картинку босса из списка/);
  assert.equal(rm.current().active, false);
});

test('boss round: typing damages the boss and emits boss:hit with damage details', (t) => {
  const { io, rm } = setup(t);
  rm.random = () => 0.99; // no crits, no drops
  const state = rm.start(BOSS);

  assert.equal(state.boss.name, 'Слизь-ошибка');
  assert.equal(state.boss.image, '/public/bosses/slime.svg');
  assert.equal(state.boss.hp, 5000);
  assert.equal(state.boss.maxHp, 5000);
  assert.equal(state.victory, false);

  rm.addTyping({ userId: 'u1', alias: 'Аня', chars: 5, cpm: 120, accuracy: 100, streak: 5 });

  const after = rm.current();
  // Per-char streak 1..5, cpm 120, accuracy 100%: 121+122+123+124+125 = 615
  assert.equal(after.totalDamage, 615);
  assert.equal(after.totalChars, 5);
  assert.equal(after.boss.hp, 4385);
  assert.equal(after.participants.length, 1);
  assert.equal(after.participants[0].damage, 615);
  assert.equal(after.participants[0].crits, 0);
  assert.equal(after.participants[0].share, 100);
  assert.equal(after.participants[0].itemsCount, 0);
  assert.deepEqual(after.participants[0].items, []);

  const hits = io.eventsByName('boss:hit');
  assert.equal(hits.length, 1);
  assert.deepEqual(hits[0].payload, {
    alias: 'Аня',
    userId: 'u1',
    damage: 615,
    crit: false,
    crits: 0,
    hits: 5,
    bossHp: 4385,
    bossMaxHp: 5000,
    defeated: false
  });
  // Boss mode does not emit classic popups
  assert.equal(io.eventsByName('popup').length, 0);
});

test('boss round: crits triple the damage', (t) => {
  const { io, rm } = setup(t);
  // 1st roll: crit check (0 < 0.5 => crit), 2nd roll: drop check (0.99 => no drop)
  const seq = [0, 0.99];
  let i = 0;
  rm.random = () => seq[i++ % seq.length];
  rm.start(BOSS);

  rm.addTyping({ userId: 'u1', alias: 'Аня', chars: 1, cpm: 100, accuracy: 100, streak: 1 });

  const after = rm.current();
  // base = (100 + 1) * 1 = 101; crit multiplier = 3 => 303
  assert.equal(after.totalDamage, 303);
  assert.equal(after.boss.hp, 5000 - 303);
  assert.equal(after.participants[0].crits, 1);
  const hit = io.eventsByName('boss:hit')[0].payload;
  assert.equal(hit.crit, true);
  assert.equal(hit.crits, 1);
  assert.equal(hit.damage, 303);
});

test('boss round: defeating the boss enters victory, accepts further finish() and saves boss results', (t) => {
  const { io, rm } = setup(t);
  rm.random = () => 0.99;
  const started = rm.start({ ...BOSS, maxHp: 100, name: 'Хрупкий босс' });

  rm.addTyping({ userId: 'u1', alias: 'Аня', chars: 1, cpm: 100, accuracy: 100, streak: 0 });

  const state = rm.current();
  assert.equal(state.active, false);
  assert.equal(state.victory, true);
  assert.equal(state.boss.hp, 0);
  assert.equal(state.boss.defeated, true);

  const defeatedEvents = io.eventsByName('boss:defeated');
  assert.equal(defeatedEvents.length, 1);
  assert.equal(defeatedEvents[0].payload.victory, true);
  assert.equal(defeatedEvents[0].payload.boss.hp, 0);

  // Further typing after victory is ignored
  rm.addTyping({ userId: 'u1', alias: 'Аня', chars: 3, cpm: 100, accuracy: 100, streak: 1 });
  assert.equal(rm.current().totalChars, 1);

  // Starting again while the won round is not finished returns the same round
  assert.equal(rm.start(BOSS).id, started.id);

  const snapshot = rm.finish('Бой с боссом');
  assert.equal(snapshot.totalChars, 1);
  assert.equal(snapshot.totalDamage, 100);
  assert.equal(snapshot.boss.name, 'Хрупкий босс');
  assert.equal(snapshot.boss.defeated, true);
  assert.equal(snapshot.boss.hp, 0);
  assert.deepEqual(snapshot.participants[0], {
    alias: 'Аня',
    userId: 'u1',
    chars: 1,
    damage: 100,
    cpm: 100,
    accuracy: 100,
    crits: 0,
    itemsCount: 0,
    share: 100
  });

  const finished = io.eventsByName('round:finished');
  assert.equal(finished.length, 1);
  assert.equal(finished[0].payload.label, 'Бой с боссом');
  assert.equal(finished[0].payload.boss.defeated, true);

  const after = rm.current();
  assert.equal(after.active, false);
  assert.equal(after.victory, false);
  assert.equal(after.boss, null);
  assert.equal(rm.finish('x'), null);
});

test('boss round: regen heals up to maxHp and item auto-damage hurts the boss', (t) => {
  const { io, rm } = setup(t);
  rm.random = () => 0.99;
  rm.start({ ...BOSS, maxHp: 1000, regen: 25 });

  rm.addTyping({ userId: 'u1', alias: 'Аня', chars: 1, cpm: 100, accuracy: 100, streak: 0 });
  assert.equal(rm.current().boss.hp, 900);

  rm.applyRegen();
  assert.equal(rm.current().boss.hp, 925);

  // Regen never exceeds maxHp
  rm.round.boss.hp = 990;
  rm.applyRegen();
  assert.equal(rm.current().boss.hp, 1000);

  // Auto-damage from equipped items: 10/sec * 2 = 20/sec
  const player = rm.round.participants.get('u1');
  player.items.push({ autoDamagePerSec: 10, autoDamageMultiplier: 2 });
  rm.applyAutoDamage();

  const state = rm.current();
  assert.equal(state.boss.hp, 980);
  assert.equal(state.totalDamage, 120);
  assert.equal(state.participants[0].damage, 120);
  const autoEvents = io.eventsByName('boss:auto');
  assert.equal(autoEvents.length, 1);
  assert.deepEqual(autoEvents[0].payload, {
    totalDamage: 20,
    bossHp: 980,
    bossMaxHp: 1000,
    perUser: [{ userId: 'u1', alias: 'Аня', damage: 20 }]
  });

  // Auto-damage can also defeat the boss
  rm.round.boss.hp = 10;
  rm.applyAutoDamage();
  const finalState = rm.current();
  assert.equal(finalState.victory, true);
  assert.equal(finalState.boss.defeated, true);
  assert.equal(finalState.boss.hp, 0);
  assert.ok(io.eventsByName('boss:defeated').length >= 1);
});

test('boss round: item drops respect drop chance and 5 same-rarity items merge into a higher rarity', (t) => {
  const { rm } = setup(t);
  rm.random = () => 0.99;
  rm.start(BOSS);
  const defs = rm.round.itemDefs;
  assert.ok(defs.length > 0, 'bundled item definitions should load');

  // Drop roll with random() = 0 always drops the first weighted item
  rm.random = () => 0;
  const player = { items: [] };
  const dropped = rm._rollItemDrop(player);
  assert.ok(dropped);
  assert.equal(player.items.length, 1);
  assert.equal(dropped.uid, player.items[0].uid);
  assert.ok(dropped.image.startsWith('/public/items/'));

  // No drop with a high roll
  rm.random = () => 0.99;
  assert.equal(rm._rollItemDrop(player), null);

  // Merge 5 common items into one uncommon (or higher)
  const commonDef = defs.find((d) => d.rarity === 'common');
  assert.ok(commonDef);
  const mergePlayer = { items: [] };
  for (let i = 0; i < 5; i += 1) mergePlayer.items.push(rm._makeItemInstance(commonDef));
  rm.random = () => 0;
  const merges = rm._mergeItems(mergePlayer);
  assert.equal(merges.length, 1);
  assert.equal(merges[0].fromRarity, 'common');
  assert.equal(merges[0].toRarity, 'uncommon');
  assert.equal(merges[0].consumed.length, 5);
  assert.equal(mergePlayer.items.length, 1);
  assert.equal(mergePlayer.items[0].rarity, 'uncommon');

  // Fewer than 5 items never merge
  const small = { items: [rm._makeItemInstance(commonDef), rm._makeItemInstance(commonDef)] };
  assert.deepEqual(rm._mergeItems(small), []);
  assert.equal(small.items.length, 2);
});

test('boss images: bundled list is exposed and path traversal is rejected', () => {
  const files = RoundManager.listBossImages().map((b) => b.file);
  assert.ok(files.includes('slime.svg'));
  assert.ok(files.includes('dragon.svg'));
  assert.ok(files.includes('robot.svg'));
  assert.equal(RoundManager.isAllowedBossImage('slime.svg'), true);
  assert.equal(RoundManager.isAllowedBossImage('/public/bosses/slime.svg'), true);
  assert.equal(RoundManager.isAllowedBossImage('../server/app.js'), false);
  assert.equal(RoundManager.isAllowedBossImage('missing.svg'), false);
  assert.equal(RoundManager.isAllowedBossImage(''), false);
  assert.equal(RoundManager.isAllowedBossImage(null), false);
});
