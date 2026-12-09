// Xoa card trung: moi ma acc chi giu 1 card (card dang duoc theo doi trong data/web-posted.json,
// neu khong co thi giu card cu nhat). Chay: node scripts/dedupe-cards.js
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { Client, GatewayIntentBits } = require('discord.js');
const { codeFromComponents, extractAccCode } = require('../src/cards');

const CHANNELS = [
  process.env.CHANNEL_VIP_ID, process.env.CHANNEL_NGON_ID, process.env.CHANNEL_GIA_RE_ID,
  '1519723897539395636', '1519726284802887891', '1519726311503958270',
].filter(Boolean);
const statePath = path.join(__dirname, '..', 'data', 'web-posted.json');

(async () => {
  const state = JSON.parse(fs.readFileSync(statePath, 'utf8'));
  const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages] });
  await client.login(process.env.DISCORD_TOKEN);
  await new Promise((r) => client.once('ready', r));
  const byCode = new Map();
  for (const id of [...new Set(CHANNELS)]) {
    const ch = await client.channels.fetch(id).catch(() => null);
    if (!ch?.messages) continue;
    const msgs = await ch.messages.fetch({ limit: 100 });
    for (const m of msgs.values()) {
      if (m.author.id !== client.user.id) continue;
      const code = codeFromComponents(m) || extractAccCode(m.content || m.embeds?.[0]?.title || '');
      if (!code) continue;
      if (!byCode.has(String(code))) byCode.set(String(code), []);
      byCode.get(String(code)).push(m);
    }
  }
  let removed = 0;
  for (const [code, msgs] of byCode) {
    if (msgs.length < 2) continue;
    const tracked = state.posted[code]?.messageId;
    msgs.sort((a, b) => a.createdTimestamp - b.createdTimestamp);
    const keep = msgs.find((m) => m.id === tracked) || msgs[0];
    for (const m of msgs) {
      if (m.id === keep.id) continue;
      await m.delete();
      removed += 1;
      console.log(`Xoa card trung acc ${code} (${m.id}), giu ${keep.id}`);
    }
  }
  console.log(`Xong: xoa ${removed} card trung.`);
  client.destroy();
})().catch((e) => { console.error(e); process.exit(1); });
