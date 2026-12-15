// Pure sorting helpers for the admin participants table.

export const SORT_KEYS = ['alias', 'damage', 'crits', 'chars', 'share', 'cpm', 'accuracy'];
export const DEFAULT_SORT = Object.freeze({ key: 'damage', dir: 'desc' });

const collator = new Intl.Collator('ru', { sensitivity: 'base', numeric: true });

function compareAlias(a, b) {
  return collator.compare(String(a && a.alias != null ? a.alias : ''), String(b && b.alias != null ? b.alias : ''));
}

function isValidSort(state) {
  return (
    state &&
    SORT_KEYS.includes(state.key) &&
    (state.dir === 'asc' || state.dir === 'desc')
  );
}

function defaultDirFor(key) {
  return key === 'alias' ? 'asc' : 'desc';
}

// Returns a new array sorted by the given key/direction.
// Ties are broken deterministically: alias ascending, then userId.
export function sortParticipants(list, sort = DEFAULT_SORT) {
  const items = Array.isArray(list) ? list.slice() : [];
  const state = isValidSort(sort) ? sort : DEFAULT_SORT;
  const sign = state.dir === 'asc' ? 1 : -1;

  items.sort((a, b) => {
    let cmp;
    if (state.key === 'alias') {
      cmp = compareAlias(a, b);
    } else {
      cmp = (Number(a && a[state.key]) || 0) - (Number(b && b[state.key]) || 0);
    }
    if (cmp !== 0) return cmp * sign;

    const byAlias = compareAlias(a, b);
    if (byAlias !== 0) return byAlias;
    return String(a && a.userId != null ? a.userId : '').localeCompare(
      String(b && b.userId != null ? b.userId : '')
    );
  });

  return items;
}

// Computes the next sort state after clicking a column header:
// clicking the active column flips the direction; a new column starts with
// descending for numbers and ascending for aliases.
export function nextSort(current, clickedKey) {
  const base = isValidSort(current) ? { key: current.key, dir: current.dir } : { ...DEFAULT_SORT };
  if (!SORT_KEYS.includes(clickedKey)) return base;

  if (clickedKey === base.key) {
    return { key: base.key, dir: base.dir === 'desc' ? 'asc' : 'desc' };
  }
  return { key: clickedKey, dir: defaultDirFor(clickedKey) };
}
