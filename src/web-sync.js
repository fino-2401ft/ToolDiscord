// Dong bo acc moi tu wrshop web -> dang tin Discord.
// Chong duplicate: khoa khi reset, kiem tra tin da co tren kenh truoc khi dang.

const fs = require('fs');
const path = require('path');
const { PermissionFlagsBits } = require('discord.js');
const config = require('./config');
const { listAvailableAccounts, fetchAccountDetail, discordImageUrls } = require('./web');
const { buildAccCard, extractAccCode, codeFromComponents } = require('./cards');

const DATA_DIR = path.resolve(process.cwd(), 'data');
const FILE = path.join(DATA_DIR, 'web-posted.json');

let state = { seeded: false, posted: {} };
let timer = null;
let running = false;
let paused = false; // dang reset/dedupe — tick khong dang

function load() {
  try {
    if (fs.existsSync(FILE)) {
      const parsed = JSON.parse(fs.readFileSync(FILE, 'utf8'));
      state.seeded = Boolean(parsed.seeded);
      state.posted = parsed.posted && typeof parsed.posted === 'object' ? parsed.posted : {};
    }
  } catch (err) {
    console.error('[WEB-SYNC] Doc web-posted.json loi:', err.message);
    state = { seeded: false, posted: {} };
  }
}

function save() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify(state, null, 2), 'utf8');
}

function channelIdsToScan() {
  const ids = new Set();
  for (const id of config.buyChannelIds) if (id) ids.add(id);
  for (const id of [config.channelAccVip, config.channelAccNgon, config.channelAccGiaRe]) {
    if (id) ids.add(id);
  }
  return [...ids];
}

function pickChannelId(price) {
  if (price >= 5_000_000 && config.channelAccVip) return config.channelAccVip;
  if (price >= 1_000_000 && config.channelAccNgon) return config.channelAccNgon;
  if (config.channelAccGiaRe) return config.channelAccGiaRe;
  return config.buyChannelIds[0] || null;
}

async function resolveChannel(client, price) {
  const id = pickChannelId(price);
  if (!id) return null;
  try {
    return await client.channels.fetch(id);
  } catch (_) {
    return null;
  }
}

function messageCode(msg) {
  return codeFromComponents(msg) || extractAccCode(msg);
}

function isListingMessage(msg, clientUserId) {
  if (!msg.author || msg.author.id !== clientUserId) return false;
  return Boolean(messageCode(msg));
}

async function fetchRecentMessages(channel, limit = 500) {
  const out = [];
  let before;
  while (out.length < limit) {
    const batch = await channel.messages.fetch({ limit: 100, ...(before ? { before } : {}) });
    if (!batch.size) break;
    const arr = [...batch.values()];
    out.push(...arr);
    before = arr[arr.length - 1].id;
    if (batch.size < 100) break;
  }
  return out.slice(0, limit);
}

/** Tim tat ca tin bot dang ma `code` tren cac kenh. */
async function findListingsForCode(client, code) {
  const want = String(code).trim();
  const found = [];
  for (const channelId of channelIdsToScan()) {
    let channel;
    try {
      channel = await client.channels.fetch(channelId);
    } catch (_) {
      continue;
    }
    if (!channel?.messages?.fetch) continue;
    let messages;
    try {
      messages = await fetchRecentMessages(channel, 400);
    } catch (_) {
      continue;
    }
    for (const msg of messages) {
      if (!isListingMessage(msg, client.user.id)) continue;
      if (String(messageCode(msg)) === want) found.push(msg);
    }
  }
  return found;
}

async function deleteAllBotListings(client) {
  let deleted = 0;
  for (const channelId of channelIdsToScan()) {
    let channel;
    try {
      channel = await client.channels.fetch(channelId);
    } catch (_) {
      continue;
    }
    if (!channel?.messages?.fetch) continue;
    let messages;
    try {
      messages = await fetchRecentMessages(channel, 500);
    } catch (err) {
      console.error(`[WEB-SYNC] Khong doc kenh ${channelId}:`, err.message);
      continue;
    }
    for (const msg of messages) {
      if (!isListingMessage(msg, client.user.id)) continue;
      try {
        await msg.delete();
        deleted += 1;
        await new Promise((r) => setTimeout(r, 250));
      } catch (err) {
        console.warn(`[WEB-SYNC] Khong xoa msg ${msg.id}:`, err.message);
      }
    }
  }
  return deleted;
}

