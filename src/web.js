// Doc danh sach / chi tiet acc dang ban tren wrshop web.

// Doc thang env (khong qua ./config) de bot Telegram dung chung ma khong can bien Discord.
require('dotenv').config();

function apiBase() {
  const url = (process.env.WRSHOP_API_URL || '').trim() || 'https://furywr.com';
  return url.replace(/\/$/, '');
}

/**
 * Lay danh sach acc AVAILABLE tren web (phan trang).
 * @returns {Promise<Array<{publicCode:number, price:number, description:string}>>}
 */
async function listAvailableAccounts() {
  const items = [];
  let page = 1;
  let total = Infinity;

  while (items.length < total) {
    const url = `${apiBase()}/api/accounts?page=${page}&pageSize=24`;
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`Wrshop API HTTP ${res.status}`);
    const body = await res.json();
    total = Number(body.total) || 0;
    const batch = Array.isArray(body.items) ? body.items : [];
    if (batch.length === 0) break;
    items.push(...batch);
    page += 1;
    if (page > 200) break;
  }

  return items;
}

async function fetchAvailableWebCodes() {
  const items = await listAvailableAccounts();
  return new Set(items.map((item) => String(item.publicCode)));
}

/** Chi tiet 1 acc (mo ta + anh). */
async function fetchAccountDetail(code) {
  const res = await fetch(`${apiBase()}/api/accounts/${code}`, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(15_000),
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Wrshop detail HTTP ${res.status}`);
  return res.json();
}

/**
 * Anh duoc dang len Discord: anh acc co tick "Discord" trong trang admin web
 * (showOnDiscord !== false — web cu chua co truong nay thi lay tat ca).
 */
function discordImageUrls(detail) {
  return (Array.isArray(detail?.images) ? detail.images : [])
    .filter((img) => img && img.showOnDiscord !== false)
    .map((img) => img.url)
    .filter(Boolean);
}

module.exports = {
  discordImageUrls,
  listAvailableAccounts,
  fetchAvailableWebCodes,
  fetchAccountDetail,
};
