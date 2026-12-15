import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SORT_KEYS,
  DEFAULT_SORT,
  sortParticipants,
  nextSort
} from '../../public/lib/sort.mjs';

const sample = [
  { userId: '1', alias: 'Борис', damage: 300, crits: 2, chars: 30, share: 30, cpm: 120, accuracy: 95 },
  { userId: '2', alias: 'аня', damage: 500, crits: 5, chars: 50, share: 50, cpm: 90, accuracy: 100 },
  { userId: '3', alias: 'Вера', damage: 200, crits: 0, chars: 20, share: 20, cpm: 150, accuracy: 90 }
];

const ids = (list) => list.map((p) => p.userId);

test('default sort is damage descending and all keys are exposed', () => {
  assert.deepEqual(DEFAULT_SORT, { key: 'damage', dir: 'desc' });
  assert.deepEqual(SORT_KEYS, ['alias', 'damage', 'crits', 'chars', 'share', 'cpm', 'accuracy']);
  assert.deepEqual(ids(sortParticipants(sample)), ['2', '1', '3']);
  assert.deepEqual(ids(sortParticipants(sample, DEFAULT_SORT)), ['2', '1', '3']);
});

test('sortParticipants does not mutate the input array', () => {
  const input = sample.map((p) => ({ ...p }));
  const before = ids(input);
  const sorted = sortParticipants(input, { key: 'cpm', dir: 'asc' });
  assert.notEqual(sorted, input);
  assert.deepEqual(ids(input), before);
  assert.deepEqual(ids(sorted), ['2', '1', '3']);
});

test('sorts by damage in both directions', () => {
  assert.deepEqual(ids(sortParticipants(sample, { key: 'damage', dir: 'desc' })), ['2', '1', '3']);
  assert.deepEqual(ids(sortParticipants(sample, { key: 'damage', dir: 'asc' })), ['3', '1', '2']);
});

test('sorts by crits in both directions', () => {
  assert.deepEqual(ids(sortParticipants(sample, { key: 'crits', dir: 'desc' })), ['2', '1', '3']);
  assert.deepEqual(ids(sortParticipants(sample, { key: 'crits', dir: 'asc' })), ['3', '1', '2']);
});

test('sorts by chars in both directions', () => {
  assert.deepEqual(ids(sortParticipants(sample, { key: 'chars', dir: 'desc' })), ['2', '1', '3']);
  assert.deepEqual(ids(sortParticipants(sample, { key: 'chars', dir: 'asc' })), ['3', '1', '2']);
});

test('sorts by share in both directions', () => {
  assert.deepEqual(ids(sortParticipants(sample, { key: 'share', dir: 'desc' })), ['2', '1', '3']);
  assert.deepEqual(ids(sortParticipants(sample, { key: 'share', dir: 'asc' })), ['3', '1', '2']);
});

test('sorts by cpm in both directions', () => {
  assert.deepEqual(ids(sortParticipants(sample, { key: 'cpm', dir: 'desc' })), ['3', '1', '2']);
  assert.deepEqual(ids(sortParticipants(sample, { key: 'cpm', dir: 'asc' })), ['2', '1', '3']);
});

test('sorts by accuracy in both directions', () => {
  assert.deepEqual(ids(sortParticipants(sample, { key: 'accuracy', dir: 'desc' })), ['2', '1', '3']);
  assert.deepEqual(ids(sortParticipants(sample, { key: 'accuracy', dir: 'asc' })), ['3', '1', '2']);
});

test('sorts aliases with Russian collation, case-insensitively', () => {
  // "аня" < "Борис" < "Вера" in Russian alphabetical order
  assert.deepEqual(ids(sortParticipants(sample, { key: 'alias', dir: 'asc' })), ['2', '1', '3']);
  assert.deepEqual(ids(sortParticipants(sample, { key: 'alias', dir: 'desc' })), ['3', '1', '2']);
});

test('natural numeric order is used for aliases with numbers', () => {
  const list = [
    { userId: 'a', alias: 'Ученик 10', damage: 0 },
    { userId: 'b', alias: 'Ученик 2', damage: 0 },
    { userId: 'c', alias: 'Ученик 1', damage: 0 }
  ];
  assert.deepEqual(ids(sortParticipants(list, { key: 'alias', dir: 'asc' })), ['c', 'b', 'a']);
});