/** Xoa tin trung: moi ma giu 1 tin (cu nhat), xoa phan con lai. */
async function dedupeListings(client) {
  const byCode = new Map();
  for (const channelId of channelIdsToScan()) {
    let channel;
    try {
      channel = await client.channels.fetch(channelId);
    } catch (_) {
      continue;
    }
    if (!channel?.messages?.fetch) continue;
    let messages;
    try {
      messages = await fetchRecentMessages(channel, 500);
    } catch (_) {
      continue;
    }
    for (const msg of messages) {
      if (!isListingMessage(msg, client.user.id)) continue;
      const code = String(messageCode(msg) || '');
      if (!code) continue;
      if (!byCode.has(code)) byCode.set(code, []);
      byCode.get(code).push(msg);
    }
  }

  let removed = 0;
  let kept = 0;
  for (const [, msgs] of byCode) {
    msgs.sort((a, b) => a.createdTimestamp - b.createdTimestamp);
    kept += 1;
    for (const dup of msgs.slice(1)) {
      try {
        await dup.delete();
        removed += 1;
        await new Promise((r) => setTimeout(r, 250));
      } catch (_) {
        /* bo qua */
      }
    }
    // Cap nhat tracker theo tin giu lai
    const keep = msgs[0];
    const code = String(messageCode(keep));
    state.posted[code] = {
      ...(state.posted[code] || {}),
      messageId: keep.id,
      channelId: keep.channelId,
      at: Date.now(),
    };
  }
  state.seeded = true;
  save();
  return { kept, removed, codes: byCode.size };
}

/** known: tin da co cua ma nay neu noi goi vua quet kenh (khoi quet lai 3 kenh cho tung acc). */
async function postWebAccount(client, code, { force = false, known = null } = {}) {
  const ma = String(code);

  // Chong duplicate tren kenh
  const existing = known || (await findListingsForCode(client, ma));
  if (existing.length > 0 && !force) {
    const keep = existing.sort((a, b) => a.createdTimestamp - b.createdTimestamp)[0];
    state.posted[ma] = {
      messageId: keep.id,
      channelId: keep.channelId,
      at: Date.now(),
    };
    save();
    // Xoa phan thua neu co
    for (const dup of existing.slice(1)) {
      await dup.delete().catch(() => {});
    }
    return { ok: false, reason: 'already_posted', messageId: keep.id };
  }

  if (!force && state.posted[ma]?.messageId && existing.length === 0) {
    // State loi thoi — cho dang lai
    delete state.posted[ma];
  }

  if (force && existing.length) {
    for (const msg of existing) {
      await msg.delete().catch(() => {});
      await new Promise((r) => setTimeout(r, 200));
    }
  }

  const detail = await fetchAccountDetail(ma);
  if (!detail || detail.status !== 'AVAILABLE') {
    return { ok: false, reason: 'not_available' };
  }

  const images = discordImageUrls(detail); // chi anh tick "Discord" tren web
  const card = buildAccCard({
    ma,
    gia: detail.price,
    ghiChu: detail.description || '',
    anhList: images,
    supportsInstallment: detail.supportsInstallment,
  });

  const channel = await resolveChannel(client, detail.price);
  if (!channel?.send) return { ok: false, reason: 'no_channel' };

  const msg = await channel.send(card);
  state.posted[ma] = {
    messageId: msg.id,
    channelId: channel.id,
    price: detail.price,
    createdAt: detail.createdAt || null,
    at: Date.now(),
  };
  save();
  console.log(`[WEB-SYNC] Da dang acc ${ma} -> #${channel.name || channel.id}`);
  return { ok: true, messageId: msg.id, channelId: channel.id };
}

/** Goi ngay sau deleteAllBotListings: kenh da sach nen khong quet lai. */
async function repostAllFromWeb(client, onProgress = () => {}) {
  const items = await listAvailableAccounts();
  items.sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0));

  state = { seeded: true, posted: {} };
  save();

  let ok = 0;
  let fail = 0;
  for (const item of items) {
    const ma = String(item.publicCode);
    try {
      const res = await postWebAccount(client, ma, { force: true, known: [] });
      if (res.ok) ok += 1;
      else if (res.reason === 'already_posted') ok += 1;
      else fail += 1;
      onProgress(ok + fail, items.length);
      await new Promise((r) => setTimeout(r, 700));
    } catch (err) {
      fail += 1;
      console.error(`[WEB-SYNC] Loi dang ${ma}:`, err.message);
    }
  }
  return { ok, fail, total: items.length };
}

