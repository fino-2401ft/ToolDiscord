// Xem truoc card bot se dang khi web co acc moi.
//   npm run demo-card -- <ma acc> [channelId]
// Mac dinh gui vao COMMAND_CHANNEL_ID (kenh lenh rieng), khong phai kenh ban.

const { REST, Routes } = require('discord.js');
const config = require('../src/config');
const { fetchAccountDetail, listAvailableAccounts, discordImageUrls } = require('../src/web');
const { buildAccCard } = require('../src/cards');

function pickChannelName(price) {
  if (price >= 5_000_000) return 'acc-vip';
  if (price >= 1_000_000) return 'acc-ngon';
  return 'acc-gia-re';
}

async function main() {
  let code = process.argv[2];
  const channelId = process.argv[3] || config.commandChannelId;
  if (!channelId) throw new Error('Chua co COMMAND_CHANNEL_ID — truyen channelId lam tham so thu 2');

  if (!code) {
    const items = await listAvailableAccounts();
    items.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    code = String(items[0]?.publicCode || '');
  }
  const detail = await fetchAccountDetail(code);
  if (!detail) throw new Error(`Khong tim thay acc ${code} tren web`);

  const card = buildAccCard({
    ma: detail.publicCode,
    gia: detail.price,
    ghiChu: detail.description || '',
    anhList: discordImageUrls(detail),
  });

  const rest = new REST({ version: '10' }).setToken(config.discordToken);
  await rest.post(Routes.channelMessages(channelId), {
    body: {
      content:
        `🧪 **DEMO** — acc **${detail.publicCode}** mới lên web sẽ được bot đăng vào kênh ` +
        `**#${pickChannelName(detail.price)}** như tin dưới đây 👇`,
    },
  });
  const msg = await rest.post(Routes.channelMessages(channelId), {
    body: {
      content: card.content,
      embeds: card.embeds.map((e) => e.toJSON()),
      components: card.components.map((c) => c.toJSON()),
    },
  });
  console.log(`[DEMO] Da gui card acc ${detail.publicCode} vao kenh ${channelId} (msg ${msg.id})`);
}

main().catch((err) => {
  console.error('[DEMO] Loi:', err.rawError ? JSON.stringify(err.rawError) : err.message);
  process.exit(1);
});
