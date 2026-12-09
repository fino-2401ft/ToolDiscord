// Xu ly mua acc: tao thread + QR, KHONG giu cho / KHONG khoa nut.
// Nhieu nguoi co the bam mua cung luc; ai chuyen khoan thanh cong truoc se nhan acc
// (giong wrshop web).

const { ChannelType, EmbedBuilder } = require('discord.js');
const config = require('./config');
const locks = require('./locks');
const sheets = require('./sheets');
const orders = require('./orders');
const penalties = require('./penalties');
const { buildQrUrl } = require('./vietqr');
const { formatVnd } = require('./format');
const { ZALO_URL } = require('./zalo');

function discordTime(ms) {
  const s = Math.floor(ms / 1000);
  return `<t:${s}:f> (<t:${s}:R>)`;
}

async function tempReply(message, content, seconds = 10) {
  try {
    const sent = await message.reply(content);
    setTimeout(() => sent.delete().catch(() => {}), seconds * 1000);
  } catch (_) {
    /* bo qua */
  }
}

/** Acc van dang ban: con, hoac dang_giao_dich so sot tu co che cu. */
function isStillForSale(status) {
  return status === sheets.STATUS.AVAILABLE || status === sheets.STATUS.RESERVED;
}

/**
 * @param {object} p
 * @param {string} p.code
 * @param {object} p.user
 * @param {object} p.channel
 * @param {object} [p.card]
 * @returns {Promise<{ok:boolean, text:string, accMa?:string}>}
 */
