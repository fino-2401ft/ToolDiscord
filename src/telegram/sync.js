// Dong bo acc tren web -> 3 topic ban trong nhom Telegram (theo gia).
// Telegram khong cho bot doc lich su nhom, nen data/telegram-posted.json la nguon su that:
//   posted[ma] = { threadId, ids: [id album..., id tin chu], textId, sig, price, at }

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const config = require('./config');
const { sleep } = require('./api');
const { listAvailableAccounts, fetchAccountDetail, discordImageUrls } = require('../web');
const { MAX_IMAGES, escapeHtml, listingText, listingKeyboard, contactMessage } = require('./card');

const DATA_DIR = path.resolve(process.cwd(), 'data');
const FILE = path.join(DATA_DIR, 'telegram-posted.json');

const POST_DELAY_MS = 10 * 1000; // dang 10s sau lan admin bam "Luu acc" gan nhat (giong Discord)
const GAP_BETWEEN_POSTS_MS = 3000; // nhom Telegram ~20 tin/phut

let state = { seeded: false, posted: {}, contactMessageId: null };
let api = null;

function load() {
  try {
    if (fs.existsSync(FILE)) {
      const parsed = JSON.parse(fs.readFileSync(FILE, 'utf8'));
      state = {
        seeded: Boolean(parsed.seeded),
        posted: parsed.posted && typeof parsed.posted === 'object' ? parsed.posted : {},
        contactMessageId: parsed.contactMessageId || null,
      };
    }
  } catch (err) {
    console.error('[TG-SYNC] Doc telegram-posted.json loi:', err.message);
  }
}

function save() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(tmp, FILE);
}

// ---- Khoa: tick va lenh admin khong chay chong nhau ----
let chain = Promise.resolve();
let busy = false;
function exclusive(fn) {
  const p = chain.then(async () => {
    busy = true;
    try {
      return await fn();
    } finally {
      busy = false;
    }
  });
  chain = p.catch(() => {});
  return p;
}

function topicFor(price) {
  const p = Number(price) || 0;
  if (p >= 5_000_000) return config.topics.premium;
  if (p >= 1_000_000) return config.topics.vip;
  return config.topics.giaRe;
}

function isConfigured() {
  const t = config.topics;
  return Boolean(config.groupId && t.premium && t.vip && t.giaRe);
}

// ---- Gui anh ----

async function downloadImage(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`Tai anh HTTP ${res.status}`);
  const type = res.headers.get('content-type') || 'image/jpeg';
  return new Blob([await res.arrayBuffer()], { type });
}

/** Gui 1 anh hoac album (2-10 anh). Tra ve mang message_id. */
async function sendImages(threadId, urls) {
  const base = { chat_id: config.groupId, message_thread_id: threadId, disable_notification: true };
  const viaUrl = async () => {
    if (urls.length === 1) {
      const m = await api.call('sendPhoto', { ...base, photo: urls[0] });
      return [m.message_id];
    }
    const msgs = await api.call('sendMediaGroup', {
      ...base,
      media: urls.map((u) => ({ type: 'photo', media: u })),
    });
    return msgs.map((m) => m.message_id);
  };
  // Telegram tu tai anh qua URL (<= 5MB). Loi (anh nang / dinh dang la) -> tu tai ve roi upload (<= 10MB).
  const viaUpload = async () => {
    const form = new FormData();
    for (const [k, v] of Object.entries(base)) form.append(k, String(v));
    const blobs = [];
    for (const u of urls) blobs.push(await downloadImage(u));
    if (urls.length === 1) {
      form.append('photo', blobs[0], 'acc-0.jpg');
      const m = await api.call('sendPhoto', form);
      return [m.message_id];
    }
    form.append(
      'media',
      JSON.stringify(blobs.map((_, i) => ({ type: 'photo', media: `attach://f${i}` })))
    );
    blobs.forEach((b, i) => form.append(`f${i}`, b, `acc-${i}.jpg`));
    const msgs = await api.call('sendMediaGroup', form, { timeoutMs: 180_000 });
    return msgs.map((m) => m.message_id);
  };

  try {
    return await viaUrl();
  } catch (err) {
    if (err.code !== 400) throw err;
    console.warn(`[TG-SYNC] Gui anh qua URL loi (${err.description}) -> tai ve roi upload`);
    return viaUpload();
  }
}

// ---- Xoa / danh dau da ban ----

/** Xoa tin cua 1 ma. Khong xoa duoc -> sua tin chu thanh "DA BAN" va bo nut. */
async function removePost(code, reason = '') {
  const entry = state.posted[code];
  if (!entry || !entry.ids || !entry.ids.length) {
    delete state.posted[code];
    save();
    return true;
  }
  try {
    await api.call('deleteMessages', { chat_id: config.groupId, message_ids: entry.ids });
  } catch (err) {
    console.warn(`[TG-SYNC] Khong xoa duoc tin acc ${code}: ${err.message} -> sua thanh DA BAN`);
    try {
      await api.call('editMessageText', {
        chat_id: config.groupId,
        message_id: entry.textId,
        text: `❌ <b>ĐÃ BÁN</b> — Mã ${escapeHtml(code)}`,
        parse_mode: 'HTML',
        reply_markup: { inline_keyboard: [] },
      });
    } catch (err2) {
      const gone = /not found|can't be edited|not modified/i.test(err2.description || '');
      if (!gone) {
        console.warn(`[TG-SYNC] Sua tin acc ${code} loi: ${err2.message} — thu lai vong sau`);
        return false;
      }
    }
  }
  delete state.posted[code];
  save();
  console.log(`[TG-SYNC] Go tin acc ${code}${reason ? ` (${reason})` : ''}`);
  return true;
}