test('ties are broken by alias ascending regardless of direction, then userId', () => {
  const ties = [
    { userId: 'u2', alias: 'Яна', damage: 10, crits: 1, share: 50, cpm: 100, accuracy: 100 },
    { userId: 'u1', alias: 'Аня', damage: 10, crits: 1, share: 50, cpm: 100, accuracy: 100 },
    { userId: 'u3', alias: 'Аня', damage: 10, crits: 1, share: 50, cpm: 100, accuracy: 100 }
  ];

  assert.deepEqual(ids(sortParticipants(ties, { key: 'damage', dir: 'desc' })), ['u1', 'u3', 'u2']);
  assert.deepEqual(ids(sortParticipants(ties, { key: 'damage', dir: 'asc' })), ['u1', 'u3', 'u2']);
  assert.deepEqual(ids(sortParticipants(ties, { key: 'crits', dir: 'desc' })), ['u1', 'u3', 'u2']);
  assert.deepEqual(ids(sortParticipants(ties, { key: 'cpm', dir: 'desc' })), ['u1', 'u3', 'u2']);
  assert.deepEqual(ids(sortParticipants(ties, { key: 'alias', dir: 'desc' })), ['u2', 'u1', 'u3']);
});

test('missing, invalid and string numeric values are handled safely', () => {
  const list = [
    { userId: 'a', alias: 'A', damage: '25.5', chars: '25', cpm: undefined, accuracy: 'не число' },
    { userId: 'b', alias: 'B', damage: null, chars: null, cpm: '120', accuracy: 50 },
    { userId: 'c', damage: '100', chars: '100' }
  ];

  // Non-numeric values count as 0; string numbers are coerced
  assert.deepEqual(ids(sortParticipants(list, { key: 'damage', dir: 'desc' })), ['c', 'a', 'b']);
  assert.deepEqual(ids(sortParticipants(list, { key: 'chars', dir: 'desc' })), ['c', 'a', 'b']);
  // Equal values tie-break by alias ascending; an empty alias ("c") comes first
  assert.deepEqual(ids(sortParticipants(list, { key: 'cpm', dir: 'desc' })), ['b', 'c', 'a']);
  assert.deepEqual(ids(sortParticipants(list, { key: 'accuracy', dir: 'asc' })), ['c', 'a', 'b']);
});

test('unknown sort keys or directions fall back to the default sort', () => {
  assert.deepEqual(ids(sortParticipants(sample, { key: 'unknown', dir: 'desc' })), ['2', '1', '3']);
  assert.deepEqual(ids(sortParticipants(sample, { key: 'damage', dir: 'sideways' })), ['2', '1', '3']);
});

test('empty and non-array input returns an empty array', () => {
  assert.deepEqual(sortParticipants([]), []);
  assert.deepEqual(sortParticipants(null), []);
  assert.deepEqual(sortParticipants(undefined), []);
  assert.deepEqual(sortParticipants('nope'), []);
});

// ---------------- nextSort ----------------

test('clicking the active column flips its direction', () => {
  assert.deepEqual(nextSort(DEFAULT_SORT, 'damage'), { key: 'damage', dir: 'asc' });
  assert.deepEqual(nextSort({ key: 'damage', dir: 'asc' }, 'damage'), { key: 'damage', dir: 'desc' });
  assert.deepEqual(nextSort({ key: 'cpm', dir: 'asc' }, 'cpm'), { key: 'cpm', dir: 'desc' });
  assert.deepEqual(nextSort({ key: 'alias', dir: 'desc' }, 'alias'), { key: 'alias', dir: 'asc' });
});

test('a new numeric column starts descending, alias starts ascending', () => {
  assert.deepEqual(nextSort(DEFAULT_SORT, 'cpm'), { key: 'cpm', dir: 'desc' });
  assert.deepEqual(nextSort(DEFAULT_SORT, 'crits'), { key: 'crits', dir: 'desc' });
  assert.deepEqual(nextSort(DEFAULT_SORT, 'accuracy'), { key: 'accuracy', dir: 'desc' });
  assert.deepEqual(nextSort(DEFAULT_SORT, 'share'), { key: 'share', dir: 'desc' });
  assert.deepEqual(nextSort(DEFAULT_SORT, 'alias'), { key: 'alias', dir: 'asc' });
  assert.deepEqual(nextSort({ key: 'cpm', dir: 'asc' }, 'damage'), { key: 'damage', dir: 'desc' });
  assert.deepEqual(nextSort({ key: 'cpm', dir: 'asc' }, 'alias'), { key: 'alias', dir: 'asc' });
});

test('nextSort does not mutate the current state and tolerates invalid state', () => {
  const current = { key: 'cpm', dir: 'desc' };
  const next = nextSort(current, 'cpm');
  assert.deepEqual(current, { key: 'cpm', dir: 'desc' });
  assert.notEqual(next, current);

  assert.deepEqual(nextSort(undefined, 'cpm'), { key: 'cpm', dir: 'desc' });
  assert.deepEqual(nextSort(undefined, 'damage'), { key: 'damage', dir: 'asc' });
  assert.deepEqual(nextSort({ key: 'bad', dir: 'up' }, 'cpm'), { key: 'cpm', dir: 'desc' });
  assert.deepEqual(nextSort({ key: 'cpm', dir: 'asc' }, 'unknown'), { key: 'cpm', dir: 'asc' });
  assert.deepEqual(nextSort(undefined, 'unknown'), { key: 'damage', dir: 'desc' });
});
