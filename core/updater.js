const REPO = 'elistratovalexey/PROJECT';
function cmp(a, b) {
  const pa = String(a || '0').replace(/^v/i, '').split('.').map((x) => parseInt(x, 10) || 0);
  const pb = String(b || '0').replace(/^v/i, '').split('.').map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < 3; i++) { if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0); }
  return 0;
}
async function check(current) {
  const r = await fetch('https://api.github.com/repos/' + REPO + '/releases/latest',
    { headers: { 'User-Agent': 'ProjectManager', Accept: 'application/vnd.github+json' } });
  if (!r.ok) throw new Error('GitHub недоступен: HTTP ' + r.status);
  const rel = await r.json();
  const version = String(rel.tag_name || '').replace(/^v/i, '');
  const assets = (rel.assets || []).map((a) => ({ name: a.name, url: a.browser_download_url, size: a.size }));
  return { version, current: current, has_update: cmp(version, current) > 0,
           notes: (rel.body || '').slice(0, 1200), published: rel.published_at || '',
           url: rel.html_url || '', assets };
}
function pickAsset(assets, platform) {
  const pats = platform === 'win32' ? [/setup.*\.exe$/i, /\.exe$/i]
    : platform === 'android' ? [/\.apk$/i]
    : [/\.deb$/i, /\.appimage$/i];
  for (const p of pats) { const a = (assets || []).find((x) => p.test(x.name)); if (a) return a; }
  return null;
}
module.exports = { check, pickAsset, cmp, REPO };