/**
 * Card da dang ma ma khong con AVAILABLE tren web -> xoa card.
 * Kiem tra lai tung ma bang API chi tiet de khong xoa nham khi danh sach phan trang bi lech.
 * Neu sau nay acc mo ban lai tren web, vong sau se dang card moi.
 */
async function removeGoneListings(client, live) {
  for (const code of Object.keys(state.posted)) {
    const entry = state.posted[code];
    if (!entry?.messageId || live.has(code)) continue;

    let detail;
    try {
      detail = await fetchAccountDetail(code);
    } catch (err) {
      console.warn(`[WEB-SYNC] Khong kiem tra duoc acc ${code}: ${err.message} — de vong sau`);
      continue;
    }
    if (detail && detail.status === 'AVAILABLE') continue;

    const reason = detail ? detail.status : 'an/xoa tren web';
    try {
      const channel = await client.channels.fetch(entry.channelId);
      const msg = await channel.messages.fetch(entry.messageId);
      await msg.delete();
      console.log(`[WEB-SYNC] Xoa card acc ${code} (${reason})`);
    } catch (err) {
      // 10003 Unknown Channel / 10008 Unknown Message: card da bi xoa truoc do
      if (err.code !== 10003 && err.code !== 10008) {
        console.warn(`[WEB-SYNC] Khong xoa duoc card acc ${code}: ${err.message} — thu lai vong sau`);
        continue;
      }
    }
    delete state.posted[code];
    save();
    await new Promise((r) => setTimeout(r, 300));
  }
}

const SWEEP_EVERY_MS = 10 * 60 * 1000;
let lastSweep = 0;

/**
 * Quet cac kenh ban: MOI card cua bot (ke ca card cu khong co trong tracker, card themnut / dangacc)
 * ma ma acc khong con AVAILABLE tren web -> xoa. Chay 10 phut / lan.
 */
async function sweepStaleCards(client, live) {
  const verdict = new Map(); // ma -> true (xoa) / false (giu); moi ma chi hoi API 1 lan
  let deleted = 0;
  for (const channelId of channelIdsToScan()) {
    let channel;
    try {
      channel = await client.channels.fetch(channelId);
    } catch (_) {
      continue;
    }
    if (!channel?.messages?.fetch) continue;
    let messages;
    try {
      messages = await fetchRecentMessages(channel, 500);
    } catch (err) {
      console.warn(`[WEB-SYNC] Quet kenh ${channelId} loi:`, err.message);
      continue;
    }
    for (const msg of messages) {
      if (!isListingMessage(msg, client.user.id)) continue;
      const code = String(messageCode(msg));
      if (live.has(code)) continue;
      if (!verdict.has(code)) {
        try {
          const detail = await fetchAccountDetail(code);
          verdict.set(code, !(detail && detail.status === 'AVAILABLE'));
        } catch (_) {
          verdict.set(code, false); // API loi -> giu, vong sau xet lai
        }
      }
      if (!verdict.get(code)) continue;
      try {
        await msg.delete();
        deleted += 1;
        if (state.posted[code]?.messageId === msg.id) delete state.posted[code];
        await new Promise((r) => setTimeout(r, 300));
      } catch (err) {
        if (err.code !== 10008) console.warn(`[WEB-SYNC] Khong xoa duoc card cu acc ${code}:`, err.message);
      }
    }
  }
  if (deleted) {
    save();
    console.log(`[WEB-SYNC] Quet kenh: xoa ${deleted} card acc da ban / dang gop / an`);
  }
}

const POST_DELAY_MS = 10 * 1000; // dang card 10s sau lan bam "Luu acc" gan nhat
const LEGACY_SETTLE_MS = 2 * 60 * 1000; // web cu chua co discordReadyAt

function readyTime(item) {
  if (item.discordReadyAt) return new Date(item.discordReadyAt).getTime();
  return new Date(item.createdAt || 0).getTime();
}

/**
 * Web co discordReadyAt = lan admin bam "Luu acc" gan nhat (null voi acc "thu lai" tu don gop chua luu).
 *  - Ma chua tung dang: dang khi da luu >= 10s.
 *  - Ma da bi xoa khoi Discord (cleared): chi dang lai khi admin luu lai SAU luc xoa.
 */
