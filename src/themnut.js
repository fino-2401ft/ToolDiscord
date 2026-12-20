// Lenh nhan vien: themnut
// Gan nut Mua / Tra gop / Zalo TRUC TIEP tren tin ban acc.
// - Tin cua bot -> edit tai cho (them components).
// - Tin nguoi khac / webhook -> Discord KHONG cho edit: bot dang lai cung noi dung + nut, xoa tin cu.
// Khong con reply "chuyen tiep" chi de gan nut.

const { PermissionFlagsBits, EmbedBuilder } = require('discord.js');
const config = require('./config');
const sheets = require('./sheets');
const { fetchAvailableWebCodes, fetchAccountDetail, discordImageUrls } = require('./web');
const {
  buildAccButtons,
  buildAccCard,
  extractAccCode,
  codeFromComponents,
  buyUrl,
  contactUrl,
} = require('./cards');

function isStaff(member) {
  if (!member) return false;
  if (member.permissions.has(PermissionFlagsBits.Administrator)) return true;
  return config.staffRoleId ? member.roles.cache.has(config.staffRoleId) : false;
}

function channelIdsToScan() {
  const ids = new Set(config.buyChannelIds);
  for (const id of [config.channelAccVip, config.channelAccNgon, config.channelAccGiaRe]) {
    if (id) ids.add(id);
  }
  return [...ids];
}

async function fetchRecentMessages(channel, limit = 400) {
  const out = [];
  let before;
  while (out.length < limit) {
    const batch = await channel.messages.fetch({ limit: 100, ...(before ? { before } : {}) });
    if (!batch.size) break;
    const arr = [...batch.values()];
    out.push(...arr);
    before = arr[arr.length - 1].id;
    if (batch.size < 100) break;
  }
  return out.slice(0, limit);
}

/** Tin co nut mang dung ma acc nay (kieu moi hoac cu). */
function hasBuyButton(message, ma) {
  return String(codeFromComponents(message) || '').toLowerCase() === String(ma).toLowerCase();
}

/** Card da dung bo nut moi: link "Mua acc" + link "Lien he", khong con nut cu (buy:/installment:/support:). */
function hasCurrentButtons(message, ma) {
  const comps = (message.components || []).flatMap((row) => row.components || []);
  const urlOf = (c) => String(c.url || (c.data && c.data.url) || '');
  const idOf = (c) => String(c.customId || (c.data && c.data.custom_id) || '');
  const hasBuy = comps.some((c) => urlOf(c) === buyUrl(ma));
  const hasContact = comps.some((c) => urlOf(c) === contactUrl());
  const hasOld = comps.some((c) => idOf(c));
  return hasBuy && hasContact && !hasOld;
}

/** Tin chi la reply gan nut tu themnut cu — bo qua / xoa. */
function isButtonStub(message, clientUserId) {
  if (!message.author || message.author.id !== clientUserId) return false;
  const text = (message.content || '').trim();
  const isStubText =
    !text ||
    /^Nút mua nhanh/i.test(text) ||
    /^Nut mua nhanh/i.test(text);
  const hasBuy = (message.components || []).some((row) =>
    (row.components || []).some((c) => {
      const id = c.customId || (c.data && c.data.custom_id) || '';
      return String(id).startsWith('buy:');
    })
  );
  return hasBuy && isStubText && (!message.embeds || message.embeds.length === 0);
}

async function sendTemp(channel, content, seconds = 20) {
  const m = await channel.send(content).catch(() => null);
  if (m) setTimeout(() => m.delete().catch(() => {}), seconds * 1000);
  return m;
}

/** Tao payload card uu tien tu web; fallback copy tin cu. */
async function buildPayloadForCode(ma, oldMsg) {
  try {
    const detail = await fetchAccountDetail(ma);
    if (detail && detail.status === 'AVAILABLE') {
      // Chi anh tick "Discord" tren web. Web khong co anh nao (khong phai do bo tick) -> lay anh tin cu.
      let anhList = discordImageUrls(detail);
      const webHasNoImages = !Array.isArray(detail.images) || detail.images.length === 0;
      if (!anhList.length && webHasNoImages && oldMsg?.embeds?.length) {
        anhList = oldMsg.embeds.map((e) => e.image?.url || e.thumbnail?.url).filter(Boolean);
      }
      return buildAccCard({
        ma,
        gia: detail.price,
        ghiChu: detail.description || '',
        anhList,
        supportsInstallment: detail.supportsInstallment,
      });
    }
  } catch (_) {
    /* fallback */
  }

  const content =
    (oldMsg.content || '').trim() ||
    oldMsg.embeds?.[0]?.description ||
    `Mã ${ma}`;
  const embeds = (oldMsg.embeds || []).map((e) => EmbedBuilder.from(e));
  return {
    content,
    embeds: embeds.length ? embeds : undefined,
    components: [buildAccButtons(ma, false)],
  };
}

async function deleteButtonStubs(messages, clientUserId, targetMessageId, ma) {
  for (const m of messages) {
    if (!isButtonStub(m, clientUserId)) continue;
    const refsOld = m.reference?.messageId === targetMessageId;
    const sameCode = hasBuyButton(m, ma);
    if (refsOld || sameCode) {
      await m.delete().catch(() => {});
    }
  }
}

/**
 * Gan nut truc tiep tren tin ban acc (edit hoac thay the bang tin cua bot).
 */