// ---- Dang ----

/**
 * Dang (hoac dang lai) 1 acc.
 * force=false: tin da co ma noi dung/anh/topic khong doi -> giu nguyen.
 */
async function postAccount(code, { force = false } = {}) {
  const ma = String(code).trim();
  const detail = await fetchAccountDetail(ma);
  if (!detail || detail.status !== 'AVAILABLE') return { ok: false, reason: 'not_available' };

  const threadId = topicFor(detail.price);
  if (!threadId) return { ok: false, reason: 'no_topic' };

  const images = discordImageUrls(detail).slice(0, MAX_IMAGES); // anh tick "Discord" tren web
  const text = listingText(detail);
  const sig = crypto
    .createHash('sha1')
    .update(JSON.stringify([text, images, threadId]))
    .digest('hex');

  const old = state.posted[ma];
  if (old && old.ids && old.ids.length) {
    if (!force && old.sig === sig) {
      old.at = Date.now();
      save();
      return { ok: false, reason: 'unchanged' };
    }
    const removed = await removePost(ma, 'dang lai');
    if (!removed) return { ok: false, reason: 'remove_failed' };
  }

  let imageIds = [];
  if (images.length) imageIds = await sendImages(threadId, images);

  let msg;
  try {
    msg = await api.call('sendMessage', {
      chat_id: config.groupId,
      message_thread_id: threadId,
      text,
      parse_mode: 'HTML',
      reply_markup: listingKeyboard(ma),
      link_preview_options: { is_disabled: true },
    });
  } catch (err) {
    // Khong de album mo coi khong co nut
    if (imageIds.length) {
      await api.call('deleteMessages', { chat_id: config.groupId, message_ids: imageIds }).catch(() => {});
    }
    throw err;
  }

  state.posted[ma] = {
    threadId,
    ids: [...imageIds, msg.message_id],
    textId: msg.message_id,
    sig,
    price: detail.price,
    at: Date.now(),
  };
  save();
  console.log(`[TG-SYNC] Da dang acc ${ma} -> topic ${threadId} (${imageIds.length} anh)`);
  return { ok: true };
}

/** Ma da dang nhung khong con trong danh sach AVAILABLE -> hoi lai chi tiet roi go tin. */
async function removeGone(live) {
  for (const code of Object.keys(state.posted)) {
    const entry = state.posted[code];
    if (live.has(code)) continue;
    if (!entry || !entry.ids || !entry.ids.length) {
      delete state.posted[code]; // ma seed khong con ban
      continue;
    }
    let detail;
    try {
      detail = await fetchAccountDetail(code);
    } catch (err) {
      console.warn(`[TG-SYNC] Khong kiem tra duoc acc ${code}: ${err.message} — de vong sau`);
      continue;
    }
    if (detail && detail.status === 'AVAILABLE') continue;
    await removePost(code, detail ? detail.status : 'an/xoa tren web');
    await sleep(500);
  }
  save();
}

function readyTime(item) {
  return new Date(item.discordReadyAt || item.createdAt || 0).getTime();
}

/** Giong Discord: dang khi admin da luu >= 10s; ma da dang chi xet lai khi admin luu lai sau do. */
function shouldPost(item, entry) {
  if (!Object.prototype.hasOwnProperty.call(item, 'discordReadyAt')) return !entry;
  if (!item.discordReadyAt) return false; // acc "thu lai" tu don gop: cho admin bam luu
  const ready = new Date(item.discordReadyAt).getTime();
  if (ready > Date.now() - POST_DELAY_MS) return false;
  if (!entry) return true;
  return ready > (entry.at || 0);
}

async function tickInner() {
  load();
  const items = await listAvailableAccounts();
  const live = new Set(items.map((i) => String(i.publicCode)));

  if (!state.seeded) {
    // Lan dau: chi ghi nhan acc dang co, khong dang hang loat. Dang het bang /uploadall.
    for (const code of live) {
      if (!state.posted[code]) state.posted[code] = { seeded: true, at: Date.now() };
    }
    state.seeded = true;
    save();
    console.log(`[TG-SYNC] Seed ${live.size} ma (chua dang). Go /uploadall de dang toan bo.`);
    return;
  }

  await removeGone(live);

  const fresh = items
    .filter((item) => shouldPost(item, state.posted[String(item.publicCode)]))
    .sort((a, b) => readyTime(a) - readyTime(b));
  for (const item of fresh) {
    const ma = String(item.publicCode);
    try {
      const res = await postAccount(ma);
      if (res.ok) await sleep(GAP_BETWEEN_POSTS_MS);
      else if (res.reason !== 'unchanged') console.warn(`[TG-SYNC] Bo qua acc ${ma}: ${res.reason}`);
    } catch (err) {
      console.error(`[TG-SYNC] Loi dang acc ${ma}:`, err.message);
    }
  }
}