function shouldPost(item, entry) {
  const hasField = Object.prototype.hasOwnProperty.call(item, 'discordReadyAt');
  if (!hasField) {
    // Web chua cap nhat: giu cach cu (cho 2 phut tu luc tao)
    if (entry) return false;
    return !item.createdAt || new Date(item.createdAt).getTime() <= Date.now() - LEGACY_SETTLE_MS;
  }
  if (!item.discordReadyAt) return false; // acc thu lai: cho admin bam luu
  const ready = new Date(item.discordReadyAt).getTime();
  if (ready > Date.now() - POST_DELAY_MS) return false;
  if (!entry) return true;
  // Da dang / da xoa: chi xet lai khi admin luu acc SAU lan dang/xoa gan nhat.
  // postWebAccount tu kiem tra kenh: con card -> giu nguyen (khong dang trung), mat card -> dang lai.
  return ready > (entry.at || 0);
}

async function tick(client) {
  if (running || paused) return;
  running = true;
  try {
    load();
    const items = await listAvailableAccounts();
    const live = new Set(items.map((i) => String(i.publicCode)));

    if (!state.seeded) {
      for (const code of live) {
        if (!state.posted[code]) state.posted[code] = { seeded: true, at: Date.now() };
      }
      state.seeded = true;
      save();
      console.log(`[WEB-SYNC] Seed ${live.size} ma (chua dang lai).`);
      return;
    }

    for (const code of Object.keys(state.posted)) {
      if (!live.has(code) && state.posted[code]?.seeded && !state.posted[code]?.messageId) {
        delete state.posted[code];
      }
    }

    // Acc tren web da ban / dang gop / bi an -> xoa card cua bot
    await removeGoneListings(client, live);
    if (Date.now() - lastSweep >= SWEEP_EVERY_MS) {
      lastSweep = Date.now();
      await sweepStaleCards(client, live);
    }
    const fresh = items
      .filter((item) => shouldPost(item, state.posted[String(item.publicCode)]))
      .sort((a, b) => readyTime(a) - readyTime(b));

    for (const item of fresh) {
      if (paused) break; // co lenh dang cho
      const ma = String(item.publicCode);
      try {
        await postWebAccount(client, ma, { force: false });
        await new Promise((r) => setTimeout(r, 600));
      } catch (err) {
        console.error(`[WEB-SYNC] Loi dang ${ma}:`, err.message);
      }
    }
    save();
  } catch (err) {
    console.error('[WEB-SYNC] Tick loi:', err.message);
  } finally {
    running = false;
  }
}

// ---- Thao tac cho lenh / (commands.js): tung lenh mot, dung tick trong luc chay ----

let chain = Promise.resolve();
function withPause(fn) {
  const p = chain.then(async () => {
    paused = true;
    try {
      while (running) await new Promise((r) => setTimeout(r, 200)); // cho tick dang chay dung lai
      load();
      return await fn();
    } finally {
      paused = false;
    }
  });
  chain = p.catch(() => {});
  return p;
}

/** Dang moi acc dang ban chua co tin tren kenh. */
function uploadAll(client, onProgress = () => {}) {
  return withPause(async () => {
    state.seeded = true;
    const listed = new Set();
    for (const channelId of channelIdsToScan()) {
      const channel = await client.channels.fetch(channelId);
      if (!channel?.messages?.fetch) continue;
      for (const msg of await fetchRecentMessages(channel, 500)) {
        if (isListingMessage(msg, client.user.id)) listed.add(String(messageCode(msg)));
      }
    }
    const items = await listAvailableAccounts();
    items.sort((a, b) => readyTime(a) - readyTime(b));
    const result = { ok: 0, skip: 0, fail: 0, total: items.length };
    for (const item of items) {
      const ma = String(item.publicCode);
      if (listed.has(ma)) {
        result.skip += 1;
        continue;
      }
      try {
        const res = await postWebAccount(client, ma, { force: false, known: [] });
        if (res.ok) result.ok += 1;
        else if (res.reason === 'already_posted') result.skip += 1;
        else result.fail += 1;
        onProgress(result.ok + result.skip + result.fail, items.length);
        await new Promise((r) => setTimeout(r, 500));
      } catch (err) {
        result.fail += 1;
        console.error(`[WEB-SYNC] /uploadall loi acc ${ma}:`, err.message);
      }
    }
    save();
    return result;
  });
}

function uploadOne(client, code) {
  return withPause(() => postWebAccount(client, code, { force: true }));
}

/** Xoa tin cua 1 ma; chi tu dang lai khi admin luu acc tren web. Tra ve so tin da xoa. */
function removeOne(client, code) {
  return withPause(async () => {
    const found = await findListingsForCode(client, code);
    for (const msg of found) await msg.delete();
    if (found.length) {
      state.posted[String(code)] = { cleared: true, at: Date.now() };
      save();
    }
    return found.length;
  });
}

