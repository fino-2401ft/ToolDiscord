// Chong spam mua: dem so lan nguoi dung bam mua (tao don) roi de het han
// khong thanh toan. Du `buyMaxUnpaid` lan -> khoa tinh nang mua `buyLockHours` gio.
// Luu ra data/penalties.json de ben vung qua restart.

const fs = require('fs');
const path = require('path');
const config = require('./config');

const DATA_DIR = path.resolve(process.cwd(), 'data');
const FILE = path.join(DATA_DIR, 'penalties.json');

// userId -> { fails: so lan lo lien tiep, lockedUntil: timestamp ms het khoa }
let state = { users: {} };

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

/** Doc file luc khoi dong (goi 1 lan trong index.js). */
function load() {
  ensureDir();
  if (fs.existsSync(FILE)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(FILE, 'utf8'));
      state.users = parsed && typeof parsed.users === 'object' && parsed.users ? parsed.users : {};
    } catch (err) {
      console.error('[PENALTIES] File penalties.json hong, khoi tao lai:', err.message);
      state = { users: {} };
    }
  }
  return state;
}

function save() {
  ensureDir();
  fs.writeFileSync(FILE, JSON.stringify(state, null, 2), 'utf8');
}

function getEntry(userId) {
  const id = String(userId);
  if (!state.users[id]) state.users[id] = { fails: 0, lockedUntil: 0 };
  return state.users[id];
}

/** Timestamp (ms) het khoa neu DANG bi khoa; nguoc lai tra ve 0 (va don dep khoa cu). */
function lockedUntil(userId) {
  const entry = state.users[String(userId)];
  if (!entry || !entry.lockedUntil) return 0;
  if (Date.now() >= entry.lockedUntil) {
    entry.lockedUntil = 0; // het han khoa -> reset
    save();
    return 0;
  }
  return entry.lockedUntil;
}

/** Co dang bi khoa mua khong. */
function isLocked(userId) {
  return lockedUntil(userId) > 0;
}

/**
 * Ghi nhan 1 lan bam mua nhung khong thanh toan (don het han).
 * @returns {{ used:number, max:number, locked:boolean, lockedUntil:number }}
 *   used  - so lan da lo (1..max)
 *   max   - nguong khoa
 *   locked- vua bi khoa o lan nay
 */
function recordUnpaid(userId) {
  const entry = getEntry(userId);
  const max = config.buyMaxUnpaid;
  entry.fails = (entry.fails || 0) + 1;
  const used = entry.fails;
  let locked = false;
  let until = 0;

  if (entry.fails >= max) {
    until = Date.now() + config.buyLockHours * 60 * 60 * 1000;
    entry.lockedUntil = until;
    entry.fails = 0; // reset bo dem sau khi khoa
    locked = true;
  }
  save();
  return { used, max, locked, lockedUntil: until };
}

/** Reset bo dem khi nguoi dung thanh toan thanh cong. */
function clearFails(userId) {
  const entry = state.users[String(userId)];
  if (entry && entry.fails) {
    entry.fails = 0;
    save();
  }
}

module.exports = { load, save, isLocked, lockedUntil, recordUnpaid, clearFails };
