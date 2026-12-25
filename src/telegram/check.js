// Lenh /check: tinh trang acc (web) + tai khoan / mat khau (Google Sheet).
// KHONG log noi dung tra ve; noi goi chi duoc gui vao nhom kin WRS Admin hoac chat rieng cua admin.

const config = require('./config');
const { escapeHtml } = require('./card');
const { formatVnd } = require('../format');
const { fetchAccountDetail } = require('../web');

const STATUS_TEXT = {
  AVAILABLE: '🟢 Đang bán',
  RESERVED: '🟡 Đang góp / giữ chỗ',
  SOLD: '🔴 Đã bán',
};

async function readCreds(code) {
  // Nap khi can: sheets.js keo theo config cua bot Discord (thieu bien se thoat tien trinh)
  const sheets = require('../sheets');
  const acc = await sheets.getAcc(code);
  return acc ? sheets.getCreds(acc.rowNumber) : null;
}

async function checkText(code) {
  const [web, sheet] = await Promise.allSettled([fetchAccountDetail(code), readCreds(code)]);
  const lines = [`<b>🔎 Acc ${escapeHtml(code)}</b>`];

  if (sheet.status === 'rejected') {
    lines.push(`Tài khoản / mật khẩu: ⚠️ không đọc được Google Sheet (${escapeHtml(sheet.reason.message)})`);
  } else if (!sheet.value) {
    lines.push('Tài khoản / mật khẩu: ⚠️ không có mã này trong Google Sheet');
  } else {
    const show = (v) => (v ? `<code>${escapeHtml(v)}</code>` : '(trống)');
    lines.push(`Tài khoản: ${show(sheet.value.username)}`, `Mật khẩu: ${show(sheet.value.password)}`);
  }

  if (web.status === 'rejected') {
    lines.push(`Tình trạng: ⚠️ không đọc được web (${escapeHtml(web.reason.message)})`);
  } else if (!web.value) {
    lines.push('Tình trạng: ⚫ Đã ẩn hoặc không có trên web');
  } else {
    lines.push(
      `Tình trạng: ${STATUS_TEXT[web.value.status] || escapeHtml(web.value.status)}`,
      `Giá: <b>${formatVnd(web.value.price)}</b>`
    );
  }
  lines.push(`Link: ${config.webUrl}acc/${encodeURIComponent(code)}`);
  return lines.join('\n');
}

module.exports = { checkText };
