// Khoa ngan theo key (thuong "maAcc:userId") chong double-click tao don trung.
// KHONG dung de chan nguoi khac mua cung acc — ai CK truoc se thang.
//
// Node.js chay don luong nen tryLock() la THAO TAC DONG BO: kiem tra-va-them
// vao Set ma KHONG co await o giua.

const processing = new Set();

/**
 * @returns {boolean} true neu gianh duoc khoa, false neu key dang bi khoa.
 */
function tryLock(code) {
  const key = String(code).trim().toLowerCase();
  if (processing.has(key)) return false;
  processing.add(key);
  return true;
}

function unlock(code) {
  const key = String(code).trim().toLowerCase();
  processing.delete(key);
}

function isLocked(code) {
  return processing.has(String(code).trim().toLowerCase());
}

module.exports = { tryLock, unlock, isLocked };
