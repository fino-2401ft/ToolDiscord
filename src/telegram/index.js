// Bot Telegram Wild Rift Store: dang acc tu web vao 3 topic ban + lenh admin.
// Chay: node src/telegram/index.js (container rieng, dung chung .env va data/ voi bot Discord).

const config = require('./config');
const { createApi, sleep } = require('./api');
const sync = require('./sync');
const { escapeHtml } = require('./card');
const { checkText } = require('./check');
const { parseSold, parseGop, applyStatus, SOLD_USAGE, GOP_USAGE } = require('../acc-status');

const HELP =
  '<b>Lệnh admin</b> (gõ trong nhóm WRS Admin hoặc chat riêng với bot)\n' +
  '/uploadall — đăng mọi acc đang bán chưa có tin\n' +
  '/upload &lt;mã&gt; — đăng 1 acc (có tin cũ thì thay bằng tin mới)\n' +
  '/remove &lt;mã&gt; — xóa tin 1 acc (lưu lại acc trên web thì tự đăng lại)\n' +
  '/check &lt;mã&gt; — tài khoản, mật khẩu, tình trạng, link web\n' +
  '/sold &lt;mã&gt; &lt;tên người mua&gt; — đánh dấu đã bán trên web\n' +
  '/gop &lt;mã&gt; &lt;tiền góp trước&gt; [số ngày] &lt;tên người mua&gt; — đánh dấu đang góp (mặc định 30 ngày)\n' +
  '/reset — gỡ hết tin bot đã đăng rồi đăng lại toàn bộ\n' +
  '/ghimlienhe — đăng và ghim tin liên hệ ở topic Hỗ trợ &amp; Trả góp\n' +
  '/trangthai — tình trạng bot\n' +
  '/id — xem ID nhóm / topic / người dùng\n\n' +
  `<i>Trong nhóm, lệnh và kết quả tự xóa sau ${Math.round(config.cleanupSeconds / 60)} phút.</i>`;

