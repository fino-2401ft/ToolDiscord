// Du lieu lenh /check (dung chung Discord + Telegram): tai khoan / mat khau (Google Sheet) + tinh trang (web).
// KHONG log ket qua; noi goi chi duoc hien o noi kin cua admin.

const { fetchAccountDetail } = require('./web');

const STATUS_TEXT = {
  AVAILABLE: '🟢 Đang bán',
  RESERVED: '🟡 Đang góp / giữ chỗ',
  SOLD: '🔴 Đã bán',
};

async function readCreds(code) {
  // Nap khi can: sheets.js keo theo config cua bot Discord (thieu bien se thoat tien trinh)
  const sheets = require('./sheets');
  const acc = await sheets.getAcc(code);
  return acc ? sheets.getCreds(acc.rowNumber) : null;
}

/** creds / web = null: khong co ma do; *Error: doc loi. */
async function lookupAcc(code) {
  const [web, sheet] = await Promise.allSettled([fetchAccountDetail(code), readCreds(code)]);
  return {
    creds: sheet.value || null,
    credsError: sheet.reason ? sheet.reason.message : '',
    web: web.value || null,
    webError: web.reason ? web.reason.message : '',
  };
}

module.exports = { lookupAcc, STATUS_TEXT };
