// ============================================================
// backup.mjs — verified export of the tables that cannot be rebuilt
//
// Writes exactly the shape Settings → Import JSON expects, so restoring is
// just downloading the file and picking it in the app. No decryption step,
// no tooling, nothing to remember at the moment you most need it to work.
//
// Left out on purpose:
//   metadata_cache — a 7-day TMDB cache that rebuilds itself
//   settings       — holds the TMDB token, and keeping it out means this
//                    file never contains a credential
//
// Every table is read in pages and checked against an exact server-side
// count. A short read throws, so a truncated file is never written: that is
// the failure that produced three months of quarter-sized backups.
// Runs on Node 20+ (native fetch), no dependencies.
// ============================================================

const { SUPABASE_URL, SUPABASE_SERVICE_KEY, OUT = 'backup.json' } = process.env;

for (const [k, v] of Object.entries({ SUPABASE_URL, SUPABASE_SERVICE_KEY })) {
  if (!v) { console.error(`Missing env ${k}`); process.exit(1); }
}

const TABLES = ['titles', 'episode_progress', 'watch_sessions'];
const PAGE = 500;

const headers = { apikey: SUPABASE_SERVICE_KEY, Accept: 'application/json' };
if (SUPABASE_SERVICE_KEY.startsWith('eyJ')) headers.Authorization = `Bearer ${SUPABASE_SERVICE_KEY}`;

async function countRows(table) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${table}?select=id`, {
    headers: { ...headers, Prefer: 'count=exact', Range: '0-0' },
  });
  if (!r.ok && r.status !== 206) throw new Error(`${table} count ${r.status}: ${await r.text()}`);
  const range = r.headers.get('content-range') ?? '';
  const total = Number(range.split('/')[1]);
  if (!Number.isFinite(total)) throw new Error(`${table}: no usable row count in content-range "${range}"`);
  return total;
}

async function fetchAll(table) {
  const rows = [];
  for (let offset = 0; ; offset += PAGE) {
    const url = `${SUPABASE_URL}/rest/v1/${table}?select=*&order=id.asc&limit=${PAGE}&offset=${offset}`;
    const r = await fetch(url, { headers });
    if (!r.ok) throw new Error(`${table} ${r.status}: ${await r.text()}`);
    const page = await r.json();
    rows.push(...page);
    if (page.length < PAGE) return rows;
  }
}

const payload = { exported_at: new Date().toISOString(), version: 1 };
const summary = [];

for (const table of TABLES) {
  const expected = await countRows(table);
  const rows = await fetchAll(table);
  if (rows.length !== expected) {
    throw new Error(`${table}: read ${rows.length} rows but the table holds ${expected}. Refusing to write a partial backup.`);
  }
  payload[table] = rows;
  summary.push(`${table} ${rows.length}`);
  console.log(`  ${table}: ${rows.length} rows (verified)`);
}

if (!payload.titles.length) {
  throw new Error('titles came back empty. That is a broken read, not an empty library.');
}

const { writeFileSync, statSync } = await import('node:fs');
writeFileSync(OUT, JSON.stringify(payload, null, 2));
const kb = Math.round(statSync(OUT).size / 1024);

console.log(`Wrote ${OUT} (${kb} KB): ${summary.join(' · ')}`);

// Picked up by the workflow for the commit message.
if (process.env.GITHUB_OUTPUT) {
  const { appendFileSync } = await import('node:fs');
  appendFileSync(process.env.GITHUB_OUTPUT, `summary=${summary.join(' · ')}\n`);
}
