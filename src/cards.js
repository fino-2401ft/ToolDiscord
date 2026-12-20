// Tao nut / card Discord cho acc.

const {
  EmbedBuilder,
  ButtonBuilder,
  ButtonStyle,
  ActionRowBuilder,
} = require('discord.js');
const { buildListingContent } = require('./format');
const { filterImages } = require('./hidden-images');
const config = require('./config');

const MAX_IMAGES = 10;
const GALLERY_URL = 'https://furywr.com/';

/**
 * Link mo trang mua acc tren web. "?mua=1" de web tu bat hop thoai "Mua ngay"
 * (web chua ho tro thi van mo dung trang acc).
 */
function buyUrl(ma) {
  return `${GALLERY_URL}acc/${encodeURIComponent(String(ma))}?mua=1`;
}

/** Link "Lien he": trang ho so Discord cua chu shop (bam "Nhan tin" o do); chua co ID thi dung Zalo. */
function contactUrl() {
  return config.ownerUserId ? `https://discord.com/users/${config.ownerUserId}` : config.zaloUrl;
}

/**
 * Hang nut: Mua acc | Lien he — ca 2 la nut LINK, bam la mo thang, bot khong gui tin nao.
 * (Discord bat nut link mau xam + icon ↗, khong doi duoc.)
 * @param {string|number} ma
 * @param {boolean} [sold]
 */
function buildAccButtons(ma, sold = false) {
  const code = String(ma);
  const buy = new ButtonBuilder()
    .setLabel(sold ? 'Đã bán' : `🛒 Mua acc ${code}`)
    .setStyle(ButtonStyle.Link)
    .setURL(buyUrl(code))
    .setDisabled(sold);

  const contact = new ButtonBuilder()
    .setLabel('💬 Liên hệ')
    .setStyle(ButtonStyle.Link)
    .setURL(contactUrl());

  return new ActionRowBuilder().addComponents(buy, contact);
}

/** Ma acc tu nut cua card: link ".../acc/<ma>" (ban moi) hoac support:/buy:/installment:<ma> (ban cu). */
function codeFromComponents(message) {
  for (const row of message.components || []) {
    for (const comp of row.components || []) {
      const url = String(comp.url || (comp.data && comp.data.url) || '');
      const fromUrl = url.match(/\/acc\/(\d+)/);
      if (fromUrl) return fromUrl[1];
      const id = String(comp.customId || (comp.data && comp.data.custom_id) || '');
      const m = id.match(/^(?:support|buy|installment):(.+)$/i);
      if (m && m[1].trim()) return m[1].trim();
    }
  }
  return null;
}

/**
 * Tach ma acc tu noi dung Discord: uu tien "Mã 293" / "Mã 293 - ...".
 * @param {import('discord.js').Message} message
 * @returns {string|null}
 */
function extractAccCode(message) {
  const texts = [];
  if (message.content) texts.push(message.content);
  for (const embed of message.embeds || []) {
    if (embed.title) texts.push(embed.title);
    if (embed.description) texts.push(embed.description);
    if (embed.footer?.text) texts.push(embed.footer.text);
    for (const field of embed.fields || []) {
      if (field.name) texts.push(field.name);
      if (field.value) texts.push(field.value);
    }
  }
  const blob = texts.join('\n');

  const fromMaDash = blob.match(/(?:^|\n)\s*Mã\s+(\d+)\s*-/i);
  if (fromMaDash) return fromMaDash[1];

  const fromMaLine = blob.match(/(?:^|\n)\s*Mã\s*[:.\-]?\s*(\d+)/i);
  if (fromMaLine) return fromMaLine[1];

  const fromMa = blob.match(/\bMã\s*[:.\-]?\s*(\d+)/i);
  if (fromMa) return fromMa[1];

  const fromTitle = blob.match(/(?:Acc|🎮)\s*#?\s*(\d+)\b/i);
  if (fromTitle) return fromTitle[1];

  return codeFromComponents(message);
}

/**
 * Payload gui Discord: content dung format web + anh + nut.
 * @param {object} acc { ma, gia, ghiChu/description, anhList, supportsInstallment? }
 * @param {boolean} [sold]
 */
function buildAccCard(acc, sold = false) {
  const ma = String(acc.ma);
  const gia = Number(acc.gia) || 0;
  const moTa = acc.ghiChu || acc.description || '';
  const all = acc.anhList && acc.anhList.length ? acc.anhList : acc.anh ? [acc.anh] : [];
  // Bo anh da an bang lenh xoaanh (chi tren Discord)
  const images = filterImages(ma, all).slice(0, MAX_IMAGES);

  const content = buildListingContent(ma, moTa, gia, acc.supportsInstallment);

  // Chi dinh kem anh, khong dua text vao embed.
  const embeds = buildImageEmbeds(ma, images);

  return {
    content,
    embeds,
    components: [buildAccButtons(ma, sold)],
  };
}

/** Embed anh cua card (cung URL -> Discord gop thanh khung anh). */
function buildImageEmbeds(ma, images) {
  return images.map((url) => new EmbedBuilder().setURL(`${GALLERY_URL}acc/${ma}`).setImage(url));
}

module.exports = {
  MAX_IMAGES,
  buildImageEmbeds,
  GALLERY_URL,
  buyUrl,
  contactUrl,
  buildAccButtons,
  buildAccCard,
  codeFromComponents,
  extractAccCode,
};
