// Live participants table (admin dashboard).
// Keyed rows are reused between ticks (no innerHTML rebuild), columns are
// sortable, and row reordering is animated with FLIP unless reduced motion is on.
import { sortParticipants, nextSort, DEFAULT_SORT } from '../public/lib/sort.mjs';

const EMPTY_TEXT = 'Пока никто не печатает…';
const FLIP_DURATION_MS = 220;

function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function createRow(participant) {
  const tr = document.createElement('tr');
  tr.dataset.userId = String(participant.userId);

  const rankCell = document.createElement('td');

  const aliasCell = document.createElement('td');
  const aliasBold = document.createElement('b');
  aliasCell.appendChild(aliasBold);

  const charsCell = document.createElement('td');

  const damageCell = document.createElement('td');
  const critsCell = document.createElement('td');

  const shareCell = document.createElement('td');
  const shareBar = document.createElement('span');
  shareBar.className = 'share-bar';
  const shareText = document.createElement('span');
  shareText.className = 'share-text';
  shareCell.appendChild(shareBar);
  shareCell.appendChild(shareText);

  const cpmCell = document.createElement('td');
  const accuracyCell = document.createElement('td');

  tr.appendChild(rankCell);
  tr.appendChild(aliasCell);
  tr.appendChild(charsCell);
  tr.appendChild(damageCell);
  tr.appendChild(critsCell);
  tr.appendChild(shareCell);
  tr.appendChild(cpmCell);
  tr.appendChild(accuracyCell);

  return {
    el: tr,
    cells: {
      rank: rankCell,
      alias: aliasBold,
      chars: charsCell,
      damage: damageCell,
      crits: critsCell,
      shareBar,
      shareText,
      cpm: cpmCell,
      accuracy: accuracyCell
    },
    prev: {}
  };
}

function formatDamage(value) {
  const num = Number(value) || 0;
  if (Math.abs(num - Math.round(num)) < 0.05) return Math.round(num).toLocaleString('ru-RU');
  return num.toLocaleString('ru-RU', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

function updateRow(row, participant, rank) {
  const next = {
    rank: String(rank),
    alias: String(participant.alias == null ? '' : participant.alias),
    chars: (Number(participant.chars) || 0).toLocaleString('ru-RU'),
    damage: formatDamage(participant.damage),
    crits: String(Number(participant.crits) || 0),
    share: Number(participant.share) || 0,
    cpm: String(Number(participant.cpm) || 0),
    accuracy: String(Number(participant.accuracy) || 0)
  };

  if (row.prev.rank !== next.rank) {
    row.cells.rank.textContent = next.rank;
    row.el.dataset.rank = next.rank;
  }
  if (row.prev.alias !== next.alias) row.cells.alias.textContent = next.alias;
  if (row.prev.chars !== next.chars) row.cells.chars.textContent = next.chars;
  if (row.prev.damage !== next.damage) row.cells.damage.textContent = next.damage;
  if (row.prev.crits !== next.crits) row.cells.crits.textContent = next.crits;
  if (row.prev.share !== next.share) {
    row.cells.shareBar.style.width = `${Math.max(next.share, 1) * 2}px`;
    row.cells.shareText.textContent = `${next.share}%`;
  }
  if (row.prev.cpm !== next.cpm) row.cells.cpm.textContent = next.cpm;
  if (row.prev.accuracy !== next.accuracy) row.cells.accuracy.textContent = `${next.accuracy}%`;

  row.prev = next;
}

export function createParticipantsTable({ tbody, table }) {
  const rows = new Map(); // userId -> row
  let sortState = { ...DEFAULT_SORT };
  let lastList = [];
  let emptyRow = null;

  // The table is hidden by default (safe for showing to students); drop the
  // static placeholder from HTML so a hidden table never contains any rows.
  tbody.replaceChildren();

  const sortHeaders = table ? [...table.querySelectorAll('th[data-sort]')] : [];

  function updateAriaSort() {
    for (const th of sortHeaders) {
      const key = th.dataset.sort;
      const active = key === sortState.key;
      th.setAttribute(
        'aria-sort',
        active ? (sortState.dir === 'asc' ? 'ascending' : 'descending') : 'none'
      );
      const indicator = th.querySelector('.sort-indicator');
      if (indicator) indicator.textContent = active ? (sortState.dir === 'asc' ? '▲' : '▼') : '';
    }
  }

  for (const th of sortHeaders) {
    th.addEventListener('click', () => {
      sortState = nextSort(sortState, th.dataset.sort);
      updateAriaSort();
      render(lastList);
    });
  }

  function removeEmptyRow() {
    if (emptyRow) {
      emptyRow.remove();
      emptyRow = null;
    }
  }

  function showEmptyRow() {
    if (emptyRow) return;
    emptyRow = document.createElement('tr');
    emptyRow.className = 'empty-row';
    const td = document.createElement('td');
    td.colSpan = 8;
    td.className = 'muted';
    td.textContent = EMPTY_TEXT;
    emptyRow.appendChild(td);
    tbody.appendChild(emptyRow);
  }

  function clearAllRows() {
    for (const row of rows.values()) row.el.remove();
    rows.clear();
    removeEmptyRow();
  }

  function moveRow(el, reference) {
    if (typeof tbody.moveBefore === 'function') {
      tbody.moveBefore(el, reference);
    } else {
      tbody.insertBefore(el, reference);
    }
  }

  function render(list) {
    const items = Array.isArray(list) ? list : [];
    lastList = items;

    if (!items.length) {
      clearAllRows();
      showEmptyRow();
      return;
    }
    removeEmptyRow();

    const sorted = sortParticipants(items, sortState);
    const reduceMotion = prefersReducedMotion();

    // FLIP: remember old positions before touching the DOM
    const firstRects = new Map();
    if (!reduceMotion) {
      for (const [userId, row] of rows) {
        firstRects.set(userId, row.el.getBoundingClientRect());
      }
    }

    const seen = new Set(sorted.map((p) => String(p.userId)));
    for (const [userId, row] of [...rows]) {
      if (!seen.has(userId)) {
        row.el.remove();
        rows.delete(userId);
      }
    }

    for (const p of sorted) {
      const userId = String(p.userId);
      if (!rows.has(userId)) {
        const row = createRow(p);
        rows.set(userId, row);
        tbody.appendChild(row.el);
      }
    }

    // Reorder only rows whose position actually changed
    sorted.forEach((p, index) => {
      const row = rows.get(String(p.userId));
      const current = tbody.children[index] || null;
      if (current !== row.el) moveRow(row.el, current);
    });

    sorted.forEach((p, index) => {
      updateRow(rows.get(String(p.userId)), p, index + 1);
    });

    // FLIP: animate rows from their old position to the new one
    if (!reduceMotion) {
      for (const [userId, row] of rows) {
        const first = firstRects.get(userId);
        if (!first) continue;
        const last = row.el.getBoundingClientRect();
        const deltaY = first.top - last.top;
        if (Math.abs(deltaY) < 0.5) continue;
        if (typeof row.el.animate === 'function') {
          row.el.animate(
            [{ transform: `translateY(${deltaY}px)` }, { transform: 'translateY(0)' }],
            { duration: FLIP_DURATION_MS, easing: 'ease-out' }
          );
        }
      }
    }
  }

  // Hides all rows (used when individual statistics are hidden from students).
  function clear() {
    clearAllRows();
    lastList = [];
  }

  updateAriaSort();

  return { render, clear };
}
