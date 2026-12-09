// Lien he Zalo — dong bo voi wrshop web (web/src/zalo.ts).

const config = require('./config');

const ZALO_URL = config.zaloUrl || 'https://zalo.me/0968893228';

const INSTALLMENT_RULES =
  'Cọc trước tối thiểu **50%** giá trị acc và tất toán sau **1 tháng**. ' +
  'Trường hợp bỏ góp sẽ **mất cọc**. ' +
  'Đối với những acc giá trị lớn có thể thương lượng thêm.';

const INSTALLMENT_RULES_PLAIN =
  'Cọc trước tối thiểu 50% giá trị acc và tất toán sau 1 tháng. ' +
  'Trường hợp bỏ góp sẽ mất cọc. ' +
  'Đối với những acc giá trị lớn có thể thương lượng thêm.';

module.exports = { ZALO_URL, INSTALLMENT_RULES, INSTALLMENT_RULES_PLAIN };
