// Doc & kiem tra bien moi truong tu file .env
require('dotenv').config();

function required(name) {
  const value = process.env[name];
  if (!value || value.trim() === '') {
    console.error(`[CONFIG] Thieu bien moi truong bat buoc: ${name}`);
    console.error('         -> Hay copy .env.example thanh .env va dien day du.');
    process.exit(1);
  }
  return value.trim();
}

function optional(name, fallback = '') {
  const value = process.env[name];
  return value && value.trim() !== '' ? value.trim() : fallback;
}

/** Doc SEPAY_* truoc; fallback ten cu BANK_* / ORDER_PREFIX neu con trong .env cu. */
function sepayOrLegacy(sepayName, legacyName, fallback = '') {
  const sepay = optional(sepayName);
  if (sepay) return sepay;
  const legacy = optional(legacyName);
  if (legacy) {
    console.warn(`[CONFIG] ${legacyName} da doi thanh ${sepayName} — hay cap nhat .env`);
    return legacy;
  }
  return fallback;
}

function paymentPrefix() {
  const value = sepayOrLegacy('SEPAY_CODE_PREFIX', 'ORDER_PREFIX', 'WR').toUpperCase();
  if (!/^[A-Z]{2,5}$/.test(value)) return 'WR';
  return value;
}

const bankAccount = sepayOrLegacy('SEPAY_BANK_ACCOUNT', 'BANK_ACCOUNT');
const bankCode = sepayOrLegacy('SEPAY_BANK_CODE', 'BANK_ID', 'ACB').toUpperCase();
const bankAccountName = sepayOrLegacy('SEPAY_ACCOUNT_NAME', 'BANK_ACCOUNT_NAME');
const sepayApiToken = optional('SEPAY_API_TOKEN');

if (!bankAccount) {
  console.error('[CONFIG] Thieu SEPAY_BANK_ACCOUNT (hoac BANK_ACCOUNT cu)');
  process.exit(1);
}
if (!sepayApiToken) {
  console.error('[CONFIG] Thieu bien moi truong bat buoc: SEPAY_API_TOKEN');
  console.error('         -> Lay token tai my.sepay.vn (API Token), giong cau hinh wrshop web.');
  process.exit(1);
}

const config = {
  // Discord
  discordToken: required('DISCORD_TOKEN'),
  // Cho phep nhieu kenh dang acc: liet ke cac ID cach nhau bang dau phay
  buyChannelIds: required('BUY_CHANNEL_ID').split(',').map((s) => s.trim()).filter(Boolean),
  staffRoleId: optional('STAFF_ROLE_ID'),
  // Kenh rieng (private) de nhan vien go lenh dangacc/xoaacc kin dao
  commandChannelId: optional('COMMAND_CHANNEL_ID'),

  // Google Sheet
  sheetId: required('GOOGLE_SHEET_ID'),
  credentialsPath: optional('GOOGLE_CREDENTIALS_PATH', './credentials.json'),
  sheetTab: optional('SHEET_TAB', 'Acc'),

  // Ngan hang / SePay (dong bo ten bien voi wrshop)
  bankAccount,
  bankCode,
  bankAccountName,
  sepayApiToken,
  orderPrefix: paymentPrefix(),

  // Cloudinary (upload anh acc khi dang acc moi)
  cloudinaryCloudName: optional('CLOUDINARY_CLOUD_NAME'),
  cloudinaryApiKey: optional('CLOUDINARY_API_KEY'),
  cloudinaryApiSecret: optional('CLOUDINARY_API_SECRET'),
  cloudinaryFolder: optional('CLOUDINARY_FOLDER'),

  // Kenh dang theo loai acc (xac dinh theo gia khi dang acc moi)
  channelAccVip: optional('CHANNEL_ACC_VIP'),
  channelAccNgon: optional('CHANNEL_ACC_NGON'),
  channelAccGiaRe: optional('CHANNEL_ACC_GIA_RE'),

  // Wrshop web — doi chieu / dong bo dang Discord
  wrshopApiUrl: optional('WRSHOP_API_URL', 'https://furywr.com'),
  zaloUrl: optional('ZALO_URL', 'https://zalo.me/0968893228'),
  webSyncIntervalSeconds: parseInt(optional('WEB_SYNC_INTERVAL_SECONDS', '5'), 10),

  // Nut "Ho tro & Tra gop": khach chon Zalo hoac nhan DM Discord cho chu shop
  ownerUserId: optional('OWNER_USER_ID'),
  ownerDiscordUsername: optional('OWNER_DISCORD_USERNAME', 'fino_tocchienstore'),

  // Tham so van hanh
  pollIntervalSeconds: parseInt(optional('POLL_INTERVAL_SECONDS', '5'), 10),
  orderTimeoutMinutes: parseInt(optional('ORDER_TIMEOUT_MINUTES', '5'), 10),

  // Chong spam: bam mua tao don roi de het han khong thanh toan du so lan nay
  // -> khoa tinh nang mua cua nguoi do trong so gio ben duoi.
  buyMaxUnpaid: parseInt(optional('BUY_MAX_UNPAID', '3'), 10),
  buyLockHours: parseInt(optional('BUY_LOCK_HOURS', '24'), 10),

  // Lenh /: xoa ket qua trong kenh lenh rieng sau bao nhieu giay
  commandCleanupSeconds: Math.max(1, parseInt(optional('DISCORD_CLEANUP_SECONDS', '600'), 10) || 600),

  // Lenh
  commandPrefix: 'buyacc',       // khach/nhan vien go chu de mua (du phong)
  postCommandPrefix: 'dangacc',  // nhan vien dang card anh + nut Mua
  deleteCommandPrefix: 'xoaacc', // nhan vien xoa acc khoi kho ("xoaacc <ma>" / "xoaacc all")
  themNutCommandPrefix: 'themnut', // nhan vien: gan nut mua cho card dang co "Mã xxx"
  dangWebCommandPrefix: 'dangweb', // nhan vien: dangweb <ma>|all
  xoaAnhCommandPrefix: 'xoaanh',   // nhan vien: xoaanh <ma> [so anh...] | hien
};

module.exports = config;
