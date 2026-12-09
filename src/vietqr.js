// Tao URL anh QR — cung endpoint vietqr.app nhu wrshop web.
// Khach quet QR -> app ngan hang dien san: so TK, so tien, noi dung CK (ma don).

const config = require('./config');

/**
 * @param {number} amount  So tien (VND)
 * @param {string} ref     Noi dung chuyen khoan duy nhat (vd WR4F8K2M9A)
 * @returns {string} URL anh QR
 */
function buildQrUrl(amount, ref) {
  const params = new URLSearchParams({
    acc: config.bankAccount,
    bank: config.bankCode,
    amount: String(amount),
    des: ref,
  });
  return `https://vietqr.app/img?${params.toString()}`;
}

module.exports = { buildQrUrl };
