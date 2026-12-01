// Test für „Fehler melden" (api/report.js + Dialog in index.html).
// 1. Backend: Handler mit gefälschtem fetch — legt Datei + Issue an, bremst, ohne Token 503.
// 2. App: Fall mit ⚠ abspielen, „Melden?" klicken, Report abfangen. Der Report muss sich
//    selbst wieder als Replay-Fall abspielen lassen und dieselben Meldungen erzeugen —
//    sonst taugt er nicht zum Nachstellen.

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { TESTS, ROOT, starteServer, starteBrowser, oeffneApp, fuehreAus, pruefe } from './lib/harness.mjs';

const rot = [];
const ok = (bed, text) => { if (!bed) rot.push(text); };

// ── 1. Backend ──────────────────────────────────────────────────────────────
const { default: handler } = await import(join(ROOT, 'api/report.js'));
const aufrufe = [];
globalThis.fetch = async (url, opt) => {
  aufrufe.push({ url, method: opt.method, body: JSON.parse(opt.body) });
  return new Response(JSON.stringify({ number: 42 }), { status: 201 });
};
const rufe = async (body, ip = '1.2.3.4') => {
  let status = 200, json = null;
  const res = { status(c) { status = c; return res; }, json(o) { json = o; return res; }, end() { return res; } };
  await handler({ method: 'POST', body, headers: { 'x-forwarded-for': ip } }, res);
  return { status, json };
};
const beispiel = { frage: 'mach es', modell: 'geminiflashlite35', dateien: { 'a.html': '<p>x</p>' },
  antworten: [{ text: '<<<<<<< SEARCH\nx\n=======\ny\n>>>>>>> REPLACE' }],
  gemeldet: { beschreibung: 'geht nicht', meldungen: ['⚠ Konnte nicht automatisch angewendet werden'] } };

delete process.env.GITHUB_REPORT_TOKEN;
ok((await rufe({ fall: beispiel })).status === 503, 'Backend: ohne Token nicht 503');
process.env.GITHUB_REPORT_TOKEN = 'test';
process.env.GITHUB_REPORT_REPO = 'x/privat';
const r1 = await rufe({ fall: beispiel });
ok(r1.status === 200 && r1.json?.nummer === 42, `Backend: Antwort ${JSON.stringify(r1)}`);
ok(aufrufe[0]?.method === 'PUT' && /repos\/x\/privat\/contents\/reports\/.+\.json$/.test(aufrufe[0].url), 'Backend: keine Datei abgelegt');
ok(JSON.parse(Buffer.from(aufrufe[0]?.body.content || '', 'base64').toString()).frage === 'mach es', 'Backend: Datei ist nicht der Fall');
ok(aufrufe[1]?.url.endsWith('/issues') && aufrufe[1].body.title.includes('geht nicht'), 'Backend: kein Issue');
ok(!aufrufe[1]?.body.body.includes('```\n<<<<<<< SEARCH\nx\n=======\ny\n>>>>>>> REPLACE\n```\n```'), 'Backend: Fence im Issue kaputt');
ok((await rufe({ fall: { dateien: {} } })).status === 400, 'Backend: unvollständiger Report nicht abgelehnt');
for (let i = 0; i < 4; i++) await rufe({ fall: beispiel }, '9.9.9.9');
ok((await rufe({ fall: beispiel }, '9.9.9.9')).status === 200, 'Backend: 5. Meldung pro Minute schon gebremst');
ok((await rufe({ fall: beispiel }, '9.9.9.9')).status === 429, 'Backend: 6. Meldung pro Minute nicht gebremst');
console.log(`Backend: ${rot.length ? 'ROT' : 'grün'}`);

// ── 2. App ──────────────────────────────────────────────────────────────────
const fall = JSON.parse(await readFile(join(TESTS, 'faelle/12-erfundener-suchtext.json'), 'utf8'));
const server = await starteServer();
const browser = await starteBrowser();
const page = await oeffneApp(browser, server, { fake: true });
let gesendet = null;
await page.route('**/api/report', async route => {
  gesendet = JSON.parse(route.request().postData()).fall;
  await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, nummer: 7 }) });
});
try {
  const erg = await fuehreAus(page, fall);
  const vorher = erg.nachrichten.filter(n => n.art === 'system').map(n => n.text.replace(/\s*Melden\?\s*$/, ''));
  ok(vorher.some(t => t.startsWith('⚠')), 'App: Fall 12 erzeugt keine ⚠-Meldung');
  await page.click('.meldelink');
  await page.fill('#report-box textarea', 'Code landet im Chat');
  await page.click('#report-box .senden');
  await page.waitForSelector('#report-overlay', { state: 'detached', timeout: 5000 });
  const chat = await page.evaluate(() => agents.get(activeAgentId).messagesEl.textContent);
  ok(chat.includes('gemeldet (#7)'), 'App: keine Bestätigung im Chat');
  ok(gesendet?.gemeldet?.beschreibung === 'Code landet im Chat', 'App: Beschreibung fehlt im Report');
  ok(JSON.stringify(gesendet?.dateien) === JSON.stringify(fall.dateien), 'App: Projekt-vorher stimmt nicht');
  ok(gesendet?.frage === fall.frage && gesendet?.antworten?.[0]?.text === fall.antworten[0].text, 'App: Frage/Antwort stimmen nicht');
  ok(gesendet?.gemeldet?.meldungen?.join('|') === vorher.join('|'), `App: Meldungen im Report ${JSON.stringify(gesendet?.gemeldet?.meldungen)}`);

  // Der Report als Replay-Fall: gleiche Meldungen, keine App-Fehler
  const nochmal = await fuehreAus(page, gesendet);
  const wieder = nochmal.nachrichten.filter(n => n.art === 'system').map(n => n.text.replace(/\s*Melden\?\s*$/, ''));
  ok(wieder.join('|') === vorher.join('|'), `App: Replay des Reports weicht ab: ${JSON.stringify(wieder)}`);
  const appFehler = pruefe({ ...gesendet, erwartet: { keinCodeImChat: false } }, nochmal, page.konsolenFehler).filter(f => f.art === 'app');
  ok(!appFehler.length, 'App: Replay des Reports verletzt Invarianten: ' + appFehler.map(f => f.text).join('; '));

  // Ohne vorige Frage: Hinweis statt Dialog
  await page.evaluate(() => { agents.get(activeAgentId).letzterLauf = null; });
  await page.click('#report-btn');
  ok(!(await page.$('#report-overlay')), 'App: Dialog ohne vorige Frage geöffnet');
} finally {
  await browser.close();
  server.close();
}

if (rot.length) { console.log('\nReport-Test ROT:\n  ' + rot.join('\n  ')); process.exit(1); }
console.log('Report: grün');