async function main() {
  if (!config.token) {
    // Chua cau hinh: dung yen (khong thoat) de container khong restart lien tuc.
    console.warn('[TG] Chua co TG_BOT_TOKEN trong .env -> bot Telegram tam nghi.');
    setInterval(() => {}, 1 << 30);
    return;
  }

  const api = createApi(config.token);
  const me = await api.call('getMe');
  const botUsername = String(me.username || '').toLowerCase();
  console.log(`[TG] Dang nhap @${me.username}`);

  // Bot chua tung dung webhook, nhung goi cho chac de getUpdates khong bi 409.
  await api.call('deleteWebhook', { drop_pending_updates: false }).catch(() => {});

  // Menu lenh chi hien cho admin nhom ban, admin chat rieng voi bot va nhom nhan vien
  const scopes = [...config.adminIds].map((id) => ({ type: 'chat', chat_id: Number(id) }));
  if (config.groupId) scopes.push({ type: 'chat_administrators', chat_id: config.groupId });
  if (config.adminChatId && config.adminChatId !== config.groupId) {
    scopes.push({ type: 'chat', chat_id: config.adminChatId });
  }
  for (const scope of scopes) {
    await api
      .call('setMyCommands', {
        scope,
        commands: [
          { command: 'uploadall', description: 'Đăng mọi acc đang bán chưa có tin' },
          { command: 'upload', description: 'Đăng 1 acc: /upload <mã>' },
          { command: 'remove', description: 'Xóa tin 1 acc: /remove <mã>' },
          { command: 'check', description: 'Xem thông tin acc: /check <mã>' },
          { command: 'sold', description: 'Đã bán: /sold <mã> <tên người mua>' },
          { command: 'gop', description: 'Đang góp: /gop <mã> <tiền góp> [số ngày] <tên>' },
          { command: 'reset', description: 'Gỡ hết rồi đăng lại toàn bộ' },
          { command: 'ghimlienhe', description: 'Ghim tin liên hệ' },
          { command: 'trangthai', description: 'Tình trạng bot' },
          { command: 'id', description: 'Xem ID nhóm / topic' },
        ],
      })
      .catch((err) => console.warn('[TG] setMyCommands loi:', err.message));
  }

  sync.startSync(api);

  // Admin khai bao trong TG_ADMINS
  const isListedAdmin = (msg) => {
    const from = msg.from || {};
    if (config.adminIds.has(String(from.id))) return true;
    return Boolean(from.username) && config.adminUsernames.has(from.username.toLowerCase());
  };

  // Nhom kin rieng cua nhan vien (KHONG bao gio la nhom ban: khach o trong do)
  const inAdminGroup = (msg) =>
    Boolean(config.adminChatId) &&
    config.adminChatId !== config.groupId &&
    String(msg.chat.id) === config.adminChatId;

  // Moi thanh vien nhom kin deu la nhan vien
  const isAdmin = (msg) => isListedAdmin(msg) || inAdminGroup(msg);

  const replies = new WeakMap(); // tin lenh -> [message_id cac tin bot tra loi]
  const reply = async (msg, text) => {
    const sent = await api.call('sendMessage', {
      chat_id: msg.chat.id,
      ...(msg.is_topic_message ? { message_thread_id: msg.message_thread_id } : {}),
      text,
      parse_mode: 'HTML',
      link_preview_options: { is_disabled: true },
      reply_parameters: { message_id: msg.message_id, allow_sending_without_reply: true },
    });
    replies.set(msg, [...(replies.get(msg) || []), sent.message_id]);
    return sent;
  };

  const inSaleGroup = (msg) => config.groupId && String(msg.chat.id) === config.groupId;
  const inAdminTopic = (msg) =>
    Boolean(config.topics.admin) && msg.is_topic_message && msg.message_thread_id === config.topics.admin;

  /** Lenh xong: hen gio xoa tin lenh + moi tin bot tra loi trong nhom (chat rieng thi giu lai). */
  function scheduleCleanup(msg) {
    const ids = replies.get(msg);
    if (!ids || !(inSaleGroup(msg) || inAdminGroup(msg))) return;
    setTimeout(async () => {
      // Xoa rieng tung loai: bot thieu quyen xoa tin nguoi khac thi van xoa duoc tin cua minh
      for (const message_ids of [ids, [msg.message_id]]) {
        await api
          .call('deleteMessages', { chat_id: msg.chat.id, message_ids })
          .catch((err) => console.warn('[TG] Don tin lenh loi (bot can quyen xoa tin):', err.message));
      }
    }, config.cleanupSeconds * 1000);
  }

  /** Tra loi ngay trong nhom kin / chat rieng. Go o topic nhom ban (khach doc duoc) -> gui chat rieng. */
  async function handleCheck(msg, code) {
    if (!isListedAdmin(msg)) {
      await reply(msg, '⛔ Chỉ admin khai báo trong TG_ADMINS được dùng /check.');
      return;
    }
    const text = await checkText(code);
    if (inAdminGroup(msg) || msg.chat.type === 'private') {
      await reply(msg, text);
      return;
    }
    try {
      await api.call('sendMessage', {
        chat_id: msg.from.id,
        text,
        parse_mode: 'HTML',
        link_preview_options: { is_disabled: true },
      });
    } catch (err) {
      if (err.code !== 403 && !/chat not found/i.test(err.description || '')) throw err;
      await reply(msg, `⚠️ Hãy mở @${escapeHtml(me.username)}, bấm <b>Start</b> rồi gõ lại /check.`);
      return;
    }
    await reply(msg, `📩 Đã gửi thông tin acc <b>${code}</b> qua chat riêng.`);
  }

  async function handle(msg) {
    const text = String(msg.text || '').trim();
    const m = text.match(/^\/([a-z_]+)(?:@(\w+))?(?:\s+([\s\S]*))?$/i);
    if (!m) return;
    const [, rawCmd, target, rawArg] = m;
    if (target && target.toLowerCase() !== botUsername) return; // lenh cho bot khac
    const cmd = rawCmd.toLowerCase();
    const arg = String(rawArg || '').trim().split(/\s+/)[0] || '';

    if (cmd === 'id') {
      const lines = [
        `chat_id: <code>${escapeHtml(msg.chat.id)}</code> (${escapeHtml(msg.chat.type)}${
          msg.chat.title ? ` — ${escapeHtml(msg.chat.title)}` : ''
        })`,
        `topic_id: <code>${msg.is_topic_message ? msg.message_thread_id : 'không (General / không phải topic)'}</code>`,
        `user_id: <code>${escapeHtml(msg.from ? msg.from.id : '?')}</code>${
          msg.from && msg.from.username ? ` (@${escapeHtml(msg.from.username)})` : ''
        }`,
      ];
      await reply(msg, lines.join('\n'));
      return;
    }

    if (!isAdmin(msg)) return;

    if (inSaleGroup(msg) && !inAdminTopic(msg)) {
      // Trong nhom ban, lenh chi chay o topic WRS Admin — go nham topic khac thi xoa lenh
      await api.call('deleteMessage', { chat_id: msg.chat.id, message_id: msg.message_id }).catch(() => {});
      return;
    }

    const needSync = ['upload', 'remove', 'uploadall', 'reset', 'ghimlienhe'];
    if (needSync.includes(cmd) && !sync.isConfigured()) {
      await reply(msg, '⚠️ Chưa cấu hình đủ TG_GROUP_ID và 3 topic bán trong .env.');
      return;
    }

    switch (cmd) {
      case 'start':
      case 'help':
        await reply(msg, HELP);
        return;

      case 'trangthai': {
        const s = sync.status();
        await reply(
          msg,
          `<b>Trạng thái bot Telegram</b>\n` +
            `Cấu hình nhóm/topic: ${s.configured ? '✅' : '❌'}\n` +
            `Đã seed: ${s.seeded ? '✅' : '❌ (chưa chạy vòng đầu)'}\n` +
            `Tin đang đăng: <b>${s.posted}</b> (Premium ${s.byTopic.premium} · VIP ${s.byTopic.vip} · Giá rẻ ${s.byTopic.giaRe})\n` +
            `Tin liên hệ đã ghim: ${s.contactPinned ? '✅' : '❌'}\n` +
            `Đang bận: ${s.busy ? 'có' : 'không'}`
        );
        return;
      }

      case 'check': {
        if (!/^\d+$/.test(arg)) return void (await reply(msg, 'Cú pháp: /check &lt;mã&gt;'));
        await handleCheck(msg, arg);
        return;
      }

      case 'sold':
      case 'gop': {
        if (!isListedAdmin(msg)) {
          await reply(msg, `⛔ Chỉ admin khai báo trong TG_ADMINS được dùng /${cmd}.`);
          return;
        }
        const payload = cmd === 'sold' ? parseSold(rawArg) : parseGop(rawArg);
        await reply(msg, escapeHtml(payload ? await applyStatus(payload) : cmd === 'sold' ? SOLD_USAGE : GOP_USAGE));
        return;
      }

      case 'upload': {
        if (!/^\d+$/.test(arg)) return void (await reply(msg, 'Cú pháp: /upload &lt;mã&gt;'));
        const res = await sync.postOne(arg);
        await reply(
          msg,
          res.ok ? `✅ Đã đăng acc <b>${arg}</b>.` : `⚠️ Không đăng được acc <b>${arg}</b> (${escapeHtml(res.reason)}).`
        );
        return;
      }

      case 'remove': {
        if (!/^\d+$/.test(arg)) return void (await reply(msg, 'Cú pháp: /remove &lt;mã&gt;'));
        const ok = await sync.removeOne(arg);
        await reply(msg, ok ? `🗑 Đã xóa tin acc <b>${arg}</b>.` : `⚠️ Acc <b>${arg}</b> không có tin đang đăng.`);
        return;
      }

      case 'uploadall': {
        await reply(msg, '⏳ Đang đăng các acc chưa có tin (Telegram giới hạn ~20 tin/phút nên sẽ hơi lâu)...');
        const r = await sync.postAll();
        await reply(
          msg,
          `✅ /uploadall xong: đăng mới <b>${r.ok}</b>, đã có sẵn <b>${r.skip}</b>, lỗi/bỏ <b>${r.fail}</b> (tổng ${r.total}).`
        );
        return;
      }

      case 'reset': {
        await reply(msg, '⏳ Đang gỡ hết tin bot đã đăng...');
        const removed = await sync.removeAll();
        await reply(msg, `🧹 Đã gỡ <b>${removed}</b> acc. Đang đăng lại toàn bộ...`);
        const r = await sync.postAll();
        await reply(msg, `✅ /reset xong: đã đăng <b>${r.ok}/${r.total}</b>, lỗi/bỏ <b>${r.fail}</b>.`);
        return;
      }

      case 'ghimlienhe': {
        await sync.pinContact();
        await reply(msg, '📌 Đã đăng và ghim tin liên hệ.');
        return;
      }

      default:
    }
  }

  // Long polling: khong can webhook / mo cong.
  let offset = 0;
  for (;;) {
    let updates;
    try {
      updates = await api.call(
        'getUpdates',
        { offset, timeout: 30, allowed_updates: ['message'] },
        { timeoutMs: 45_000 }
      );
    } catch (err) {
      console.error('[TG] getUpdates loi:', err.message);
      await sleep(err.code === 409 ? 15_000 : 3000);
      continue;
    }
    for (const u of updates) {
      offset = u.update_id + 1;
      if (!u.message || !u.message.text) continue;
      handle(u.message)
        .catch(async (err) => {
          console.error('[TG] Lenh loi:', err.message);
          await reply(u.message, `⚠️ Lỗi: ${escapeHtml(err.message)}`).catch(() => {});
        })
        .finally(() => scheduleCleanup(u.message));
    }
  }
}

main().catch((err) => {
  console.error('[TG] Loi khoi dong:', err.message);
  process.exit(1);
});
