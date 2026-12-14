// ============================================================
// settings.js — Settings screen
// ============================================================

import { db, getSetting, signOut } from '../supabase.js';
import { siteFooter } from '../components/footer.js';

export async function renderSettings() {
  const app = document.getElementById('app');

  app.innerHTML = `
    <div class="screen-header">
      <span class="screen-title">Settings</span>
    </div>

    <!-- Account -->
    <div class="section-label">ACCOUNT</div>
    <div class="card" style="margin:0 16px 10px;">
      <div style="font-size:12px;color:var(--muted);margin-bottom:4px;">Signed in as</div>
      <div id="user-email" style="font-weight:700;font-size:14px;margin-bottom:12px;">Loading...</div>
      <button class="btn btn-secondary" id="btn-signout">Sign out</button>
    </div>

    <!-- Data -->
    <div class="section-label">DATA</div>
    <div class="card" style="margin:0 16px 10px;">
      <div style="font-weight:700;font-size:13px;margin-bottom:4px;">Export library</div>
      <div style="font-size:12px;color:var(--muted);margin-bottom:12px;">Download a full JSON backup of your library, episode progress, and watch sessions.</div>
      <button class="btn btn-secondary" id="btn-export">Export JSON</button>
    </div>

    <div class="card" style="margin:0 16px 10px;">
      <div style="font-weight:700;font-size:13px;margin-bottom:4px;">Import library</div>
      <div style="font-size:12px;color:var(--muted);margin-bottom:12px;">Restore from a previously exported JSON file.</div>
      <input type="file" id="import-file" accept=".json" style="display:none;" />
      <button class="btn btn-secondary" id="btn-import">Import JSON</button>
    </div>

    <!-- API -->
    <div class="section-label">API</div>
    <div class="card" style="margin:0 16px 10px;">
      <div style="font-weight:700;font-size:13px;margin-bottom:8px;">TMDB Read Access Token</div>
      <div id="tmdb-display" style="font-size:11px;color:var(--muted);font-family:monospace;word-break:break-all;">Loading...</div>
    </div>

    <!-- About -->
    <div class="section-label">ABOUT</div>
    <div class="card" style="margin:0 16px 10px;">
      <div style="font-size:13px;line-height:1.8;color:var(--muted);">
        <div><strong style="color:var(--text);">iseentit</strong></div>
        <div>Personal TV &amp; movie tracker</div>
        <div>Data from TMDB · Hosted on GitHub Pages</div>
        <div style="margin-top:8px;"><a href="https://github.com/misoverstood/iseentit" target="_blank" style="color:var(--accent);">github.com/misoverstood/iseentit</a></div>
      </div>
    </div>

    <!-- Danger zone -->
    <div class="section-label">DANGER ZONE</div>
    <div class="card" style="margin:0 16px 24px;border-color:#e0555540;">
      <div style="font-weight:700;font-size:13px;margin-bottom:4px;color:#e05;">Clear all data</div>
      <div style="font-size:12px;color:var(--muted);margin-bottom:12px;">Permanently deletes your entire library. Cannot be undone.</div>
      <button class="btn" id="btn-clear" style="background:#e0555520;color:#e05;border:1px solid #e0555540;">Clear everything</button>
    </div>

    ${siteFooter()}
  `;

  // Load user email
  const { data: userData } = await db.auth.getUser();
  document.getElementById('user-email').textContent = userData?.user?.email ?? 'Unknown';

  // Load TMDB token (masked)
  const token = await getSetting('tmdb_token');
  document.getElementById('tmdb-display').textContent = token
    ? token.slice(0, 24) + '…' + token.slice(-8)
    : 'Not set';

  // Sign out
  document.getElementById('btn-signout').addEventListener('click', async () => {
    await signOut();
    window.location.hash = '';
    window.location.reload();
  });

  // Read an entire table in pages.
  //
  // PostgREST caps a single response at the project's max-rows setting (1000
  // by default), so a plain .select('*') would quietly truncate a backup once
  // a table outgrows that. Ordering by id keeps the pages stable.
  const PAGE = 500;
  async function fetchAll(table) {
    // Ask the server how many rows there should be first, then check what we
    // actually read against it. A stale cached copy of this screen running the
    // old unpaginated code silently produced a 1,000 row "backup" once, so a
    // short read must fail loudly rather than download.
    const { count, error: countError } = await db.from(table)
      .select('*', { count: 'exact', head: true });
    if (countError) throw new Error(`${table} count: ${countError.message}`);

    const rows = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await db.from(table)
        .select('*')
        .order('id', { ascending: true })
        .range(from, from + PAGE - 1);
      if (error) throw new Error(`${table}: ${error.message}`);
      rows.push(...(data ?? []));
      if (!data || data.length < PAGE) break;
    }

    if (rows.length !== count) {
      throw new Error(`${table}: read ${rows.length} rows but the table holds ${count}`);
    }
    return rows;
  }

  // Export
  document.getElementById('btn-export').addEventListener('click', async () => {
    const btn = document.getElementById('btn-export');
    btn.textContent = 'Exporting…';
    try {
      // Supabase resolves with { data, error } rather than throwing, so every
      // read is checked. A failed query must never produce a file that looks
      // like a complete backup.
      const [titles, episode_progress, watch_sessions] = await Promise.all([
        fetchAll('titles'),
        fetchAll('episode_progress'),
        fetchAll('watch_sessions'),
      ]);
      const payload = {
        exported_at: new Date().toISOString(),
        version: 1,
        titles,
        episode_progress,
        watch_sessions,
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      // Local date, not toISOString(). East of UTC-0 an evening export would
      // otherwise be stamped with tomorrow's date and look like a newer file.
      const d = new Date();
      const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      a.download = `iseentit_backup_${stamp}.json`;
      a.click();
      URL.revokeObjectURL(url);
      btn.textContent = `Exported ${titles.length} titles, ${watch_sessions.length} sessions`;
      setTimeout(() => { btn.textContent = 'Export JSON'; }, 4000);
    } catch (e) {
      btn.textContent = 'Export failed';
      console.error(e);
      alert(`Export failed, so no backup file was written.\n\n${e.message}`);
    }
  });

  // Import
  document.getElementById('btn-import').addEventListener('click', () => {
    document.getElementById('import-file').click();
  });

  document.getElementById('import-file').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const btn = document.getElementById('btn-import');
    btn.textContent = 'Importing…';
    try {
      const payload = JSON.parse(await file.text());

      if (payload.titles?.length) {
        const { error } = await db.from('titles')
          .upsert(payload.titles, { onConflict: 'tmdb_id,media_type' });
        if (error) throw new Error(`titles: ${error.message}`);
      }
      if (payload.episode_progress?.length) {
        const { error } = await db.from('episode_progress')
          .upsert(payload.episode_progress, { onConflict: 'title_id,season_number,episode_number' });
        if (error) throw new Error(`episode_progress: ${error.message}`);
      }
      if (payload.watch_sessions?.length) {
        const { error } = await db.from('watch_sessions').insert(payload.watch_sessions);
        if (error) throw new Error(`watch_sessions: ${error.message}`);
      }
      btn.textContent = `Imported ${payload.titles?.length ?? 0} titles`;
    } catch (err) {
      btn.textContent = 'Import failed';
      console.error(err);
      alert(`Import failed. Rows written before the error are still there.\n\n${err.message}`);
    } finally {
      // Let the same file be picked again without reloading the screen.
      e.target.value = '';
    }
  });

  // Clear all
  document.getElementById('btn-clear').addEventListener('click', async () => {
    if (!confirm('Delete your entire library? This cannot be undone.')) return;
    if (!confirm('Are you sure? All titles, episodes, and watch history will be gone.')) return;
    const btn = document.getElementById('btn-clear');
    btn.textContent = 'Clearing…';
    const NIL = '00000000-0000-0000-0000-000000000000';
    try {
      // Children first, then parents. Each delete is checked so a refusal
      // cannot be reported as a successful wipe.
      for (const table of ['watch_sessions', 'episode_progress', 'titles']) {
        const { error } = await db.from(table).delete().neq('id', NIL);
        if (error) throw new Error(`${table}: ${error.message}`);
      }
      btn.textContent = 'Cleared';
    } catch (err) {
      btn.textContent = 'Clear failed';
      console.error(err);
      alert(`Clear failed, and your library may be partly deleted.\n\n${err.message}`);
    }
  });
}