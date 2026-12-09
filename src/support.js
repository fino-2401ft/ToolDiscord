// Nut "Ho tro & Tra gop" tren card acc: khach chon 1 trong 2 cach lien he chu shop — Zalo hoac DM Discord.
// Thanh toan do web xu ly (nut "Mua acc" la link sang web), bot khong tao don / QR.

const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const config = require('./config');
const { ZALO_URL, INSTALLMENT_RULES } = require('./zalo');
const { buyUrl } = require('./cards');

function codeOf(interaction) {
  const m = String(interaction.customId || '').match(/^(?:support|buy|installment):(.+)$/i);
  return m ? m[1].trim() : '';
}

function contactButtons() {
  const buttons = [new ButtonBuilder().setLabel('💬 Nhắn Zalo').setStyle(ButtonStyle.Link).setURL(ZALO_URL)];
  // Mo trang ho so Discord cua chu shop (bam "Nhan tin" o do) — can OWNER_USER_ID
  if (config.ownerUserId) {
    buttons.push(
      new ButtonBuilder()
        .setLabel(`✉️ Nhắn Discord: ${config.ownerDiscordUsername}`.slice(0, 80))
        .setStyle(ButtonStyle.Link)
        .setURL(`https://discord.com/users/${config.ownerUserId}`)
    );
  }
  return buttons;
}

function contactText(code) {
  const username = config.ownerDiscordUsername;
  const lines = [
    `💬 **Hỗ trợ & Trả góp${code ? ` — acc ${code}` : ''}**`,
    `Chọn 1 trong 2 cách liên hệ shop:`,
    `1️⃣ **Zalo:** ${ZALO_URL}`,
    `2️⃣ **Nhắn tin Discord:** ${config.ownerUserId ? `<@${config.ownerUserId}> ` : ''}\`${username}\``,
    '',
    `📌 **Trả góp:** ${INSTALLMENT_RULES}`,
  ];
  if (code) lines.push(`_Nhớ gửi kèm **mã acc ${code}** để được hỗ trợ nhanh hơn._`);
  return lines.join('\n');
}

async function handleSupportButton(interaction) {
  const code = codeOf(interaction);
  await interaction.reply({
    content: contactText(code),
    components: [new ActionRowBuilder().addComponents(...contactButtons())],
    ephemeral: true,
    allowedMentions: { parse: [] }, // hien ten chu shop, khong ping
  });
}

/**
 * Nut DO "Mua acc" (buy:<ma>) -> hien link mua tren web (chi khach thay).
 * Nut "Tra gop" cua card cu (installment:<ma>) -> nhu nut Ho tro & Tra gop.
 */
async function handleBuyButton(interaction) {
  const code = codeOf(interaction);
  if (/^installment:/i.test(interaction.customId)) {
    await handleSupportButton(interaction);
    return;
  }
  const buy = new ButtonBuilder()
    .setLabel(`🛒 Mua acc ${code} trên web`)
    .setStyle(ButtonStyle.Link)
    .setURL(buyUrl(code));
  await interaction.reply({
    content: `🛒 Acc **${code}** được thanh toán trên web (QR tự động, nhận acc ngay). Bấm nút dưới để mua 👇`,
    components: [new ActionRowBuilder().addComponents(buy)],
    ephemeral: true,
  });
}

module.exports = { handleSupportButton, handleBuyButton };
