// Doi soat thanh toan qua SePay (cung API / cach khop ma voi wrshop web).
// Poller goi findPayment(code, amount) — khong can webhook (bot Discord khong co URL public).

const config = require('./config');

/**
 * Tim giao dich SePay khop ma CK + so tien (amount_in >= amount).
 * @returns {Promise<{id:string, amount:number}|null>}
 */
async function findPayment(code, amount) {
  const token = config.sepayApiToken;
  if (!token) throw new Error('Chua cau hinh SEPAY_API_TOKEN');

  const exact = {
    transfer_type: 'in',
    amount_in_min: String(amount),
    amount_in_max: String(amount),
    per_page: '50',
  };

  const byCode = await sepayTransactions(token, { ...exact, q: code });
  const matched = pickTransaction(byCode, code, amount);
  if (matched) return matched;

  const byContent = await sepayTransactions(token, { ...exact, transaction_content: code });
  const fromContent = pickTransaction(byContent, code, amount);
  if (fromContent) return fromContent;

  const recent = await sepayTransactions(token, { ...exact, per_page: '100' });
  return pickTransaction(recent, code, amount);
}

async function sepayTransactions(token, query) {
  const url = `https://userapi.sepay.vn/v2/transactions?${new URLSearchParams(query)}`;
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) {
    throw new Error(`SePay HTTP ${response.status}`);
  }
  const body = await response.json();
  return Array.isArray(body?.data) ? body.data : [];
}

function pickTransaction(rows, code, amount) {
  const needle = String(code).toUpperCase();
  const hit = rows.find((tx) => {
    const hay = `${tx.code ?? ''} ${tx.transaction_content ?? ''}`
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '');
    return (
      (tx.transfer_type ?? 'in') === 'in' &&
      Number(tx.amount_in) >= amount &&
      hay.includes(needle) &&
      tx.id
    );
  });
  if (!hit?.id) return null;
  return { id: String(hit.id), amount: Number(hit.amount_in) };
}

module.exports = { findPayment, pickTransaction };