function tick() {
  if (busy) return;
  exclusive(tickInner).catch((err) => console.error('[TG-SYNC] Tick loi:', err.message));
}

function startSync(apiClient) {
  api = apiClient;
  load();
  if (!isConfigured()) {
    console.warn(
      '[TG-SYNC] Chua du TG_GROUP_ID / TG_TOPIC_PREMIUM / TG_TOPIC_VIP / TG_TOPIC_GIA_RE -> chua dong bo. ' +
        'Go /id trong tung topic de lay ID.'
    );
    return false;
  }
  setInterval(tick, config.syncIntervalSeconds * 1000);
  setTimeout(tick, 5000);
  console.log(`[TG-SYNC] Theo doi acc tren web moi ${config.syncIntervalSeconds}s`);
  return true;
}

// ---- Thao tac cho lenh admin (deu chay trong khoa) ----

/** Dang moi acc dang ban chua co tin. */
function postAll() {
  return exclusive(async () => {
    load();
    state.seeded = true;
    const items = await listAvailableAccounts();
    items.sort((a, b) => readyTime(a) - readyTime(b));
    let ok = 0;
    let skip = 0;
    let fail = 0;
    for (const item of items) {
      const ma = String(item.publicCode);
      const entry = state.posted[ma];
      if (entry && entry.ids && entry.ids.length) {
        skip += 1;
        continue;
      }
      try {
        const res = await postAccount(ma, { force: true });
        if (res.ok) {
          ok += 1;
          await sleep(GAP_BETWEEN_POSTS_MS);
        } else fail += 1;
      } catch (err) {
        fail += 1;
        console.error(`[TG-SYNC] /uploadall loi acc ${ma}:`, err.message);
      }
    }
    save();
    return { ok, skip, fail, total: items.length };
  });
}

/** Go het tin ban cua bot (theo file theo doi). */
function removeAll() {
  return exclusive(async () => {
    load();
    let removed = 0;
    for (const code of Object.keys(state.posted)) {
      const had = state.posted[code] && state.posted[code].ids && state.posted[code].ids.length;
      if (await removePost(code, 'reset')) {
        if (had) removed += 1;
      }
      if (had) await sleep(400);
    }
    state.seeded = true;
    save();
    return removed;
  });
}

function postOne(code) {
  return exclusive(() => {
    load();
    return postAccount(code, { force: true });
  });
}

function removeOne(code) {
  return exclusive(async () => {
    load();
    const ma = String(code).trim();
    if (!state.posted[ma] || !state.posted[ma].ids) return false;
    const ok = await removePost(ma, 'admin go');
    // Khong de vong sau tu dang lai: giu moc thoi gian, chi dang lai khi admin luu acc tren web
    if (ok) {
      state.posted[ma] = { removed: true, at: Date.now() };
      save();
    }
    return ok;
  });
}

/** Dang (lai) tin lien he va ghim trong topic "Lien he admin". */
function pinContact() {
  return exclusive(async () => {
    load();
    if (!config.topics.contact) throw new Error('Chua cau hinh TG_TOPIC_CONTACT');
    if (state.contactMessageId) {
      await api
        .call('deleteMessage', { chat_id: config.groupId, message_id: state.contactMessageId })
        .catch(() => {});
    }
    const c = contactMessage();
    const msg = await api.call('sendMessage', {
      chat_id: config.groupId,
      message_thread_id: config.topics.contact,
      text: c.text,
      parse_mode: 'HTML',
      reply_markup: c.reply_markup,
      link_preview_options: { is_disabled: true },
    });
    await api.call('pinChatMessage', {
      chat_id: config.groupId,
      message_id: msg.message_id,
      disable_notification: true,
    });
    state.contactMessageId = msg.message_id;
    save();
    return msg.message_id;
  });
}

function status() {
  load();
  const entries = Object.values(state.posted);
  const posted = entries.filter((e) => e && e.ids && e.ids.length);
  const byTopic = { premium: 0, vip: 0, giaRe: 0 };
  for (const e of posted) {
    if (e.threadId === config.topics.premium) byTopic.premium += 1;
    else if (e.threadId === config.topics.vip) byTopic.vip += 1;
    else if (e.threadId === config.topics.giaRe) byTopic.giaRe += 1;
  }
  return {
    configured: isConfigured(),
    seeded: state.seeded,
    posted: posted.length,
    byTopic,
    contactPinned: Boolean(state.contactMessageId),
    busy,
  };
}

module.exports = {
  startSync,
  isConfigured,
  postAll,
  removeAll,
  postOne,
  removeOne,
  pinContact,
  status,
  topicFor,
  shouldPost,
};