async function syncBuyButtons(client) {
  const webCodes = await fetchAvailableWebCodes();
  const sheetAccs = await sheets.listAccs();
  const sheetByMa = new Map(
    sheetAccs.map((a) => [String(a.ma).trim().toLowerCase(), a])
  );

  const stats = {
    scanned: 0,
    withCode: 0,
    updated: 0,
    replaced: 0,
    skippedSoldWeb: 0,
    sheetMissing: 0,
    skippedSame: 0,
    stubsRemoved: 0,
    errors: 0,
  };

  for (const channelId of channelIdsToScan()) {
    let channel;
    try {
      channel = await client.channels.fetch(channelId);
    } catch (_) {
      continue;
    }
    if (!channel?.messages?.fetch) continue;

    let messages;
    try {
      messages = await fetchRecentMessages(channel, 400);
    } catch (err) {
      console.error(`[THEMNUT] Khong doc duoc kenh ${channelId}:`, err.message);
      stats.errors += 1;
      continue;
    }

    // Xoa stub reply cu truoc
    for (const msg of messages) {
      if (isButtonStub(msg, client.user.id)) {
        await msg.delete().catch(() => {});
        stats.stubsRemoved += 1;
      }
    }
    // Refresh list sau khi xoa stub
    try {
      messages = await fetchRecentMessages(channel, 400);
    } catch (_) {
      /* dung list cu */
    }

    // Tranh xu ly trung ma trong cung 1 kenh (giu tin dau tien gap — thuong la moi hon)
    const seenCodes = new Set();

    for (const msg of messages) {
      stats.scanned += 1;
      if (isButtonStub(msg, client.user.id)) continue;

      const ma = extractAccCode(msg);
      if (!ma) continue;
      stats.withCode += 1;

      if (seenCodes.has(ma)) continue;

      if (!webCodes.has(String(ma))) {
        stats.skippedSoldWeb += 1;
        continue;
      }

      const sheetAcc = sheetByMa.get(String(ma).toLowerCase());
      if (!sheetAcc) {
        stats.sheetMissing += 1;
      } else if (sheetAcc.trangThai === sheets.STATUS.SOLD) {
        stats.skippedSoldWeb += 1;
        continue;
      }

      const ownedByBot = msg.author?.id === client.user.id;
      // Card cu (nut Mua/Tra gop trong Discord) -> edit sang bo nut moi
      const hasFullButtons = hasCurrentButtons(msg, ma);

      // Tin bot da co du nut -> bo qua
      if (ownedByBot && hasFullButtons) {
        seenCodes.add(ma);
        stats.skippedSame += 1;
        continue;
      }

      try {
        if (ownedByBot || msg.editable) {
          const payload = await buildPayloadForCode(ma, msg);
          await msg.edit({
            content: payload.content,
            embeds: payload.embeds,
            components: payload.components,
          });
          await deleteButtonStubs(messages, client.user.id, msg.id, ma);
          seenCodes.add(ma);
          stats.updated += 1;
          console.log(`[THEMNUT] Edit tai cho ma ${ma} (msg ${msg.id})`);
          continue;
        }

        // Tin nguoi khac / webhook: dang lai + xoa tin cu de nut nam TRUC TIEP tren tin ban.
        const payload = await buildPayloadForCode(ma, msg);
        const sent = await channel.send({
          content: payload.content,
          embeds: payload.embeds,
          components: payload.components,
        });
        await deleteButtonStubs(messages, client.user.id, msg.id, ma);
        await msg.delete().catch((err) => {
          console.warn(`[THEMNUT] Khong xoa duoc tin cu ma ${ma}: ${err.message}`);
        });
        seenCodes.add(ma);
        stats.replaced += 1;
        console.log(`[THEMNUT] Thay the tin ma ${ma} -> msg moi ${sent.id}`);
      } catch (err) {
        console.error(`[THEMNUT] Loi xu ly ma ${ma}:`, err.message);
        stats.errors += 1;
      }
    }
  }

  return stats;
}

async function handleThemNut(message) {
  if (!isStaff(message.member)) {
    const warn = await message.reply('⛔ Chỉ nhân viên mới dùng được lệnh này.').catch(() => null);
    if (warn) setTimeout(() => warn.delete().catch(() => {}), 8000);
    return;
  }

  message.delete().catch(() => {});
  await sendTemp(
    message.channel,
    '⏳ Đang gắn nút **trực tiếp** lên tin bán acc (edit tin bot / thay thế tin người khác)...',
    15
  );

  try {
    const stats = await syncBuyButtons(message.client);
    await sendTemp(
      message.channel,
      `✅ **themnut** xong\n` +
        `• Đã quét: **${stats.scanned}** tin\n` +
        `• Có mã: **${stats.withCode}**\n` +
        `• Edit tại chỗ (tin bot): **${stats.updated}**\n` +
        `• Thay thế tin cũ → tin bot + nút: **${stats.replaced}**\n` +
        `• Đã xóa reply stub cũ: **${stats.stubsRemoved}**\n` +
        `• Bỏ (không còn web / đã bán): **${stats.skippedSoldWeb}**\n` +
        `• Thiếu Sheet (vẫn gắn nút): **${stats.sheetMissing}**\n` +
        `• Đã có nút: **${stats.skippedSame}**\n` +
        `• Lỗi: **${stats.errors}**\n\n` +
        `_Lưu ý: Discord không cho gắn nút vào tin của người khác — bot đăng lại cùng nội dung rồi xóa tin cũ._`,
      40
    );
  } catch (err) {
    console.error('[THEMNUT] Loi:', err.message);
    await sendTemp(message.channel, `⚠️ Lỗi themnut: ${err.message}`, 15);
  }
}

module.exports = { handleThemNut, syncBuyButtons, extractAccCode };
