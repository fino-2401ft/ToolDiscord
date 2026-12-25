// Lenh /sold va /gop (dung chung Discord + Telegram): doi trang thai acc tren web qua API rieng cua bot.
// Web tu tao don, tinh han gop, dong bo Google Sheet; bot tu go tin ban o vong kiem tra ke tiep.

require('dotenv').config();
const { formatVnd } = require('./format');

const DEFAULT_DAYS = 30;
const SOLD_USAGE = 'Cú pháp: /sold <mã> <tên người mua>\nVí dụ: /sold 293 Nguyễn Văn A';
const GOP_USAGE =
  'Cú pháp: /gop <mã> <tiền góp trước> <số ngày, bỏ trống = 30> <tên người mua>\n' +
  'Ví dụ: /gop 293 2tr 45 Nguyễn Văn A\n' +
  'Tiền ghi được: 2000000, 2.000.000, 2tr, 1tr5, 500k';

/** "2000000" | "2.000.000" | "2tr" | "1tr5" | "1.5tr" | "500k" -> dong; khong hieu -> null. */
function parseMoney(raw) {
  const s = String(raw || '').trim().toLowerCase().replace(/(vnđ|vnd|đ)$/, '');
  let m;
  let n = null;
  if (/^\d+$/.test(s)) n = Number(s);
  else if (/^\d{1,3}([.,]\d{3})+$/.test(s)) n = Number(s.replace(/[.,]/g, ''));
  else if ((m = s.match(/^(\d+)(?:tr|m)(\d{1,3})?$/))) n = Number(`${m[1]}.${m[2] || 0}`) * 1e6;
  else if ((m = s.match(/^(\d+)[.,](\d{1,3})(?:tr|m)$/))) n = Number(`${m[1]}.${m[2]}`) * 1e6;
  else if ((m = s.match(/^(\d+)k$/))) n = Number(m[1]) * 1000;
  if (n === null) return null;
  n = Math.round(n);
  if (n > 0 && n < 1000) return null; // "500" -> khong doan la 500 nghin hay 500 dong
  return n;
}

const cleanName = (v) => String(v || '').trim().replace(/\s+/g, ' ');

/** "<ma> <ten>" -> payload, sai cu phap -> null. */
function parseSold(text) {
  const m = String(text || '').trim().match(/^(\d+)\s+(\S[\s\S]*)$/);
  return m ? { code: m[1], status: 'SOLD', buyerName: cleanName(m[2]) } : null;
}

/** "<ma> <tien> [so ngay] <ten>" -> payload, sai cu phap -> null. */
function parseGop(text) {
  const m = String(text || '').trim().match(/^(\d+)\s+(\S+)\s+(?:(\d{1,3})\s+)?(\S[\s\S]*)$/);
  if (!m) return null;
  const contributed = parseMoney(m[2]);
  const days = m[3] ? Number(m[3]) : DEFAULT_DAYS;
  const buyerName = cleanName(m[4]);
  // Ten chi toan so: nhieu kha nang go thieu ten hoac tach tien bang dau cach
  if (contributed === null || days < 1 || days > 365 || /^[\d\s.,]+$/.test(buyerName)) return null;
  return { code: m[1], status: 'RESERVED', contributed, days, buyerName };
}

/** Goi web doi trang thai; tra ve noi dung tra loi (chu tron, noi goi tu escape). */
async function applyStatus({ code, ...payload }) {
  const key = (process.env.BOT_API_KEY || '').trim();
  if (!key) return '⚠️ Bot chưa có BOT_API_KEY trong .env nên chưa đổi được trạng thái acc.';
  if (payload.buyerName.length > 80) return '⚠️ Tên người mua dài quá 80 ký tự.';
  const base = ((process.env.WRSHOP_API_URL || '').trim() || 'https://furywr.com').replace(/\/$/, '');

  let res;
  try {
    res = await fetch(`${base}/api/integrations/bot/accounts/${code}/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'x-bot-key': key },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(20_000),
    });
  } catch (err) {
    return `⚠️ Không nhận được trả lời từ web (${err.name}). Gõ /check ${code} để xem đã đổi chưa trước khi thử lại.`;
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401) return '⚠️ Web từ chối: BOT_API_KEY của bot và web không khớp.';
    const message = Array.isArray(body.message) ? body.message.join('; ') : body.message;
    // 404 do web chua co API moi (thong bao cua Nest bat dau bang "Cannot POST")
    if (res.status === 404 && (!message || /^Cannot POST/.test(message))) {
      return '⚠️ Web chưa cập nhật bản có lệnh này.';
    }
    return `⚠️ Không đổi được acc ${code}: ${message || `HTTP ${res.status}`}`;
  }

  const tail = 'Tin bán sẽ tự gỡ trong ít giây.';
  if (body.status === 'SOLD') {
    return [
      `✅ Acc ${code}: ĐÃ BÁN${body.settled ? ' (tất toán đơn góp)' : ''}`,
      `Người mua: ${body.buyerName}`,
      `Giá: ${formatVnd(body.price)}`,
      tail,
    ].join('\n');
  }
  const due = new Date(body.dueAt).toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
  return [
    `✅ Acc ${code}: ĐANG GÓP`,
    `Người mua: ${body.buyerName}`,
    `Góp trước: ${formatVnd(body.contributed)} / ${formatVnd(body.price)}`,
    `Còn lại: ${formatVnd(body.price - body.contributed)}`,
    `Hạn tất toán: ${due} (${payload.days || DEFAULT_DAYS} ngày)`,
    tail,
  ].join('\n');
}

module.exports = { parseMoney, parseSold, parseGop, applyStatus, SOLD_USAGE, GOP_USAGE, DEFAULT_DAYS };
