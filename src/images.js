// Lenh nhan vien: xoaanh — an bot anh tren card acc trong Discord (anh tren web giu nguyen).
//   xoaanh <ma>            -> liet ke anh dang hien tren card, danh so 1, 2, 3...
//   xoaanh <ma> 2 3        -> an anh so 2 va 3 (so theo danh sach o tren)
//   xoaanh <ma> hien       -> hien lai tat ca anh (lay lai anh tu web)

const { PermissionFlagsBits } = require('discord.js');
const config = require('./config');
const { fetchAccountDetail, discordImageUrls } = require('./web');
const { buildImageEmbeds, MAX_IMAGES } = require('./cards');
const hidden = require('./hidden-images');
const { findListingsForCode } = require('./web-sync');

function isStaff(member) {
  if (!member) return false;
  if (member.permissions.has(PermissionFlagsBits.Administrator)) return true;
  return config.staffRoleId ? member.roles.cache.has(config.staffRoleId) : false;
}

async function sendTemp(channel, content, seconds = 30) {
  const m = await channel.send(content).catch(() => null);
  if (m) setTimeout(() => m.delete().catch(() => {}), seconds * 1000);
}

function embedImageUrl(e) {
  return e.image?.url || e.data?.image?.url || null;
}

/** Anh dang hien tren card (theo thu tu). */
function cardImages(msg) {
  return (msg.embeds || []).map(embedImageUrl).filter(Boolean);
}

async function webImages(ma) {
  const detail = await fetchAccountDetail(ma);
  if (!detail) return null;
  return discordImageUrls(detail);
}

/** Sua embed anh tren moi card cua acc, giu nguyen chu + nut. */
async function editCards(cards, ma, images) {
  let edited = 0;
  for (const msg of cards) {
    try {
      await msg.edit({ embeds: buildImageEmbeds(ma, images.slice(0, MAX_IMAGES)) });
      edited += 1;
    } catch (err) {
      console.warn(`[IMAGES] Khong sua duoc card ${msg.id} acc ${ma}:`, err.message);
    }
  }
  return edited;
}

async function handleXoaAnh(message) {
  if (!isStaff(message.member)) {
    await sendTemp(message.channel, '⛔ Chỉ nhân viên mới dùng được lệnh này.', 8);
    return;
  }
  const [, rawMa, ...rest] = message.content.trim().split(/\s+/);
  const ma = String(rawMa || '').replace(/^#/, '');
  const p = config.xoaAnhCommandPrefix;
  message.delete().catch(() => {});

  if (!/^\d+$/.test(ma)) {
    await sendTemp(
      message.channel,
      `Cú pháp:\n` +
        `\`${p} <mã>\` — xem ảnh đang hiện trên card (đánh số)\n` +
        `\`${p} <mã> 2 3\` — ẩn ảnh số 2 và 3 trên card Discord\n` +
        `\`${p} <mã> hien\` — hiện lại tất cả ảnh\n` +
        `_Chỉ ẩn trên Discord, ảnh trên web giữ nguyên._`
    );
    return;
  }

  try {
    const cards = await findListingsForCode(message.client, ma);
    const arg = (rest[0] || '').toLowerCase();

    // Hien lai tat ca anh
    if (['hien', 'hiện', 'reset', 'all'].includes(arg)) {
      const n = hidden.reset(ma);
      const images = await webImages(ma);
      if (!images) {
        await sendTemp(message.channel, `⚠️ Không tìm thấy acc **${ma}** trên web để lấy lại ảnh.`);
        return;
      }
      const edited = await editCards(cards, ma, images);
      await sendTemp(
        message.channel,
        `✅ Acc **${ma}**: bỏ ẩn **${n}** ảnh, card hiện lại **${Math.min(images.length, MAX_IMAGES)}** ảnh ` +
          `(đã sửa ${edited} card).`
      );
      return;
    }

    // Danh sach anh dang hien: uu tien card dang co tren kenh, chua co card thi lay tu web
    const current = cards.length
      ? cardImages(cards[0])
      : hidden.filterImages(ma, (await webImages(ma)) || []);

    if (!rest.length) {
      if (!current.length) {
        await sendTemp(message.channel, `Acc **${ma}** không có ảnh nào đang hiện.`);
        return;
      }
      const list = current.map((u, i) => `**${i + 1}.** <${u}>`).join('\n');
      await sendTemp(
        message.channel,
        `🖼️ Ảnh đang hiện trên card acc **${ma}**${cards.length ? '' : ' (chưa có card, lấy theo web)'}:\n${list}\n\n` +
          `Ẩn ảnh: \`${p} ${ma} <số> <số>...\``,
        90
      );
      return;
    }

    const nums = [...new Set(rest.map((x) => parseInt(x, 10)))];
    const bad = nums.filter((n) => !Number.isInteger(n) || n < 1 || n > current.length);
    if (bad.length || !nums.length) {
      await sendTemp(
        message.channel,
        `⚠️ Số ảnh không hợp lệ. Card acc **${ma}** đang có **${current.length}** ảnh (số từ 1 đến ${current.length}). ` +
          `Gõ \`${p} ${ma}\` để xem danh sách.`
      );
      return;
    }

    const toHide = nums.map((n) => current[n - 1]);
    hidden.hide(ma, toHide);
    const remaining = current.filter((u) => !toHide.includes(u));
    const edited = await editCards(cards, ma, remaining);
    await sendTemp(
      message.channel,
      `✅ Acc **${ma}**: đã ẩn ảnh số **${nums.sort((a, b) => a - b).join(', ')}**, còn **${remaining.length}** ảnh` +
        (cards.length ? ` (đã sửa ${edited} card).` : ' — chưa có card, khi bot đăng sẽ không kèm các ảnh này.') +
        `\nHiện lại: \`${p} ${ma} hien\``
    );
    console.log(`[IMAGES] ${message.author.tag} an ${toHide.length} anh acc ${ma}`);
  } catch (err) {
    console.error('[IMAGES] xoaanh loi:', err.message);
    await sendTemp(message.channel, `⚠️ Lỗi: ${err.message}`);
  }
}

module.exports = { handleXoaAnh };
