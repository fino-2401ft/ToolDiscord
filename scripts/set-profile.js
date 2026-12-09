// Doi ten + avatar bot (chay 1 lan): npm run set-profile
// Discord gioi han doi ten bot ~2 lan / gio.

require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { REST, Routes } = require('discord.js');

const BOT_NAME = process.env.BOT_NAME || 'Quốc Anh - Bot';
const AVATAR = path.resolve(__dirname, '..', 'assets', 'avatar.png');

async function main() {
  const token = (process.env.DISCORD_TOKEN || '').trim();
  if (!token) throw new Error('Thieu DISCORD_TOKEN trong .env');

  const rest = new REST({ version: '10' }).setToken(token);
  const body = { username: BOT_NAME };
  if (fs.existsSync(AVATAR)) {
    body.avatar = `data:image/png;base64,${fs.readFileSync(AVATAR).toString('base64')}`;
  }

  const me = await rest.patch(Routes.user(), { body });
  console.log(`[PROFILE] Bot gio la: ${me.username}${body.avatar ? ' (da doi avatar)' : ''}`);
}

main().catch((err) => {
  console.error('[PROFILE] Loi:', err.rawError ? JSON.stringify(err.rawError) : err.message);
  process.exit(1);
});
