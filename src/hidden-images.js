// Danh sach anh bi an tren card Discord (lenh xoaanh). Chi anh huong Discord, anh tren web giu nguyen.
// Luu data/hidden-images.json: { "<ma acc>": ["<url anh>", ...] }

const fs = require('fs');
const path = require('path');

const DATA_DIR = path.resolve(process.cwd(), 'data');
const FILE = path.join(DATA_DIR, 'hidden-images.json');

let state = null;

function load() {
  if (state) return state;
  try {
    state = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : {};
    if (!state || typeof state !== 'object') state = {};
  } catch (err) {
    console.error('[IMAGES] Doc hidden-images.json loi:', err.message);
    state = {};
  }
  return state;
}

function save() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify(state, null, 2), 'utf8');
}

/** Bo cac anh da an khoi danh sach anh cua acc. */
function filterImages(ma, urls) {
  const hidden = new Set(load()[String(ma)] || []);
  return (urls || []).filter((u) => u && !hidden.has(u));
}

function hide(ma, urls) {
  const key = String(ma);
  const set = new Set(load()[key] || []);
  for (const u of urls) set.add(u);
  state[key] = [...set];
  save();
}

/** Hien lai tat ca anh cua acc. Tra ve so anh da bo an. */
function reset(ma) {
  const key = String(ma);
  const n = (load()[key] || []).length;
  delete state[key];
  save();
  return n;
}

module.exports = { filterImages, hide, reset };
