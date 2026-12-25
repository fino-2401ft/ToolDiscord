// Lenh "/" tren Discord, cung ten voi bot Telegram:
//   /uploadall | /upload <ma> | /remove <ma> | /check <ma> | /sold | /gop | /reset | /trangthai
// Go trong kenh lenh rieng (COMMAND_CHANNEL_ID): ket qua hien trong kenh roi tu xoa.
// Go o kenh khac: chi nguoi go thay.

const { SlashCommandBuilder, PermissionFlagsBits, MessageFlags, escapeMarkdown } = require('discord.js');
const config = require('./config');
const webSync = require('./web-sync');
const { lookupAcc, STATUS_TEXT } = require('./acc-check');
const { formatVnd } = require('./format');
const { parseMoney, applyStatus, DEFAULT_DAYS } = require('./acc-status');

function build(name, description, withCode = false, extend = (c) => c) {
  const cmd = new SlashCommandBuilder()
    .setName(name)
    .setDescription(description)
    // An lenh voi khach; quyen that su kiem tra lai luc chay
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages);
  if (withCode) {
    cmd.addIntegerOption((o) => o.setName('ma').setDescription('Mã acc').setRequired(true).setMinValue(1));
  }
  return extend(cmd).toJSON();
}

const buyerOption = (o) =>
  o.setName('nguoimua').setDescription('Tên người mua').setRequired(true).setMaxLength(80);

const COMMANDS = [
  build('uploadall', 'Đăng mọi acc đang bán chưa có tin'),
  build('upload', 'Đăng 1 acc (có tin cũ thì thay bằng tin mới)', true),
  build('remove', 'Xóa tin 1 acc (lưu lại acc trên web thì tự đăng lại)', true),
  build('check', 'Tài khoản, mật khẩu, tình trạng, link web của 1 acc', true),
  build('sold', 'Đánh dấu acc đã bán trên web', true, (c) => c.addStringOption(buyerOption)),
  build('gop', 'Đánh dấu acc đang góp trên web', true, (c) =>
    c
      .addStringOption((o) =>
        o.setName('tiengop').setDescription('Tiền góp trước, vd 2000000, 2tr, 1tr5, 500k').setRequired(true)
      )
      .addStringOption(buyerOption)
      .addIntegerOption((o) =>
        o.setName('songay').setDescription('Số ngày góp (bỏ trống = 30)').setMinValue(1).setMaxValue(365)
      )
  ),
  build('reset', 'Xóa hết tin bán của bot rồi đăng lại toàn bộ'),
  build('trangthai', 'Tình trạng bot'),
];
const NAMES = new Set(COMMANDS.map((c) => c.name));
// Xem mat khau / ghi so ban hang: chi admin server va chu shop (nhu TG_ADMINS ben Telegram)
const ADMIN_ONLY = new Set(['check', 'sold', 'gop']);

/** Dang ky lenh cho server chua kenh lenh / kenh ban (hien ngay, khong phai cho). */
async function registerCommands(client) {
  const guilds = new Map();
  for (const id of [config.commandChannelId, ...config.buyChannelIds].filter(Boolean)) {
    const channel = await client.channels.fetch(id).catch(() => null);
    if (channel?.guild) guilds.set(channel.guild.id, channel.guild);
  }
  for (const guild of guilds.values()) {
    try {
      await guild.commands.set(COMMANDS);
      console.log(`[CMD] Da dang ky ${COMMANDS.length} lenh / cho server ${guild.name}`);
    } catch (err) {
      console.error(
        `[CMD] Khong dang ky duoc lenh / (${err.message}). Moi lai bot bang link: ` +
          `https://discord.com/oauth2/authorize?client_id=${client.user.id}&scope=bot+applications.commands`
      );
    }
  }
}

function isFullAdmin(interaction) {
  return (
    interaction.memberPermissions?.has(PermissionFlagsBits.Administrator) ||
    (Boolean(config.ownerUserId) && interaction.user.id === config.ownerUserId)
  );
}

function isStaff(interaction) {
  if (isFullAdmin(interaction)) return true;
  return Boolean(config.staffRoleId) && Boolean(interaction.member?.roles?.cache?.has(config.staffRoleId));
}

/** Kenh lenh rieng va @everyone KHONG xem duoc -> duoc hien ket qua (co mat khau) trong kenh. */
function isPrivateCommandChannel(interaction) {
  if (!config.commandChannelId || interaction.channelId !== config.commandChannelId) return false;
  const perms = interaction.channel?.permissionsFor?.(interaction.guild.roles.everyone);
  return Boolean(perms) && !perms.has(PermissionFlagsBits.ViewChannel);
}

/** Dang code Discord de bam copy; gia tri co dau ` thi boc bang 2 dau. */
function code(v) {
  if (!v) return '(trống)';
  return v.includes('`') ? `\`\` ${v} \`\`` : `\`${v}\``;
}

