// Lenh nhan vien:
//   dangacc <username>|<password>|<gia>|<trang thai>|<mo ta>  (+ dinh kem anh)
//   xoaacc <ma> | xoaacc all

const { PermissionFlagsBits } = require('discord.js');
const axios = require('axios');
const config = require('./config');
const sheets = require('./sheets');
const cloudinary = require('./cloudinary');
const { formatVnd } = require('./format');
const { buildAccCard, MAX_IMAGES, codeFromComponents } = require('./cards');

function isStaff(member) {
  if (!member) return false;
  if (member.permissions.has(PermissionFlagsBits.Administrator)) return true;
  return config.staffRoleId ? member.roles.cache.has(config.staffRoleId) : false;
}

const recentPosts = new Map();
const POST_COOLDOWN_MS = 5000;

const USAGE_POST =
  `Cú pháp: \`${config.postCommandPrefix} <username>|<password>|<giá>|<trạng thái>|<mô tả>\`\n` +
  `Kèm **đính ảnh** vào tin nhắn (bot sẽ tự up lên Cloudinary).\n` +
  `Trạng thái: \`con\` / \`dang_giao_dich\` / \`da_ban\` (bỏ trống = \`con\`).\n` +
  `Ví dụ: \`${config.postCommandPrefix} user01|pass01|50000|con|Acc full skin VIP\``;

function imageAttachments(message) {
  return [...message.attachments.values()].filter((a) => {
    const ct = a.contentType || '';
    return ct.startsWith('image/') || /\.(png|jpe?g|gif|webp|bmp)$/i.test(a.name || a.url || '');
  });
}

async function fetchImageDataUri(url) {
  const res = await axios.get(url, {
    responseType: 'arraybuffer',
    timeout: 30000,
    headers: { 'User-Agent': 'Mozilla/5.0 TocChienStoreBot' },
  });
  const ct = res.headers['content-type'] || 'image/png';
  const b64 = Buffer.from(res.data).toString('base64');
  return `data:${ct};base64,${b64}`;
}

function normalizeStatus(raw) {
  const s = String(raw || '').trim().toLowerCase().replace(/\s+/g, '_');
  const allowed = [sheets.STATUS.AVAILABLE, sheets.STATUS.RESERVED, sheets.STATUS.SOLD];
  return allowed.includes(s) ? s : sheets.STATUS.AVAILABLE;
}

function pickCategory(gia) {
  if (gia >= 5_000_000) return { name: 'acc-vip', channelId: config.channelAccVip };
  if (gia >= 1_000_000) return { name: 'acc-ngon', channelId: config.channelAccNgon };
  return { name: 'acc-gia-re', channelId: config.channelAccGiaRe };
}

async function handlePostAcc(message) {
  if (!isStaff(message.member)) {
    const warn = await message.reply('⛔ Chỉ nhân viên mới dùng được lệnh này.').catch(() => null);
    if (warn) setTimeout(() => warn.delete().catch(() => {}), 8000);
    return;
  }

  const body = message.content.trim().slice(config.postCommandPrefix.length).trim();

  if (!body) {
    await sendTemp(message.channel, USAGE_POST, 15);
    message.delete().catch(() => {});
    return;
  }

  const key = `${message.channelId}|${body}`;
  if (Date.now() - (recentPosts.get(key) || 0) < POST_COOLDOWN_MS) {
    console.log('[POST] Bo qua lenh dangacc trung (trong 5s)');
    message.delete().catch(() => {});
    return;
  }
  recentPosts.set(key, Date.now());

  const fields = body.split('|');
  const username = (fields[0] || '').trim();
  const password = (fields[1] || '').trim();
  const giaRaw = (fields[2] || '').trim();
  const trangThai = normalizeStatus(fields[3]);
  const moTa = fields.slice(4).join('|').trim();
  const gia = parseInt(giaRaw.replace(/[^\d]/g, ''), 10) || 0;

  if (!username || !password || !gia) {
    await sendTemp(message.channel, `❌ Thiếu **username / password / giá**.\n${USAGE_POST}`, 15);
    message.delete().catch(() => {});
    return;
  }

  const attachments = imageAttachments(message).slice(0, MAX_IMAGES);

  if (attachments.length && !cloudinary.isConfigured()) {
    message.delete().catch(() => {});
    await sendTemp(
      message.channel,
      '⚠️ Chưa cấu hình Cloudinary (CLOUDINARY_CLOUD_NAME / API_KEY / API_SECRET) nên không up được ảnh.'
    );
    return;
  }

  let dataUris = [];
  try {
    dataUris = await Promise.all(attachments.map((a) => fetchImageDataUri(a.url)));
  } catch (err) {
    message.delete().catch(() => {});
    console.error('[POST] Loi tai anh tu Discord:', err.message);
    await sendTemp(message.channel, `⚠️ Lỗi tải ảnh từ Discord: ${err.message}`);
    return;
  }

  message.delete().catch(() => {});

  try {
    let anhUrls = '';
    if (dataUris.length) {
      const uploaded = await cloudinary.uploadManyFromUrls(dataUris);
      anhUrls = uploaded.join('\n');
    }

    const ma = await sheets.getNextMa();
    await sheets.appendAcc({ ma, username, password, gia, trangThai, anhUrls, moTa });

    const anhList = anhUrls ? anhUrls.split('\n') : [];
    const acc = { ma, ten: '', gia, trangThai, anhList, anh: anhList[0] || '', ghiChu: moTa };
    const card = buildAccCard(acc, trangThai === sheets.STATUS.SOLD);

    const cat = pickCategory(gia);
    let target = message.channel;
    if (cat.channelId) {
      try {
        target = await message.client.channels.fetch(cat.channelId);
      } catch (_) {
        target = message.channel;
      }
    }
    await target.send(card);

    console.log(`[POST] Da them acc ${ma} (${anhList.length} anh) -> ${cat.name} boi ${message.author.tag}`);
    await sendTemp(
      message.channel,
      `✅ Đã thêm acc **${ma}** (${anhList.length} ảnh, giá ${formatVnd(gia)}) và đăng vào **${cat.name}**.`
    );
  } catch (err) {
    console.error('[POST] Loi them acc:', err.message);
    await sendTemp(message.channel, `⚠️ Lỗi khi thêm acc: ${err.message}`);
  }
}

