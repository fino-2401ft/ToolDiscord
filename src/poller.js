// Vong polling SePay: ai CK thanh cong truoc nhan acc; cac don con lai bao "da bi nguoi khac mua".

const { EmbedBuilder } = require('discord.js');
const config = require('./config');
const sheets = require('./sheets');
const orders = require('./orders');
const penalties = require('./penalties');
const { findPayment } = require('./payment');
const { ZALO_URL } = require('./zalo');

function discordTime(ms) {
  const s = Math.floor(ms / 1000);
  return `<t:${s}:f> (<t:${s}:R>)`;
}

let isRunning = false;

async function fetchThread(client, threadId) {
  try {
    return await client.channels.fetch(threadId);
  } catch (_) {
    return null;
  }
}

async function deleteCard(client, order) {
  if (!order.cardChannelId || !order.cardMessageId) return;
  try {
    const channel = await client.channels.fetch(order.cardChannelId);
    const msg = await channel.messages.fetch(order.cardMessageId);
    await msg.delete();
  } catch (err) {
    console.error('[POLLER] Khong xoa duoc card acc:', err.message);
  }
}

async function notifyTaken(client, order) {
  const thread = await fetchThread(client, order.threadId);
  if (!thread) return;
  const embed = new EmbedBuilder()
    .setTitle('Acc đã được thanh toán bởi người khác')
    .setDescription(
      `Người khác đã chuyển khoản thành công trước cho acc **${order.accCode}**.\n` +
      `Nếu bạn đã chuyển khoản, vui lòng liên hệ nhân viên / Zalo để được hỗ trợ.`
    )
    .setColor(0xe67e22);
  await thread.send({ content: `<@${order.buyerId}>`, embeds: [embed] }).catch(() => {});
}

/** Huy cac don pending cung acc (tru don thang), khong tinh phat bo lo thanh toan. */
async function cancelSiblingOrders(client, winner) {
  const siblings = orders.getPendingForAcc(winner.accCode).filter((o) => o.ref !== winner.ref);
  for (const other of siblings) {
    await notifyTaken(client, other);
    orders.removeOrder(other.ref);
    console.log(`[POLLER] Don ${other.ref} thua cuoc (acc ${other.accCode} da ban cho ${winner.ref})`);
  }
}

async function deliverAcc(client, order) {
  const buyerLabel = `${order.buyerName || 'user'} (id:${order.buyerId})`;
  await sheets.markSold(order.rowNumber, buyerLabel);
  const creds = await sheets.getCreds(order.rowNumber);

  const thread = await fetchThread(client, order.threadId);
  if (thread) {
    const embed = new EmbedBuilder()
      .setTitle('✅ Thanh toán thành công!')
      .setDescription(
        `Cám ơn bạn đã mua acc **${order.accCode}**.\n` +
        `Thông tin đăng nhập ở dưới 👇\n\n` +
        `Cần đổi thông tin xin liên hệ Zalo: ${ZALO_URL}`
      )
      .setColor(0x2ecc71);

    await thread.send({ content: `<@${order.buyerId}>`, embeds: [embed] });
    await thread.send(
      `🔐 **Thông tin acc ${order.accCode}:**\n` +
      `> Tài khoản: ||${creds.username || '(trống)'}||\n` +
      `> Mật khẩu: ||${creds.password || '(trống)'}||`
    );
  } else {
    console.error(`[POLLER] Khong tim thay thread ${order.threadId} de giao acc ${order.accCode}`);
  }

  await deleteCard(client, order);
  await cancelSiblingOrders(client, order);

  penalties.clearFails(order.buyerId);
  orders.removeOrder(order.ref);
  console.log(`[POLLER] Da giao acc ${order.accCode} (ref ${order.ref}) cho ${order.buyerId}`);
}

/** Co tien vao: giao neu acc con; neu da ban thi bao thua. */
async function fulfillPaidOrder(client, order) {
  const acc = await sheets.getAcc(order.accCode);
  if (!acc || acc.trangThai === sheets.STATUS.SOLD) {
    await notifyTaken(client, order);
    orders.removeOrder(order.ref);
    console.log(`[POLLER] Don ${order.ref} co tien nhung acc ${order.accCode} da ban`);
    return;
  }

  try {
    await deliverAcc(client, order);
  } catch (err) {
    console.error(`[POLLER] Loi giao acc ${order.accCode}:`, err.message);
  }
}

async function expireOldOrders(client) {
  const timeoutMs = config.orderTimeoutMinutes * 60 * 1000;
  const now = Date.now();

  for (const order of orders.getPending()) {
    if (now - order.createdAt <= timeoutMs) continue;

    // Khong releaseAcc — acc khong bi giu cho khi bam mua.
    const pen = penalties.recordUnpaid(order.buyerId);

    const thread = await fetchThread(client, order.threadId);
    if (thread) {
      const base =
        `⏳ Đơn mua acc **${order.accCode}** đã hết hạn do chưa nhận được thanh toán.\n` +
        `Nút mua vẫn còn — bạn có thể bấm lại nếu acc chưa bán. ` +
        `Nếu đã chuyển tiền, vui lòng liên hệ nhân viên.`;
      const note = pen.locked
        ? `\n\n🚫 <@${order.buyerId}> bạn đã bỏ lỡ thanh toán **${pen.max} lần** nên bị ` +
          `**khóa mua acc**. Tính năng mua sẽ mở lại lúc ${discordTime(pen.lockedUntil)}.`
        : `\n\n⚠️ <@${order.buyerId}> bạn đã bỏ lỡ thanh toán **${pen.used}/${pen.max}** lần. ` +
          `Bỏ lỡ đủ **${pen.max} lần** sẽ bị **khóa mua acc ${config.buyLockHours}h**.`;
      await thread.send(base + note).catch(() => {});
    }

    orders.removeOrder(order.ref);
    console.log(
      `[POLLER] Don het han: acc ${order.accCode} (ref ${order.ref})` +
      (pen.locked ? ` | KHOA mua ${order.buyerId}` : ` | lo ${pen.used}/${pen.max} (${order.buyerId})`)
    );
  }
}

async function tick(client) {
  if (isRunning) return;
  isRunning = true;
  try {
    await expireOldOrders(client);

    const pending = orders.getPending();
    if (pending.length === 0) return;

    for (const order of pending) {
      // Don co the da bi huy khi sibling thang o vong truoc
      if (!orders.getPending().some((o) => o.ref === order.ref)) continue;

      let match;
      try {
        match = await findPayment(order.ref, order.amount);
      } catch (err) {
        console.error(`[POLLER] SePay loi khi doi soat ${order.ref}:`, err.message);
        continue;
      }
      if (!match) continue;
      if (orders.isTxProcessed(match.id)) continue;

      orders.markTxProcessed(match.id);
      await fulfillPaidOrder(client, order);
    }
  } finally {
    isRunning = false;
  }
}

function startPoller(client) {
  const intervalMs = Math.max(2, config.pollIntervalSeconds) * 1000;
  setInterval(() => tick(client), intervalMs);
  console.log(`[POLLER] Poller started - SePay doi soat moi ${config.pollIntervalSeconds}s`);
}

module.exports = { startPoller };
