// Cau hinh bot Telegram (doc tu .env chung voi bot Discord, chi dung bien TG_*).
require('dotenv').config();

function env(name, fallback = '') {
  const v = process.env[name];
  return v && v.trim() !== '' ? v.trim() : fallback;
}

/** Topic id (message_thread_id) -> so; trong -> null. */
function topic(name) {
  const v = env(name);
  return /^\d+$/.test(v) ? Number(v) : null;
}

// TG_ADMINS: user id so hoac @username, cach nhau dau phay. Vd: 123456789,@fino2401
const admins = env('TG_ADMINS')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

module.exports = {
  token: env('TG_BOT_TOKEN'),
  // Nhom ban (supergroup bat Topics), dang -100xxxxxxxxxx
  groupId: env('TG_GROUP_ID'),
  topics: {
    premium: topic('TG_TOPIC_PREMIUM'), // >= 5tr
    vip: topic('TG_TOPIC_VIP'), // 1tr - < 5tr
    giaRe: topic('TG_TOPIC_GIA_RE'), // < 1tr
    contact: topic('TG_TOPIC_CONTACT'), // "Ho tro & Tra gop"
    admin: topic('TG_TOPIC_ADMIN'), // "WRS Admin": noi go lenh quan ly trong nhom ban
  },
  // (Tuy chon) nhom private rieng cho nhan vien, KHAC nhom ban
  adminChatId: env('TG_ADMIN_CHAT_ID'),
  adminIds: new Set(admins.filter((a) => /^\d+$/.test(a))),
  adminUsernames: new Set(
    admins.filter((a) => !/^\d+$/.test(a)).map((a) => a.replace(/^@/, '').toLowerCase())
  ),

  contactUrl: env('TG_CONTACT_URL', 'https://t.me/fino2401'),
  zaloUrl: env('ZALO_URL', 'https://zalo.me/0968893228'),
  webUrl: 'https://furywr.com/',
  // Xoa tin lenh + ket qua trong nhom sau bao nhieu giay ke tu luc lenh chay xong
  cleanupSeconds: Math.max(1, parseInt(env('TG_CLEANUP_SECONDS', '600'), 10) || 600),
  syncIntervalSeconds: Math.max(5, parseInt(env('TG_SYNC_INTERVAL_SECONDS', '10'), 10) || 10),
};