async function deleteAccCards(client, accMa) {
  const target = accMa ? String(accMa).toLowerCase() : null;
  let deleted = 0;
  const channelIds = new Set(config.buyChannelIds);
  for (const id of [config.channelAccVip, config.channelAccNgon, config.channelAccGiaRe]) {
    if (id) channelIds.add(id);
  }

  for (const channelId of channelIds) {
    let channel;
    try {
      channel = await client.channels.fetch(channelId);
    } catch (_) {
      continue;
    }
    if (!channel || !channel.messages || typeof channel.messages.fetch !== 'function') continue;

    let messages;
    try {
      messages = await channel.messages.fetch({ limit: 100 });
    } catch (_) {
      continue;
    }

    for (const msg of messages.values()) {
      if (!msg.author || msg.author.id !== client.user.id) continue;
      // Card = tin bot co nut mang ma acc (support:/buy:/installment:)
      const code = codeFromComponents(msg);
      if (!code) continue;
      if (target && code.toLowerCase() !== target) continue;
      try {
        await msg.delete();
        deleted++;
      } catch (_) {
        /* bo qua */
      }
    }
  }
  return deleted;
}

async function sendTemp(channel, content, seconds = 8) {
  const m = await channel.send(content).catch(() => null);
  if (m) setTimeout(() => m.delete().catch(() => {}), seconds * 1000);
  return m;
}

async function handleDeleteAcc(message) {
  if (!isStaff(message.member)) {
    const warn = await message.reply('⛔ Chỉ nhân viên mới dùng được lệnh này.').catch(() => null);
    if (warn) setTimeout(() => warn.delete().catch(() => {}), 8000);
    return;
  }

  const parts = message.content.trim().split(/\s+/);
  const arg = (parts[1] || '').trim().toLowerCase();

  if (!arg) {
    await sendTemp(
      message.channel,
      `Cú pháp: \`${config.deleteCommandPrefix} <mã>\` hoặc \`${config.deleteCommandPrefix} all\` (chỉ xóa card trong Discord, không đụng Sheet).`,
      10
    );
    message.delete().catch(() => {});
    return;
  }

  message.delete().catch(() => {});

  try {
    const cards = await deleteAccCards(message.client, arg === 'all' ? null : arg);
    if (arg === 'all') {
      console.log(`[DELETE] Da xoa ${cards} card (all) trong Discord boi ${message.author.tag}`);
      await sendTemp(message.channel, `✅ Đã xóa **${cards}** card khỏi kênh bán (không đụng tới Sheet).`);
    } else {
      console.log(`[DELETE] Da xoa ${cards} card acc ${arg} trong Discord boi ${message.author.tag}`);
      await sendTemp(
        message.channel,
        cards
          ? `✅ Đã xóa **${cards}** card acc **${arg}** khỏi kênh bán (không đụng tới Sheet).`
          : `Không tìm thấy card acc **${arg}** trong kênh để xóa.`
      );
    }
  } catch (err) {
    console.error('[DELETE] Loi xoa card:', err.message);
    await sendTemp(message.channel, '⚠️ Có lỗi khi xóa card. Thử lại sau.');
  }
}

module.exports = { handlePostAcc, handleDeleteAcc, buildAccCard };
