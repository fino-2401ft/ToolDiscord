// Quan ly don dang cho thanh toan (pending) + danh sach transactionID da xu ly.
// Luu ra data/orders.json de bot khoi phuc khi restart (khong mat don, khong ban trung).

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const config = require('./config');

const DATA_DIR = path.resolve(process.cwd(), 'data');
const FILE = path.join(DATA_DIR, 'orders.json');
const CODE_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

// Trang thai trong bo nho, dong bo voi file
let state = { pending: [], processedTxIds: [] };

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

/** Doc file luc khoi dong (goi 1 lan trong index.js). */
function load() {
  ensureDir();
  if (fs.existsSync(FILE)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(FILE, 'utf8'));
      state.pending = Array.isArray(parsed.pending) ? parsed.pending : [];
      state.processedTxIds = Array.isArray(parsed.processedTxIds) ? parsed.processedTxIds : [];
    } catch (err) {
      console.error('[ORDERS] File orders.json hong, khoi tao lai:', err.message);
      state = { pending: [], processedTxIds: [] };
    }
  }
  return state;
}

function save() {
  ensureDir();
  fs.writeFileSync(FILE, JSON.stringify(state, null, 2), 'utf8');
}

/**
 * Sinh ma CK giong wrshop: PREFIX + 8 ky tu A-Z0-9, vd WR4F8K2M9A.
 */
function generateRef() {
  let suffix = '';
  for (let i = 0; i < 8; i += 1) {
    suffix += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
  }
  return `${config.orderPrefix}${suffix}`;
}

/** Them mot don pending. order.ref dong vai tro khoa duy nhat. */
function addOrder(order) {
  state.pending.push(order);
  save();
}

/** Xoa don theo ref. */
function removeOrder(ref) {
  state.pending = state.pending.filter((o) => o.ref !== ref);
  save();
}

/** Cap nhat mot vai truong cua don theo ref (vd rowNumber sau khi xoa acc khac). */
function updateOrder(ref, patch) {
  const order = state.pending.find((o) => o.ref === ref);
  if (order) {
    Object.assign(order, patch);
    save();
  }
}

function getPending() {
  return state.pending.slice();
}

function normAcc(accCode) {
  return String(accCode).trim().toLowerCase();
}

/** Cac don pending cua cung mot ma acc. */
function getPendingForAcc(accCode) {
  const target = normAcc(accCode);
  return state.pending.filter((o) => normAcc(o.accCode) === target);
}

function hasPendingForAcc(accCode) {
  return getPendingForAcc(accCode).length > 0;
}

/** Cung user da co don cho acc nay chua (tranh spam thread). */
function hasPendingForUserAndAcc(buyerId, accCode) {
  const target = normAcc(accCode);
  const uid = String(buyerId);
  return state.pending.some(
    (o) => String(o.buyerId) === uid && normAcc(o.accCode) === target
  );
}

function isTxProcessed(id) {
  return state.processedTxIds.includes(String(id));
}

function markTxProcessed(id) {
  const sid = String(id);
  if (!state.processedTxIds.includes(sid)) {
    state.processedTxIds.push(sid);
    // Gioi han kich thuoc danh sach (giu 500 giao dich gan nhat)
    if (state.processedTxIds.length > 500) {
      state.processedTxIds = state.processedTxIds.slice(-500);
    }
    save();
  }
}

module.exports = {
  load,
  save,
  generateRef,
  addOrder,
  removeOrder,
  updateOrder,
  getPending,
  getPendingForAcc,
  hasPendingForAcc,
  hasPendingForUserAndAcc,
  isTxProcessed,
  markTxProcessed,
};
