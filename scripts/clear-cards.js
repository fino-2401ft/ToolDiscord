// Xoa TOAN BO card acc cua bot tren Discord (3 kenh ban + kenh lenh rieng).
//   npm run clear-cards            -> chi liet ke (khong xoa)
//   npm run clear-cards -- --yes   -> xoa that
// Sau khi xoa: danh dau cac ma trong data/web-posted.json la "cleared" — bot KHONG tu dang lai,
// chi dang lai khi admin bam Luu acc tren web (hoac nhan vien go dangweb <ma>).
// Chay khi bot dang TAT.

const fs = require('fs');
const path = require('path');
const { REST, Routes } = require('discord.js');
const config = require('../src/config');
const { extractAccCode, codeFromComponents } = require('../src/cards');

const doDelete = process.argv.includes('--yes');
const STATE_FILE = path.resolve(__dirname, '..', 'data', 'web-posted.json');

/** Ma acc tu tin (REST tra ve JSON tho: custom_id / url). */
function codeOf(m) {
  const comps = (m.components || []).map((row) => ({
    components: (row.components || []).map((c) => ({ customId: c.custom_id, url: c.url })),
  }));
  return codeFromComponents({ components: comps }) || extractAccCode({ content: m.content, embeds: m.embeds, components: [] });
}

async function main() {
  const rest = new REST({ version: '10' }).setToken(config.discordToken);
  const me = await rest.get(Routes.user());
  const channels = [
    ...new Set(
      [...config.buyChannelIds, config.channelAccVip, config.channelAccNgon, config.channelAccGiaRe, config.commandChannelId].filter(Boolean)
    ),
  ];

  let found = 0;
  let deleted = 0;
  const codes = new Set();
  for (const ch of channels) {
    let before;
    let scanned = 0;
    const targets = [];
    while (scanned < 1000) {
      const q = new URLSearchParams({ limit: '100' });
      if (before) q.set('before', before);
      const batch = await rest.get(Routes.channelMessages(ch), { query: q });
      if (!batch.length) break;
      scanned += batch.length;
      before = batch[batch.length - 1].id;
      for (const m of batch) {
        if (m.author.id !== me.id) continue;
        const code = codeOf(m);
        // Tin "DEMO" di kem card demo trong kenh lenh cung xoa
        const isDemoNote = /^🧪 \*\*DEMO\*\*/.test(m.content || '');
        if (code || isDemoNote) targets.push({ id: m.id, code });
      }
      if (batch.length < 100) break;
    }
    found += targets.length;
    console.log(`Kenh ${ch}: ${targets.length} tin acc`);
    for (const t of targets) {
      if (t.code) codes.add(String(t.code));
      if (!doDelete) continue;
      try {
        await rest.delete(Routes.channelMessage(ch, t.id));
        deleted += 1;
      } catch (err) {
        console.warn(`  Khong xoa duoc ${t.id}: ${err.message}`);
      }
    }
  }

  if (!doDelete) {
    console.log(`\nTim thay ${found} tin (${codes.size} ma acc). Chay lai voi --yes de xoa.`);
    return;
  }

  // Danh dau "da xoa" — khong tu dang lai cho toi khi admin luu acc tren web
  let state = { seeded: true, posted: {} };
  try {
    state = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
  } catch (_) {
    /* file moi */
  }
  const now = Date.now();
  const all = new Set([...Object.keys(state.posted || {}), ...codes]);
  state.seeded = true;
  state.posted = {};
  for (const code of all) state.posted[code] = { cleared: true, at: now };
  fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), 'utf8');
  console.log(`\nDa xoa ${deleted}/${found} tin. Danh dau ${all.size} ma la "cleared".`);
}

main().catch((err) => {
  console.error('Loi:', err.message);
  process.exit(1);
});
