// Noi dung tin Telegram cho 1 acc: album anh + tin chu co nut (album khong gan duoc nut).

const { buildListingContent } = require('../format');
const config = require('./config');

const MAX_IMAGES = 10; // gioi han 1 album Telegram
const MAX_TEXT = 3800; // gioi han tin 4096 ky tu

function escapeHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function buyUrl(ma) {
  return `${config.webUrl}acc/${encodeURIComponent(String(ma))}?mua=1`;
}

/** Tin chu: giong noi dung Discord, ma va gia in dam. */
function listingText(detail) {
  let content = buildListingContent(
    detail.publicCode,
    detail.description || '',
    detail.price,
    detail.supportsInstallment
  );
  if (content.length > MAX_TEXT) content = content.slice(0, MAX_TEXT) + '…';
  return escapeHtml(content)
    .replace(/^Mã (\d+)/, '<b>Mã $1</b>')
    .replace(/\nGiá: ([^\n]+)/, '\nGiá: <b>$1</b>');
}

function listingKeyboard(ma) {
  return {
    inline_keyboard: [
      [
        { text: `🛒 Mua acc ${ma}`, url: buyUrl(ma) },
        { text: '💬 Liên hệ', url: config.contactUrl },
      ],
    ],
  };
}

/** Tin ghim o topic "Lien he admin". */
function contactMessage() {
  return {
    text:
      '<b>📞 Liên hệ Wild Rift Store</b>\n\n' +
      'Cần tư vấn acc, hỏi về góp hoặc hỗ trợ sau mua? Bấm một nút bên dưới để nhắn riêng cho admin.\n\n' +
      '🛒 Mua acc: bấm nút <b>Mua acc</b> dưới mỗi tin, hoặc xem toàn bộ acc trên web.',
    reply_markup: {
      inline_keyboard: [
        [
          { text: '✉️ Nhắn Telegram admin', url: config.contactUrl },
          { text: '💬 Zalo', url: config.zaloUrl },
        ],
        [{ text: '🌐 Xem acc trên web', url: config.webUrl }],
      ],
    },
  };
}

module.exports = { MAX_IMAGES, escapeHtml, buyUrl, listingText, listingKeyboard, contactMessage };
