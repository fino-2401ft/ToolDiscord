function formatVnd(n) {
  return Number(n || 0).toLocaleString('vi-VN') + 'đ';
}

/**
 * Noi dung tin Discord:
 * Mã <mã> - <mô tả web>
 * Giá: <giá>đ
 * (+ dong ho tro gop neu acc tick "Hỗ trợ góp?" tren web)
 *
 * @param {boolean} [supportsInstallment] tu web; khong co (acc dang qua Sheet / API cu) -> gia > 1.000.000
 */
function buildListingContent(ma, description, price, supportsInstallment) {
  const desc = String(description || '')
    .replace(/\s+/g, ' ')
    .trim() || 'Acc tốc chiến';
  const lines = [`Mã ${ma} - ${desc}`, `Giá: ${formatVnd(price)}`];
  const installment =
    typeof supportsInstallment === 'boolean' ? supportsInstallment : Number(price) > 1_000_000;
  if (installment) {
    lines.push('Hỗ trợ góp trước 50% và tất toán sau 1 tháng.');
  }
  return lines.join('\n');
}

module.exports = { formatVnd, buildListingContent };