function resetAll(client, onProgress) {
  return withPause(async () => {
    const deleted = await deleteAllBotListings(client);
    return { deleted, ...(await repostAllFromWeb(client, onProgress)) };
  });
}

function status() {
  if (!running && !paused) load();
  return { posted: Object.values(state.posted).filter((e) => e?.messageId).length, busy: running || paused };
}

function startWebSync(client) {
  load();
  const seconds = Math.max(3, parseInt(config.webSyncIntervalSeconds || '5', 10));
  setInterval(() => tick(client), seconds * 1000);
  // Delay tick dau — tranh trung voi reset ngay khi start
  setTimeout(() => tick(client), 15_000);
  console.log(`[WEB-SYNC] Theo doi acc moi tren web moi ${seconds}s`);
}

function isStaff(member) {
  if (!member) return false;
  if (member.permissions.has(PermissionFlagsBits.Administrator)) return true;
  return config.staffRoleId ? member.roles.cache.has(config.staffRoleId) : false;
}

async function handleDangWeb(message) {
  if (!isStaff(message.member)) {
    const warn = await message.reply('⛔ Chỉ nhân viên.').catch(() => null);
    if (warn) setTimeout(() => warn.delete().catch(() => {}), 8000);
    return;
  }

  const arg = message.content.trim().split(/\s+/)[1]?.toLowerCase() || '';
  message.delete().catch(() => {});
  load();

  const reply = async (text) => {
    const m = await message.channel.send(text).catch(() => null);
    if (m) setTimeout(() => m.delete().catch(() => {}), 50_000);
  };

  try {
    if (!arg) {
      await reply(
        'Cú pháp:\n' +
          '`dangweb <mã>` — đăng 1 acc\n' +
          '`dangweb all` — đăng mã web chưa có tin\n' +
          '`dangweb dedupe` — **xóa tin trùng**, mỗi mã giữ 1 tin\n' +
          '`dangweb reset` — xóa hết tin bot rồi đăng lại mỗi acc 1 tin'
      );
      return;
    }

    if (arg === 'dedupe') {
      paused = true;
      await reply('⏳ Đang xóa tin trùng (mỗi mã giữ 1 tin)...');
      const result = await dedupeListings(message.client);
      paused = false;
      await reply(
        `✅ **dangweb dedupe** xong\n` +
          `• Mã giữ lại: **${result.kept}**\n` +
          `• Tin trùng đã xóa: **${result.removed}**`
      );
      return;
    }

    if (arg === 'reset') {
      paused = true;
      await reply('⏳ Đang xóa toàn bộ tin bán của bot...');
      const deleted = await deleteAllBotListings(message.client);
      await reply(`🧹 Đã xóa **${deleted}** tin. Đang đăng lại theo thời gian web...`);
      const result = await repostAllFromWeb(message.client);
      paused = false;
      await reply(
        `✅ **dangweb reset** xong\n` +
          `• Đã đăng: **${result.ok}/${result.total}**\n` +
          `• Lỗi/bỏ: **${result.fail}**`
      );
      return;
    }

    if (arg === 'all') {
      paused = true;
      state.seeded = true;
      const items = await listAvailableAccounts();
      items.sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0));
      let ok = 0;
      let skip = 0;
      for (const item of items) {
        const ma = String(item.publicCode);
        const res = await postWebAccount(message.client, ma, { force: false });
        if (res.ok) ok += 1;
        else skip += 1;
        await new Promise((r) => setTimeout(r, 500));
      }
      save();
      paused = false;
      await reply(`✅ dangweb all: đăng mới **${ok}**, bỏ qua (đã có) **${skip}**.`);
      return;
    }

    const res = await postWebAccount(message.client, arg, { force: true });
    if (res.ok) await reply(`✅ Đã đăng acc **${arg}** lên Discord.`);
    else await reply(`⚠️ Không đăng được **${arg}** (${res.reason || 'unknown'}).`);
  } catch (err) {
    paused = false;
    console.error('[WEB-SYNC] dangweb loi:', err.message);
    await reply(`⚠️ Lỗi: ${err.message}`);
  }
}

module.exports = {
  startWebSync,
  handleDangWeb,
  postWebAccount,
  deleteAllBotListings,
  dedupeListings,
  repostAllFromWeb,
  findListingsForCode,
  load,
  uploadAll,
  uploadOne,
  removeOne,
  resetAll,
  status,
};
