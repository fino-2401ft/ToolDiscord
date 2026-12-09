// Kho acc Discord — tab "Discord" tren Google Sheet.
//
// Cau truc:
//   A: Ma | B: Username | C: Password | D: Nhap | E: Gia (nghin dong)
//   F: Nguoi mua | G: Ngay gop | H: Han gop
//
// Gia tren sheet la don vi ngan (8500 = 8.500.000d).
// "Nguoi mua" dung cho theo doi gop — KHONG coi la da ban.
// Da ban: de trong Username/Password, hoac cot F bat dau bang "SOLD|" / "da_ban".
// Username/Password chi doc luc giao acc — khong log.

const fs = require('fs');
const path = require('path');
const { google } = require('googleapis');
const config = require('./config');

const STATUS = {
  AVAILABLE: 'con',
  RESERVED: 'dang_giao_dich',
  SOLD: 'da_ban',
};

const COL = {
  MA: 0,
  USERNAME: 1,
  PASSWORD: 2,
  NHAP: 3,
  GIA: 4,
  NGUOI_MUA: 5,
  NGAY_GOP: 6,
  HAN_GOP: 7,
};

let sheetsApi = null;

async function init() {
  if (sheetsApi) return sheetsApi;

  const credPath = path.resolve(process.cwd(), config.credentialsPath);
  if (!fs.existsSync(credPath)) {
    throw new Error(`Khong tim thay file credentials Google tai: ${credPath}`);
  }

  const auth = new google.auth.GoogleAuth({
    keyFile: credPath,
    scopes: ['https://www.googleapis.com/auth/spreadsheets'],
  });
  const client = await auth.getClient();
  sheetsApi = google.sheets({ version: 'v4', auth: client });
  return sheetsApi;
}

/** Chuan hoa ma: bo #, khoang trang, chi giu chu/so. */
function normalizeCode(code) {
  return String(code || '')
    .trim()
    .replace(/^#/, '')
    .replace(/\s+/g, '')
    .toLowerCase();
}

function parseAmount(raw) {
  if (raw === undefined || raw === null) return 0;
  const digits = String(raw).replace(/[^\d]/g, '');
  return digits ? parseInt(digits, 10) : 0;
}

/** Gia VND day du: sheet ghi ngan dong -> *1000. */
function toVnd(raw) {
  const n = parseAmount(raw);
  if (!n) return 0;
  return n >= 100_000 ? n : n * 1000;
}

/** Chi coi da ban khi cot Nguoi mua bat dau bang SOLD|/da_ban (khong dung ten khach gop). */
function isSoldMarker(buyer) {
  const b = String(buyer || '').trim().toLowerCase();
  return b.startsWith('sold') || b.startsWith('da_ban') || b.startsWith('đã bán');
}

function rowToAcc(row, i) {
  const buyer = (row[COL.NGUOI_MUA] || '').trim();
  return {
    rowNumber: i + 2,
    ma: String(row[COL.MA] ?? '').trim(),
    ten: '',
    gia: toVnd(row[COL.GIA]),
    trangThai: isSoldMarker(buyer) ? STATUS.SOLD : STATUS.AVAILABLE,
    anh: '',
    anhList: [],
    ghiChu: '',
    buyer,
  };
}

async function readRows() {
  const api = await init();
  const res = await api.spreadsheets.values.get({
    spreadsheetId: config.sheetId,
    range: `${config.sheetTab}!A2:H`,
  });
  return res.data.values || [];
}

async function getAcc(code) {
  const target = normalizeCode(code);
  if (!target) return null;

  const rows = await readRows();
  for (let i = 0; i < rows.length; i++) {
    const ma = normalizeCode(rows[i][COL.MA]);
    if (!ma) continue;
    // So sanh chuoi va so (293 === 293)
    if (ma === target || Number(ma) === Number(target)) {
      return rowToAcc(rows[i], i);
    }
  }
  return null;
}

async function listAccs(status) {
  const rows = await readRows();
  const out = [];
  for (let i = 0; i < rows.length; i++) {
    const ma = String(rows[i][COL.MA] ?? '').trim();
    if (!ma) continue;
    const acc = rowToAcc(rows[i], i);
    if (status && acc.trangThai !== status) continue;
    out.push(acc);
  }
  return out;
}

async function getCreds(rowNumber) {
  const api = await init();
  const res = await api.spreadsheets.values.get({
    spreadsheetId: config.sheetId,
    range: `${config.sheetTab}!B${rowNumber}:C${rowNumber}`,
  });
  const row = (res.data.values || [])[0] || [];
  return {
    username: (row[0] || '').trim(),
    password: (row[1] || '').trim(),
  };
}

async function setStatus() {
  /* Discord sheet khong co cot trang thai rieng */
}

const reserveAcc = async () => {};
const releaseAcc = async () => {};

function nowVN() {
  return new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
}

/** Danh dau da ban: ghi Nguoi mua = SOLD|label, giu user/pass de doi soat. */
async function markSold(rowNumber, buyerLabel) {
  const api = await init();
  const label = `SOLD|${buyerLabel || ''}`.slice(0, 200);
  await api.spreadsheets.values.batchUpdate({
    spreadsheetId: config.sheetId,
    requestBody: {
      valueInputOption: 'USER_ENTERED',
      data: [
        {
          range: `${config.sheetTab}!F${rowNumber}:G${rowNumber}`,
          values: [[label, nowVN()]],
        },
      ],
    },
  });
}

async function getNextMa() {
  const rows = await readRows();
  let max = 0;
  for (const r of rows) {
    const digits = String(r[0] || '').replace(/[^\d]/g, '');
    if (digits) {
      const n = parseInt(digits, 10);
      if (n > max) max = n;
    }
  }
  return String(max + 1);
}

async function appendAcc({ ma, username, password, gia }) {
  const api = await init();
  const giaNgan = Math.round((Number(gia) || 0) / 1000);
  const row = [ma, username || '', password || '', '', giaNgan || 0, '', '', ''];
  await api.spreadsheets.values.append({
    spreadsheetId: config.sheetId,
    range: `${config.sheetTab}!A:H`,
    valueInputOption: 'USER_ENTERED',
    insertDataOption: 'INSERT_ROWS',
    requestBody: { values: [row] },
  });
}

module.exports = {
  STATUS,
  init,
  getAcc,
  listAccs,
  getCreds,
  reserveAcc,
  markSold,
  releaseAcc,
  getNextMa,
  appendAcc,
  normalizeCode,
};