async function startPurchase({ code, user, channel, card }) {
  const { normalizeCode } = sheets;
  code = normalizeCode(code);
  if (!code) {
    return { ok: false, text: `Cú pháp: \`${config.commandPrefix} <mã acc>\` (ví dụ: \`${config.commandPrefix} 001\`)` };
  }

  const lockedTs = penalties.lockedUntil(user.id);
  if (lockedTs) {
    return {
      ok: false,
      text:
        `🚫 Bạn đang bị **tạm khóa mua acc** do bỏ lỡ thanh toán **${config.buyMaxUnpaid} lần**.\n` +
        `Tính năng mua sẽ mở lại lúc ${discordTime(lockedTs)}.`,
    };
  }

  // Khoa ngan (chi tranh tao don trung khi bam lien tuc), KHONG chan nguoi khac mua.
  if (!locks.tryLock(`${code}:${user.id}`)) {
    return { ok: false, text: `⏳ Đang tạo đơn, vui lòng đợi giây lát.` };
  }

  try {
    if (orders.hasPendingForUserAndAcc(user.id, code)) {
      return {
        ok: false,
        text: `⚠️ Bạn đã có đơn đang chờ thanh toán cho acc **${code}**. Kiểm tra thread riêng của bạn.`,
      };
    }

    const acc = await sheets.getAcc(code);

    if (!acc) {
      console.error(`[BUYACC] Khong tim thay ma ${code} | sheet=${config.sheetId} tab=${config.sheetTab}`);
      return {
        ok: false,
        text:
          `❌ Không tìm thấy acc có mã **${code}** trong Sheet Discord (\`${config.sheetTab}\`).\n` +
          `Liên hệ nhân viên hoặc Zalo: ${ZALO_URL}`,
      };
    }

    const credsCheck = await sheets.getCreds(acc.rowNumber);
    if (!credsCheck.username || !credsCheck.password) {
      return {
        ok: false,
        text: `⚠️ Acc **${code}** thiếu username/password trên Sheet. Liên hệ nhân viên.`,
      };
    }
    if (acc.trangThai === sheets.STATUS.SOLD) {
      return { ok: false, text: `❌ Acc **${code}** đã được thanh toán bởi người khác.` };
    }
    if (!isStillForSale(acc.trangThai)) {
      return { ok: false, text: `❌ Acc **${code}** hiện không còn bán.` };
    }

    // Gia uu tien theo web (neu con ban); fallback Sheet Discord.
    let gia = acc.gia;
    try {
      const { fetchAccountDetail } = require('./web');
      const detail = await fetchAccountDetail(code);
      if (detail && detail.status === 'AVAILABLE' && detail.price > 0) {
        gia = detail.price;
      } else if (detail && detail.status && detail.status !== 'AVAILABLE') {
        return { ok: false, text: `❌ Acc **${code}** không còn bán trên web.` };
      }
    } catch (_) {
      /* dung gia sheet */
    }

    if (!gia || gia <= 0) {
      return { ok: false, text: `⚠️ Acc **${code}** chưa có giá hợp lệ. Liên hệ nhân viên.` };
    }

    const buyerName = user.username.slice(0, 40);
    const thread = await channel.threads.create({
      name: `🛒│${acc.ma}│${buyerName}`.slice(0, 100),
      type: ChannelType.PrivateThread,
      invitable: false,
      reason: `Don mua acc ${acc.ma} cua ${buyerName}`,
    });
    await thread.members.add(user.id);

    const ref = orders.generateRef();
    const qrUrl = buildQrUrl(gia, ref);

    const staffMention = config.staffRoleId ? `<@&${config.staffRoleId}> ` : '';
    const bankFields = [
      { name: '🏦 Ngân hàng', value: config.bankCode, inline: true },
      { name: '💳 Số tài khoản', value: `\`${config.bankAccount}\``, inline: true },
    ];
    if (config.bankAccountName) {
      bankFields.push({ name: '👤 Chủ TK', value: config.bankAccountName, inline: true });
    }

    const embed = new EmbedBuilder()
      .setTitle(`🧾 Đơn mua acc ${acc.ma}`)
      .setDescription(
        `${acc.ten ? `**${acc.ten}**\n\n` : ''}` +
        `Quét QR và chuyển khoản **đúng số tiền**, giữ nguyên nội dung CK.\n` +
        `Acc vẫn đang bán — **ai chuyển khoản thành công trước sẽ nhận acc**.\n` +
        `Hệ thống tự kiểm tra qua SePay.\n\n` +
        `⚠️ Lưu ý: bấm mua **${config.buyMaxUnpaid} lần** mà không thanh toán sẽ bị ` +
        `**khóa mua acc ${config.buyLockHours}h**.`
      )
      .addFields(
        ...bankFields,
        { name: '💰 Số tiền', value: formatVnd(gia), inline: true },
        { name: '📝 Nội dung CK', value: `\`${ref}\``, inline: true },
        { name: '⏳ Hạn thanh toán', value: `${config.orderTimeoutMinutes} phút`, inline: true },
      )
      .setImage(qrUrl)
      .setFooter({ text: 'LƯU Ý: chuyển ĐÚNG số tiền và ĐÚNG nội dung. KHÔNG sửa nội dung CK.' })
      .setColor(0x2ecc71);

    await thread.send({
      content: `${staffMention}<@${user.id}> đây là luồng giao dịch riêng của bạn 👇`,
      embeds: [embed],
    });

    orders.addOrder({
      ref,
      accCode: acc.ma,
      rowNumber: acc.rowNumber,
      amount: gia,
      buyerId: user.id,
      buyerName: user.username,
      threadId: thread.id,
      cardChannelId: card ? card.channelId : null,
      cardMessageId: card ? card.messageId : null,
      createdAt: Date.now(),
    });

    return {
      ok: true,
      text: `✅ Đã tạo luồng thanh toán cho acc **${acc.ma}**. Ai CK thành công trước sẽ nhận acc — kiểm tra thread mới nhé!`,
      accMa: acc.ma,
    };
  } catch (err) {
    console.error('[BUYACC] Loi xu ly don:', err.message);
    return { ok: false, text: '⚠️ Có lỗi khi tạo đơn. Vui lòng thử lại hoặc liên hệ nhân viên.' };
  } finally {
    locks.unlock(`${code}:${user.id}`);
  }
}

async function handleBuyAcc(message) {
  const parts = message.content.trim().split(/\s+/);
  const code = (parts[1] || '').trim();

  const result = await startPurchase({ code, user: message.author, channel: message.channel });

  if (result.ok) {
    message.delete().catch(() => {});
    await tempReply(message, `<@${message.author.id}> ${result.text}`, 8);
  } else {
    await tempReply(message, result.text);
  }
}

async function handleBuyButton(interaction) {
  const matched = String(interaction.customId || '').match(/^buy:(.+)$/i);
  const code = matched ? matched[1] : '';

  await interaction.deferReply({ ephemeral: true });

  // Thread mua tao tu kenh goc (neu bam trong thread thi lay parent)
  const baseChannel =
    interaction.channel?.isThread?.() && interaction.channel.parent
      ? interaction.channel.parent
      : interaction.channel;

  const result = await startPurchase({
    code,
    user: interaction.user,
    channel: baseChannel,
    card: { channelId: interaction.message.channelId, messageId: interaction.message.id },
  });

  await interaction.editReply({ content: result.text });
}

module.exports = { handleBuyAcc, handleBuyButton, formatVnd }; // formatVnd re-export tu ./format
