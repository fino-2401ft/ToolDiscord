// Lenh /check ban Telegram (HTML). Chi gui vao nhom kin WRS Admin hoac chat rieng cua admin.

const config = require('./config');
const { escapeHtml } = require('./card');
const { formatVnd } = require('../format');
const { lookupAcc, STATUS_TEXT } = require('../acc-check');

async function checkText(code) {
  const r = await lookupAcc(code);
  const lines = [`<b>🔎 Acc ${escapeHtml(code)}</b>`];

  if (r.credsError) {
    lines.push(`Tài khoản / mật khẩu: ⚠️ không đọc được Google Sheet (${escapeHtml(r.credsError)})`);
  } else if (!r.creds) {
    lines.push('Tài khoản / mật khẩu: ⚠️ không có mã này trong Google Sheet');
  } else {
    const show = (v) => (v ? `<code>${escapeHtml(v)}</code>` : '(trống)');
    lines.push(`Tài khoản: ${show(r.creds.username)}`, `Mật khẩu: ${show(r.creds.password)}`);
  }

  if (r.webError) {
    lines.push(`Tình trạng: ⚠️ không đọc được web (${escapeHtml(r.webError)})`);
  } else if (!r.web) {
    lines.push('Tình trạng: ⚫ Đã ẩn hoặc không có trên web');
  } else {
    lines.push(
      `Tình trạng: ${STATUS_TEXT[r.web.status] || escapeHtml(r.web.status)}`,
      `Giá: <b>${formatVnd(r.web.price)}</b>`
    );
  }
  lines.push(`Link: ${config.webUrl}acc/${encodeURIComponent(code)}`);
  return lines.join('\n');
}

module.exports = { checkText };