async function checkText(ma) {
  const r = await lookupAcc(ma);
  const lines = [`**🔎 Acc ${ma}**`];
  if (r.credsError) lines.push(`Tài khoản / mật khẩu: ⚠️ không đọc được Google Sheet (${r.credsError})`);
  else if (!r.creds) lines.push('Tài khoản / mật khẩu: ⚠️ không có mã này trong Google Sheet');
  else lines.push(`Tài khoản: ${code(r.creds.username)}`, `Mật khẩu: ${code(r.creds.password)}`);

  if (r.webError) lines.push(`Tình trạng: ⚠️ không đọc được web (${r.webError})`);
  else if (!r.web) lines.push('Tình trạng: ⚫ Đã ẩn hoặc không có trên web');
  else lines.push(`Tình trạng: ${STATUS_TEXT[r.web.status] || r.web.status}`, `Giá: **${formatVnd(r.web.price)}**`);
  lines.push(`Link: <https://furywr.com/acc/${ma}>`);
  return lines.join('\n');
}

async function run(name, ma, client, progress, options) {
  // Bao tien do moi 5 acc; loi sua tin khong lam hong viec dang
  const onProgress = (done, total) => {
    if (done % 5 === 0) progress(`⏳ Đang đăng... ${done}/${total}`).catch(() => {});
  };
  if (['upload', 'remove', 'uploadall', 'reset'].includes(name) && webSync.status().busy) {
    await progress('⏳ Bot đang bận việc khác, lệnh này sẽ chạy ngay sau đó...');
  }
  switch (name) {
    case 'check':
      return checkText(ma);
    case 'sold':
      return escapeMarkdown(
        await applyStatus({ code: ma, status: 'SOLD', buyerName: options.getString('nguoimua').trim() })
      );
    case 'gop': {
      const contributed = parseMoney(options.getString('tiengop'));
      if (contributed === null) return '⚠️ Không hiểu số tiền góp. Ghi như: 2000000, 2.000.000, 2tr, 1tr5, 500k.';
      return escapeMarkdown(
        await applyStatus({
          code: ma,
          status: 'RESERVED',
          contributed,
          days: options.getInteger('songay') || DEFAULT_DAYS,
          buyerName: options.getString('nguoimua').trim(),
        })
      );
    }
    case 'upload': {
      const res = await webSync.uploadOne(client, ma);
      return res.ok ? `✅ Đã đăng acc **${ma}**.` : `⚠️ Không đăng được acc **${ma}** (${res.reason}).`;
    }
    case 'remove': {
      const n = await webSync.removeOne(client, ma);
      return n ? `🗑 Đã xóa tin acc **${ma}**.` : `⚠️ Acc **${ma}** không có tin đang đăng.`;
    }
    case 'uploadall': {
      if (!webSync.status().busy) await progress('⏳ Đang đăng các acc chưa có tin...');
      const r = await webSync.uploadAll(client, onProgress);
      return `✅ /uploadall xong: đăng mới **${r.ok}**, đã có sẵn **${r.skip}**, lỗi/bỏ **${r.fail}** (tổng ${r.total}).`;
    }
    case 'reset': {
      if (!webSync.status().busy) await progress('⏳ Đang xóa hết tin bán của bot rồi đăng lại...');
      const r = await webSync.resetAll(client, onProgress);
      return `✅ /reset xong: xóa **${r.deleted}** tin, đăng lại **${r.ok}/${r.total}**, lỗi/bỏ **${r.fail}**.`;
    }
    case 'trangthai': {
      const s = webSync.status();
      return `**Trạng thái bot Discord**\nTin đang đăng: **${s.posted}**\nĐang bận: ${s.busy ? 'có' : 'không'}`;
    }
    default:
      return '⚠️ Lệnh không rõ.';
  }
}

async function handleCommand(interaction) {
  const name = interaction.commandName;
  if (!NAMES.has(name)) return;
  const allowed = ADMIN_ONLY.has(name) ? isFullAdmin(interaction) : isStaff(interaction);
  if (!allowed) {
    await interaction.reply({
      content: ADMIN_ONLY.has(name) ? `⛔ Chỉ admin server được dùng /${name}.` : '⛔ Chỉ nhân viên mới dùng được lệnh này.',
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const shown = isPrivateCommandChannel(interaction);
  await interaction.deferReply(shown ? {} : { flags: MessageFlags.Ephemeral });
  // Lan dau BAT BUOC editReply: msg.edit khong tat trang thai "is thinking..." cua Discord.
  // Cac lan sau (tin trong kenh) sua / xoa bang quyen cua bot, vi token lenh het han sau 15 phut.
  const msg = shown ? await interaction.fetchReply() : null;
  let answered = false;
  const show = async (content) => {
    const payload = { content, allowedMentions: { parse: [] } };
    if (msg && answered) return msg.edit(payload);
    const res = await interaction.editReply(payload);
    answered = true;
    return res;
  };

  try {
    const ma = interaction.options.getInteger('ma');
    await show(await run(name, ma === null ? '' : String(ma), interaction.client, show, interaction.options));
  } catch (err) {
    console.error(`[CMD] /${name} loi:`, err.message);
    await show(`⚠️ Lỗi: ${err.message}`).catch(() => {});
  } finally {
    if (msg) setTimeout(() => msg.delete().catch(() => {}), config.commandCleanupSeconds * 1000);
  }
}

module.exports = { registerCommands, handleCommand, COMMANDS };
