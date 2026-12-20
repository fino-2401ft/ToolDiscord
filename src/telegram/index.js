// Bot Telegram Wild Rift Store: dang acc tu web vao 3 topic ban + lenh admin.
// Chay: node src/telegram/index.js (container rieng, dung chung .env va data/ voi bot Discord).

const config = require('./config');
const { createApi, sleep } = require('./api');
const sync = require('./sync');
const { escapeHtml } = require('./card');

const HELP =
  '<b>Lệnh admin</b> (gõ trong nhóm WRS Admin)\n' +
  '/dang &lt;mã&gt; — đăng lại 1 acc (xóa tin cũ nếu có)\n' +
  '/go &lt;mã&gt; — gỡ tin 1 acc (lưu lại acc trên web thì tự đăng lại)\n' +
  '/dangall — đăng mọi acc đang bán chưa có tin\n' +
  '/reset — gỡ hết tin bot đã đăng rồi đăng lại toàn bộ\n' +
  '/ghimlienhe — đăng và ghim tin liên hệ ở topic Liên hệ admin\n' +
  '/trangthai — tình trạng bot\n' +
  '/id — xem ID nhóm / topic / người dùng';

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

  if (config.adminChatId) {
    await api
      .call('setMyCommands', {
        scope: { type: 'chat', chat_id: config.adminChatId },
        commands: [
          { command: 'dang', description: 'Đăng lại 1 acc: /dang <mã>' },
          { command: 'go', description: 'Gỡ tin 1 acc: /go <mã>' },
          { command: 'dangall', description: 'Đăng mọi acc chưa có tin' },
          { command: 'reset', description: 'Gỡ hết rồi đăng lại toàn bộ' },
          { command: 'ghimlienhe', description: 'Ghim tin liên hệ' },
          { command: 'trangthai', description: 'Tình trạng bot' },
          { command: 'id', description: 'Xem ID nhóm / topic' },
        ],
      })
      .catch((err) => console.warn('[TG] setMyCommands loi:', err.message));
  }

  sync.startSync(api);

  const isAdmin = (msg) => {
    const from = msg.from || {};
    if (config.adminIds.has(String(from.id))) return true;
    if (from.username && config.adminUsernames.has(from.username.toLowerCase())) return true;
    // Moi thanh vien nhom private WRS Admin deu la nhan vien
    return Boolean(config.adminChatId) && String(msg.chat.id) === config.adminChatId;
  };

  const reply = (msg, text) =>
    api.call('sendMessage', {
      chat_id: msg.chat.id,
      ...(msg.is_topic_message ? { message_thread_id: msg.message_thread_id } : {}),
      text,
      parse_mode: 'HTML',
      link_preview_options: { is_disabled: true },
      reply_parameters: { message_id: msg.message_id, allow_sending_without_reply: true },
    });

  const inSaleGroup = (msg) => config.groupId && String(msg.chat.id) === config.groupId;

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
      const sent = await reply(msg, lines.join('\n'));
      if (inSaleGroup(msg)) {
        // Khong de rac trong nhom ban
        setTimeout(() => {
          api
            .call('deleteMessages', { chat_id: msg.chat.id, message_ids: [msg.message_id, sent.message_id] })
            .catch(() => {});
        }, 60_000);
      }
      return;
    }

    if (!isAdmin(msg)) return;

    if (inSaleGroup(msg)) {
      // Lenh quan ly khong chay trong nhom ban (tranh rac tin) — xoa lenh, nhac sang nhom admin
      await api.call('deleteMessage', { chat_id: msg.chat.id, message_id: msg.message_id }).catch(() => {});
      return;
    }

    const needSync = ['dang', 'go', 'dangall', 'reset', 'ghimlienhe'];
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

      case 'dang': {
        if (!/^\d+$/.test(arg)) return void (await reply(msg, 'Cú pháp: /dang &lt;mã&gt;'));
        const res = await sync.postOne(arg);
        await reply(
          msg,
          res.ok ? `✅ Đã đăng acc <b>${arg}</b>.` : `⚠️ Không đăng được acc <b>${arg}</b> (${escapeHtml(res.reason)}).`
        );
        return;
      }

      case 'go': {
        if (!/^\d+$/.test(arg)) return void (await reply(msg, 'Cú pháp: /go &lt;mã&gt;'));
        const ok = await sync.removeOne(arg);
        await reply(msg, ok ? `🗑 Đã gỡ tin acc <b>${arg}</b>.` : `⚠️ Acc <b>${arg}</b> không có tin đang đăng.`);
        return;
      }

      case 'dangall': {
        await reply(msg, '⏳ Đang đăng các acc chưa có tin (Telegram giới hạn ~20 tin/phút nên sẽ hơi lâu)...');
        const r = await sync.postAll();
        await reply(
          msg,
          `✅ /dangall xong: đăng mới <b>${r.ok}</b>, đã có sẵn <b>${r.skip}</b>, lỗi/bỏ <b>${r.fail}</b> (tổng ${r.total}).`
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
      handle(u.message).catch(async (err) => {
        console.error('[TG] Lenh loi:', err.message);
        await reply(u.message, `⚠️ Lỗi: ${escapeHtml(err.message)}`).catch(() => {});
      });
    }
  }
}

main().catch((err) => {
  console.error('[TG] Loi khoi dong:', err.message);
  process.exit(1);
});
