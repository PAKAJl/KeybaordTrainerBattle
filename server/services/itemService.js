// Loads loot item definitions from public/items/*.json (paired with an image file).
const fs = require('fs');
const path = require('path');
const { logger } = require('../lib/logger');

const ITEMS_DIR = path.join(__dirname, '..', '..', 'public', 'items');
const IMAGE_EXTS = ['.png', '.jpg', '.jpeg', '.webp', '.svg', '.gif'];
const RARITIES = new Set(['common', 'uncommon', 'rare', 'unique', 'legendary']);

function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n));
}

function num(v, def = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : def;
}

function findImage(base) {
  for (const ext of IMAGE_EXTS) {
    const file = `${base}${ext}`;
    if (fs.existsSync(path.join(ITEMS_DIR, file))) return file;
  }
  return null;
}

function loadItemDefinitions() {
  try {
    if (!fs.existsSync(ITEMS_DIR)) return [];
    const files = fs
      .readdirSync(ITEMS_DIR)
      .filter((f) => f.toLowerCase().endsWith('.json'))
      .sort();
    const items = [];
    for (const file of files) {
      try {
        const raw = JSON.parse(fs.readFileSync(path.join(ITEMS_DIR, file), 'utf8'));
        const base = path.basename(file, '.json');
        const imageFile = findImage(base);
        if (!imageFile) continue; // need paired image
        const rarity = RARITIES.has(raw.rarity) ? raw.rarity : 'common';
        items.push({
          id: String(raw.id || base),
          name: String(raw.name || base),
          rarity,
          dropChance: clamp(num(raw.dropChance, 0), 0, 1),
          damageMultiplier: Math.max(0, num(raw.damageMultiplier, 0)),
          damageAdd: Math.max(0, num(raw.damageAdd, 0)),
          autoDamagePerSec: Math.max(0, num(raw.autoDamagePerSec, 0)),
          critChanceAdd: Math.max(0, num(raw.critChanceAdd, 0)),
          critMultiplier: Math.max(0, num(raw.critMultiplier, 0)),
          autoDamageMultiplier: Math.max(0, num(raw.autoDamageMultiplier, 0)),
          // Extended (balanced) effects; defaults/zeroes keep legacy items unchanged.
          streakMultiplier:
            num(raw.streakMultiplier, 0) > 0 ? clamp(num(raw.streakMultiplier, 1), 1, 1.5) : 1,
          regenReduction: clamp(num(raw.regenReduction, 0), 0, 0.3),
          dropChanceMultiplier:
            num(raw.dropChanceMultiplier, 0) > 0
              ? clamp(num(raw.dropChanceMultiplier, 1), 0.5, 1.5)
              : 1,
          image: `/public/items/${encodeURIComponent(imageFile)}`
        });
      } catch (err) {
        logger.warn('failed to load item definition', { file, err });
      }
    }
    return items;
  } catch (err) {
    logger.warn('failed to read items directory', { err });
    return [];
  }
}

function rarityRank(rarity) {
  return { common: 1, uncommon: 2, rare: 3, unique: 4, legendary: 5 }[rarity] || 1;
}

module.exports = { loadItemDefinitions, rarityRank, ITEMS_DIR };
