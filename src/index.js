// Diem khoi dong bot TocChienStore.
// Khoi tao Discord client -> nghe lenh / nut mua -> poll SePay doi soat (giong wrshop).

const fs = require('fs');
const path = require('path');
const { Client, GatewayIntentBits, Partials, Events } = require('discord.js');
const config = require('./config');

// Chi cho 1 bot chay tren 1 may: 2 bot cung chay se dang trung card.
(function singleInstance() {
  const pidFile = path.join(__dirname, '..', 'data', 'bot.pid');
  try {
    const old = parseInt(fs.readFileSync(pidFile, 'utf8'), 10);
    if (old && old !== process.pid) {
      process.kill(old, 0); // nem loi neu tien trinh khong con
      console.error(`[BOT] Bot khac dang chay (PID ${old}). Tat no truoc khi chay bot moi.`);
      process.exit(1);
    }
  } catch (_) { /* khong co file / tien trinh cu da tat */ }
  fs.mkdirSync(path.dirname(pidFile), { recursive: true });
  fs.writeFileSync(pidFile, String(process.pid));
  process.on('exit', () => {
    try { if (fs.readFileSync(pidFile, 'utf8') === String(process.pid)) fs.unlinkSync(pidFile); } catch (_) {}
  });
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(0));
})();
const orders = require('./orders');
const penalties = require('./penalties');
const sheets = require('./sheets');
const { handleBuyAcc } = require('./buyacc');
const { handlePostAcc, handleDeleteAcc } = require('./post');
const { handleThemNut } = require('./themnut');
const { startPoller } = require('./poller');
const { startWebSync, handleDangWeb } = require('./web-sync');
const { handleSupportButton, handleBuyButton } = require('./support');
const { handleXoaAnh } = require('./images');
const { registerCommands, handleCommand } = require('./commands');

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent, // PRIVILEGED: phai bat trong Developer Portal
  ],
  partials: [Partials.Channel],
});

client.once(Events.ClientReady, (c) => {
  console.log(`[BOT] Logged in as ${c.user.tag}`);
  orders.load();    // nap lai don pending de khoi phuc sau restart
  penalties.load(); // nap lai trang thai khoa mua cua nguoi dung
  startPoller(client);
  startWebSync(client); // acc moi tren web -> dang Discord
  registerCommands(client).catch((err) => console.error('[CMD] Dang ky lenh loi:', err.message));
});

client.on(Events.MessageCreate, async (message) => {
  if (message.author.bot) return;                       // bo qua bot
  // Chi nhan lenh trong cac kenh dang acc HOAC kenh lenh rieng (private)
  const allowed =
    config.buyChannelIds.includes(message.channelId) ||
    message.channelId === config.commandChannelId;
  if (!allowed) return;
  const lower = message.content.trim().toLowerCase();

  if (lower.startsWith(config.xoaAnhCommandPrefix)) {
    await handleXoaAnh(message);    // nhan vien: "xoaanh <ma> 2 3" an anh tren card
  } else if (lower.startsWith(config.deleteCommandPrefix)) {
    await handleDeleteAcc(message); // nhan vien: "xoaacc <ma>" / "xoaacc all"
  } else if (lower.startsWith(config.postCommandPrefix)) {
    await handlePostAcc(message);   // nhan vien: dangacc ...
  } else if (lower.startsWith(config.themNutCommandPrefix)) {
    await handleThemNut(message);   // nhan vien: themnut
  } else if (lower.startsWith(config.dangWebCommandPrefix)) {
    await handleDangWeb(message);   // nhan vien: dangweb <ma>|all
  } else if (lower.startsWith(config.commandPrefix)) {
    await handleBuyAcc(message);    // du phong: "buyacc <ma>"
  }
});

// Nut tren card: thanh toan do web xu ly, bot chi dua link / thong tin lien he.
client.on(Events.InteractionCreate, async (interaction) => {
  if (interaction.isChatInputCommand()) {
    await handleCommand(interaction);          // /uploadall /upload /remove /check /reset /trangthai
    return;
  }
  if (!interaction.isButton()) return;
  if (interaction.customId.startsWith('support:')) {
    await handleSupportButton(interaction);  // Ho tro & Tra gop: Zalo / DM Discord chu shop
    return;
  }
  if (/^(buy|installment):/i.test(interaction.customId)) {
    await handleBuyButton(interaction);      // nut do "Mua acc" -> link mua tren web
  }
});

// Bao loi ro rang khi co su co khong bat duoc
process.on('unhandledRejection', (err) => {
  console.error('[BOT] unhandledRejection:', err);
});

async function main() {
  // Kiem tra ket noi Google Sheet truoc khi dang nhap Discord (bao loi som)
  try {
    await sheets.init();
    console.log('[BOT] Ket noi Google Sheet OK');
  } catch (err) {
    console.error('[BOT] Loi ket noi Google Sheet:', err.message);
    process.exit(1);
  }
  await client.login(config.discordToken);
}

main();
