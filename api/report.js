// Bugreports aus der App → privates GitHub-Repo.
// Der Report ist ein fertiger Replay-Fall (Projekt vorher, Frage, rohe Modellantwort):
// er wird als Datei reports/<id>.json abgelegt, dazu ein Issue mit Zusammenfassung.
// Übernehmen: gh api repos/<repo>/contents/reports/<id>.json --jq .content | base64 -d
//   > tests/faelle/pruefen/<id>.json
//
// Env: GITHUB_REPORT_TOKEN (fine-grained, nur dieses Repo: Contents + Issues read/write)
//      GITHUB_REPORT_REPO  (Standard: simon23-12/lmgcode-reports — MUSS privat sein,
//                           Reports enthalten Schülercode und Chats)

const MAX_BYTES = 900_000;          // Contents-API verkraftet 1 MB pro Datei
const PRO_MINUTE = 5;               // grobe Bremse gegen Spam (pro Instanz, pro IP)
const zuletzt = new Map();          // ip → [zeitstempel]

function gebremst(ip) {
  const jetzt = Date.now();
  const liste = (zuletzt.get(ip) || []).filter(t => jetzt - t < 60_000);
  if (liste.length >= PRO_MINUTE) return true;
  liste.push(jetzt);
  zuletzt.set(ip, liste);
  return false;
}

const kurz = (s, n) => {
  s = String(s ?? '').replace(/\s+/g, ' ').trim();
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
};
// Inhalt aus der App landet in Markdown — Code-Fences darin nicht aufbrechen lassen.
const zitat = s => String(s ?? '').replace(/```/g, 'ˋˋˋ');

export function issueText(id, fall, pfad) {
  const g = fall.gemeldet || {};
  const zeilen = [
    `**Beschreibung:** ${zitat(g.beschreibung) || '_(keine)_'}`,
    '',
    `**Frage:** ${zitat(kurz(fall.frage, 500))}`,
    `**Modell gewählt:** \`${fall.modell}\` · **Versuche:** ${(g.versuche || []).map(v => `\`${v.modell}\` ${v.ergebnis}`).join(' → ') || '–'}`,
    `**Aktive Datei:** \`${fall.aktiv || '–'}\` · **Dateien:** ${Object.keys(fall.dateien || {}).length} · **Verlauf:** ${(fall.verlauf || []).length} Nachrichten`,
  ];
  if ((g.meldungen || []).length) {
    zeilen.push('', '**Meldungen der App:**', ...g.meldungen.map(m => `- ${zitat(kurz(m, 300))}`));
  }
  const antwort = fall.antworten?.[0]?.text;
  if (antwort) {
    zeilen.push('', '<details><summary>Antwort des Modells (roh)</summary>', '', '```', zitat(kurz(antwort, 20000)), '```', '</details>');
  }
  zeilen.push('', `Replay-Fall: \`${pfad}\``, '', '```bash',
    `gh api repos/{owner}/{repo}/contents/${pfad} --jq .content | base64 -d > "tests/faelle/pruefen/${id}.json"`,
    `cd tests && node replay.mjs --pruefen --ausgabe ${id}`, '```');
  return zeilen.join('\n');
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();

  const token = process.env.GITHUB_REPORT_TOKEN;
  const repo = process.env.GITHUB_REPORT_REPO || 'simon23-12/lmgcode-reports';
  if (!token) return res.status(503).json({ error: 'Melden ist gerade nicht eingerichtet.' });

  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unbekannt';
  if (gebremst(ip)) return res.status(429).json({ error: 'Zu viele Meldungen — bitte kurz warten.' });

  const fall = req.body?.fall;
  if (!fall || typeof fall !== 'object' || typeof fall.frage !== 'string') {
    return res.status(400).json({ error: 'Report unvollständig.' });
  }
  const json = JSON.stringify(fall, null, 2);
  if (Buffer.byteLength(json) > MAX_BYTES) return res.status(413).json({ error: 'Report zu groß.' });

  const id = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19) + '-' + Math.random().toString(36).slice(2, 6);
  const pfad = `reports/${id}.json`;
  const gh = (url, method, body) => fetch(`https://api.github.com/repos/${repo}/${url}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'lmgcode-report',
    },
    body: JSON.stringify(body),
  });

  try {
    const datei = await gh(`contents/${pfad}`, 'PUT', {
      message: `Bugreport ${id}`,
      content: Buffer.from(json).toString('base64'),
    });
    if (!datei.ok) throw new Error(`Datei: HTTP ${datei.status} ${kurz(await datei.text(), 200)}`);

    const titel = kurz(fall.gemeldet?.beschreibung || fall.gemeldet?.meldungen?.[0] || fall.frage, 70);
    const issue = await gh('issues', 'POST', {
      title: `Bugreport: ${titel}`,
      body: issueText(id, fall, pfad).slice(0, 60000),
      labels: ['bugreport'],
    });
    if (!issue.ok) throw new Error(`Issue: HTTP ${issue.status} ${kurz(await issue.text(), 200)}`);
    const { number } = await issue.json();
    return res.status(200).json({ ok: true, nummer: number });
  } catch (e) {
    console.error('[report]', e.message);
    return res.status(502).json({ error: 'Melden hat nicht geklappt — bitte später nochmal.' });
  }
}
