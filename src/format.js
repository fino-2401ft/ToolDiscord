function formatVnd(n) {
  return Number(n || 0).toLocaleString('vi-VN') + 'đ';
}

/**
 * Noi dung tin Discord:
 * Mã <mã> - <mô tả web>
 * Giá: <giá>đ
 * (+ dong ho tro gop neu gia > 1.000.000)
 */
function buildListingContent(ma, description, price) {
  const desc = String(description || '')
    .replace(/\s+/g, ' ')
    .trim() || 'Acc tốc chiến';
  const lines = [`Mã ${ma} - ${desc}`, `Giá: ${formatVnd(price)}`];
  if (Number(price) > 1_000_000) {
    lines.push('Hỗ trợ góp trước 50% và tất toán sau 1 tháng.');
  }
  return lines.join('\n');
}

module.exports = { formatVnd, buildListingContent };
