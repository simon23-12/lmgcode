# LMG Code

**Type:** HTML, JS, CSS  
**Purpose:** Browser-basierter Coding-Assistent für Informatikschüler (Klassen 5–13) am Leibniz-Montessori-Gymnasium Düsseldorf — ähnlich wie Claude Code / VS Code im Browser.  
**URL:** https://lmgcode.vercel.app  
**Vercel-Projekt:** simons-projects-56ea3d55/lmgcode

## Dateistruktur

```
LMG Code/
├── models.json           # EINZIGE QUELLE DER WAHRHEIT für alle KI-Modelle
├── index.html            # Komplette App — CSS + JS inline (single-file)
├── vercel.json           # maxDuration 300s + CSP-Header für Monaco-Worker
├── about.html            # About-Seite (Tech Stack, Kurzbefehle, Datenschutz)
├── api/
│   ├── chat.js           # Vercel Serverless → OpenRouter + Google AI Studio (ESM)
│   ├── run.js            # Code-Execution via Wandbox (C, C++, C#, TypeScript, Ruby)
│   ├── jdoodle.js        # Java/Go/Rust/Haskell-Execution via onlinecompiler.io
│   ├── report.js         # „Fehler melden" → Datei + Issue im privaten Repo lmgcode-reports
│   ├── teavm-proxy.js    # (veraltet, nicht mehr genutzt)
│   └── package.json      # { "@google/generative-ai": "^0.21.0" }
├── scripts/
│   ├── update-models.mjs # Modelle gegen Provider-Kataloge prüfen/reparieren (--apply)
│   ├── sync-models.mjs   # models.json → generierte Blöcke in allen Dateien
│   ├── sanity.mjs        # 1-Token-Live-Test aller Modelle (CLI)
│   └── lib/config.mjs    # models.json laden, Ketten ableiten, .env.local lesen
├── tests/
│   ├── report.mjs        # Test für „Fehler melden" (Backend + Dialog + Report als Replay-Fall)
│   ├── replay.mjs        # Replay-Harness: gespeicherte Modellantworten durch die echte Pipeline
│   ├── sammler.mjs       # holt echte Antworten aller Modelle und legt sie als Fälle ab
│   ├── sammler/aufgaben.mjs  # Aufgabenkatalog des Sammlers (Projekt, Frage, lockere Erwartung)
│   ├── lib/harness.mjs   # gemeinsamer Kern: Server, Browser, fuehreAus(), pruefe()
│   ├── faelle/*.json     # handgeschriebene Fälle (Projekt vorher, Frage, Antwort(en), Erwartung)
│   ├── faelle/gesammelt/ # echte Antworten, live + Replay grün — Teil von npm test
│   ├── faelle/pruefen/   # echte Antworten mit Befund — von Hand klären, nicht in npm test
│   └── package.json      # nur playwright (devDependency) — nicht im Root, nicht deployt (.vercelignore)
└── Logo LMG Code.jpg     # App-Logo (wird im Header angezeigt)
```

## Tech Stack

- **Frontend:** Vanilla HTML/CSS/JS, keine Frameworks, kein Build-Step
- **Editor:** Monaco Editor 0.47.0 via jsDelivr CDN (AMD-Loader)
- **ZIP-Entpacken:** fflate 0.8.2 via CDN
- **Markdown-Rendering:** marked.js 12.0.0 via CDN (nur Bot-Antworten)
- **Icons:** Font Awesome 6.5.0 via CDN
- **Backend:** Vercel Serverless Functions (Node.js, ESM)
<!-- models:models -->
- **AI-Modelle:** Zehn Modelle, User wählt im Dropdown — **Standard: Gemini 3.5 Flash Lite**:
  - **Gemini 3.5 Flash Lite** (Standard): `gemini-3.5-flash-lite` via Google AI Studio
  - **Gemini 3.1 Flash Lite**: `gemini-3.1-flash-lite` via Google AI Studio
  - **Gemini 3.6 Flash**: `gemini-3.6-flash` via Google AI Studio
  - **Gemini 4 Hydrogen**: `gemini-4-hydrogen` via Google AI Studio
  - **Nemotron 3 Ultra**: `nvidia/nemotron-3-ultra-550b-a55b:free` via OpenRouter
  - **Nemotron 3.5 Super**: `nvidia/nemotron-3.5-super-vl:free` via OpenRouter
  - **Gemma 4 31B**: `gemma-4-31b-it` via Google AI Studio
  - **Qwen3.8-27B**: `qwen/qwen3.8-27b` via Groq
  - **GPT-OSS 120B**: `openai/gpt-oss-120b` via Groq
  - **Free Models Router**: `openrouter/free` via OpenRouter
<!-- /models:models -->
- **Code-Execution:** Pyodide (Python + TigerJython `.tj`, WASM im Browser) · Wandbox API (C, C++, C#, TypeScript, Ruby, Swift) · onlinecompiler.io (Java/BlueJ, Go, Rust, Haskell)
- **Environment Variables:** `OPENROUTER_API_KEY`, `GOOGLE_GENERATIVE_AI_API_KEY`, `GROQ_API_KEY`, `ONLINECOMPILER_API_KEY`, `GITHUB_REPORT_TOKEN` (optional `GITHUB_REPORT_REPO`)

## Layout

Drei-Spalten-Grid (`220px | 1fr | 340px`), vollständig im Viewport (`100dvh`):

```
┌─────────────┬──────────────────────────────┬──────────────────┐
│  Dateibaum  │       Monaco Editor          │   Chat-Panel     │
│   220px     │         flex: 1              │    340px         │
│  [Ordner]   │  [Tabs ──────────────────]   │  [Verlauf]       │
│  [ZIP]      │                              │  [Eingabe+Send]  │
└─────────────┴──────────────────────────────┴──────────────────┘
```

## Architektur

### Virtual File System (vfs)
Alle Dateien leben nur im Browser-Memory (kein localStorage, kein Backend):
```js
vfs[path] = { content, language, model }
// model = Monaco ITextModel — wird einmal erstellt, nie neu erstellt beim Tab-Wechsel
```

### Kontext-Strategie
Nur **geöffnete Tabs** werden als Kontext ans Modell geschickt — nicht alle Dateien im Baum. Ein Badge im Chat-Header zeigt wie viele Dateien im Kontext sind. Max. 150.000 Zeichen pro Datei und 300.000 insgesamt, aktive Datei zuerst (bis 2026-12-03: 60.000/200.000 — siehe unten, „Abgeschnittene Datei"). Wird gekürzt, sagt der Prompt dem Modell, wie viel fehlt und dass es dort nichts ändern soll.

Daraus folgt zweierlei, was beim GitHub-Import lange falsch war:

- **Der Import öffnet alle geholten Dateien** (max. 8), sortiert nach `rang()` in `importGithubRepo()`: `index.html` zuerst, dann HTML, Quellcode, README, Punkt-Verzeichnisse zuletzt. Vorher wurde nur `filesToFetch[0]` in Baumreihenfolge geöffnet — bei einem Repo mit `.github/workflows` war das die CI-Datei, und der Assistent sah vom eigentlichen Projekt **nichts**.
- **SEARCH/REPLACE wird Block für Block verteilt** (`applySRProjekt()`), nicht die ganze Antwort gegen eine Datei. Ziel je Block: der genannte Dateiname (Fence ```` ```script.js ````, Zusatz hinter `SEARCH`, Zeile davor wie `**style.css**` / ``In `script.js`:``; Folgeblöcke erben ihn) → die beim Senden aktive Datei → die *eine* andere Datei, in der der Text steht. Passt er in mehrere, wird **nicht geraten**. Monaco-Modelle entstehen erst beim Öffnen (`switchTab`), deshalb darf die Suche nicht auf `vfs[p].model` filtern.

  Vorher (gemessen 2026-10-14, 38 echte Antworten von 8 Modellen): Bei Änderungen über HTML+CSS+JS kam nur die erste Datei an (3 von 4 Fällen), bei „Seite anlegen und verlinken" fehlte die neue Datei immer (4 von 4 — Codeblöcke mit Dateinamen wurden verworfen, sobald SEARCH/REPLACE dabei war), und ein SEARCH/REPLACE im Fence ```` ```style.css ```` bei aktiver `script.js` landete im Chat und **leerte** dabei `style.css` (Streaming hielt sie für eine neue Datei mit Basis `''`). Diese Fälle sind das, was im Unterricht als „Code landet im Chat" auffiel.

  Was jetzt noch im Chat landet, lässt sich wirklich nicht anwenden: erfundener Suchtext, abgeschnittene Antwort, mehrdeutiger Treffer. `applyOneBlock()` versucht als letzte Stufe Groß/klein, Anführungszeichen und Leerraum zu ignorieren (nur bei eindeutigem Treffer) — das fängt `'Yellow'` statt `'yellow'` ab.

  **Ausschnitt statt ganzer Datei:** Modelle schicken für „füge einen roten Reset-Button hinzu" gern nur die neue Regel `#reset { … }` in einem ```` ```style.css ````-Block. `partialOverwriteGuard()` wertet einen Block deshalb auch dann als Ausschnitt, wenn er kürzer ist **und** weniger als 30 % der alten Zeilen enthält (die 50-%-Schwelle allein ließ das bei kleinen Dateien durch → Datei überschrieben). `bringeFragmentUnter()` ersetzt dann einen Block mit gleicher erster Zeile oder hängt bei CSS/JS an — bei JS nur, wenn kein vorhandener Name neu deklariert wird. Sonst bleibt die Datei unangetastet.

  Weitere Muster aus der Live-Runde (2026-10-15): GPT-OSS sucht mit `SEARCH` nur `}`, um eine CSS-Regel anzuhängen — passt in `.css` und `.js`; bei Mehrdeutigkeit entscheidet `codeArt()` des Ersatztextes. Qwen vergisst das schließende ``` nach dem ersten Block; ein neuer Fence-Öffner mit Bezeichner beendet ihn deshalb (`sammleCodeBloecke()`). North schickt für `index.html` nur `<body>…</body>` — HTML ohne `<!DOCTYPE>`/`<html>` gegen eine ganze Seite gilt als Ausschnitt, und eindeutige Strukturelemente (`body`, `head`, `main`, `header`, `footer`, `nav`) sind in `anchorFragment()` Anker.

  **Abgerissener Stream (2026-11-19):** Der Rest des „Code im Chat"-Problems bei Gemini kam nicht aus dem Parser — 28 echte Gemini-Antworten (Flash Lite, 3.6 Flash; kleine und 190-Zeilen-Projekte, Folgefragen, neue Seiten) landeten alle korrekt in der Datei. Er kam aus `api/chat.js`: Bricht Googles Stream mittendrin ab (`Failed to parse stream`), lässt das SDK zusätzlich `result.response` scheitern; unbehandelt killte das den Prozess. Der Browser bekam eine Antwort ohne `[DONE]`, nahm sie als fertig, wendete den ersten Block an (halbe Änderung) und zeigte den Code des offenen Blocks als „Prosa" im Chat. Jetzt: `result.response.catch()` im Backend, Google-Fehler sind nur bei 400/401/403/404 fatal (`googleFehlerIstFatal()`), HTTP 500/502/504 sind im Frontend retryable, ein Stream ohne `[DONE]` mit offenem SEARCH-Block (`hatOffenenSRBlock()`) geht ans nächste Modell, und zwischen den Kettengliedern bzw. ohne Ergebnis wird die Live-Änderung zurückgerollt.

  **Dateiname mit Leerzeichen + Verlauf (2026-11-26, Gemini 3.5 Flash Lite, Fälle 19–22):** Bei einem Fence wie ```` ```präsnetation claude shannon.html ```` wurde der Bezeichner in Wörter zerlegt und daraus `shannon.html`. Das Ergebnis war eine *neue* Datei mit der ganzen Seite (+460), bei SEARCH/REPLACE sogar eine Änderung an der falschen Datei. Jetzt prüft `vorhandeneDateiIn()` zuerst gegen die vorhandenen Dateien. Danach kam eine Kette von Fehlschlägen: Das Modell hielt seine zurückgenommene bzw. gescheiterte Änderung für angewendet und suchte in jeder neuen Antwort nach dem REPLACE-Text der vorigen. Deshalb kommen Rückgängig und nicht angewendete Blöcke jetzt als `role: 'app'` in den Verlauf („App-Hinweis"), und die Prompt-Regel sagt, dass der SEARCH-Text aus den PROJEKTDATEIEN stammen muss.

  **Alte Fassungen im Verlauf (2026-11-27, Gemini 3.5 Flash Lite, Fall 23):** Nach ~10 Änderungen an derselben Stelle (Foto-Modal) scheiterten drei SEARCH-Blöcke. Der gesuchte Text stand nur noch in früheren Antworten im Verlauf, nicht mehr in der Datei. `verlaufOhneCode()` blendet deshalb Code- und SEARCH/REPLACE-Blöcke alter Antworten im Prompt aus (die Prosa bleibt), und der Prompt sagt, dass der Stand nur unter PROJEKTDATEIEN steht. Ohne die echte Datei aus dem Unterricht ist das die plausibelste Ursache, nicht nachgewiesen.

  **Leerer Codeblock rollt SEARCH/REPLACE zurück (2026-12-01, Gemini 3.5 Flash Lite, Fälle 24–25):** Log zeigte dreimal „✓ 1 Stelle(n) aktualisiert" plus „⚠ übersprungen — nur einen Teil ausgegeben (1 von 352 Zeilen)", die Änderung kam nie an. Ein leerer Fence mit Dateinamen (```` ```datei.html ```` + ```` ``` ````) galt als Datei-Block, `partialOverwriteGuard()` als Teil-Ausgabe, und der Rückfall setzte die Datei auf den Stand **vor** der Antwort — samt gerade angewendetem SEARCH/REPLACE. Jetzt: leere Blöcke zählen nicht, und hat SEARCH/REPLACE die Datei geschrieben, ist dessen Ergebnis die Basis für Verankern und Rückfall. Antwortformat nachgestellt, nicht mitgeschnitten.

  **Falscher Kontext am Ende des SEARCH (2026-12-03, erste echte Bugreports #2/#3, Fälle 26–28):** Gemini schreibt lange SEARCH-Blöcke; der Anfang stimmt exakt, der unveränderte Rest kommt aus dem Gedächtnis (`</main>` statt `</nav>` in der letzten Zeile; ein umformuliertes Skript nach 29 korrekten Zeilen). Neue letzte Stufe `kernErsatz()` in `applyOneBlock()`: Zeilen, die in SEARCH und REPLACE vorn/hinten gleich sind, sind nur Kontext; ersetzt wird der **Kern**, wenn er eindeutig und substanziell (≥ 2 echte Zeilen oder ≥ 20 Zeichen) in der Datei steht. Reine Einfügung: Stelle, an der vorderer und hinterer Kontext direkt aneinander stoßen, mind. 3 echte Zeilen stimmen und die Stelle eindeutig ist. Beide Reports laufen damit durch; bei #3 hat das Modell selbst falsch geplant (übersetzte Kopie einer Kachel eingefügt statt die vorhandene zu übersetzen) — das ist ein Modellfehler, die App wendet nur an, was es geschrieben hat. Die Testfälle sind mit erfundenem Inhalt nachgebaut, weil die Reports Schülerprojekte enthalten (`tests/faelle/pruefen/report-*.json` steht in `.gitignore`).

  **Abgeschnittene Datei im Prompt (2026-12-03, Bugreports #3–#5, Fälle 29–32):** Die eigentliche Ursache der Fehlschläge auf der Katherine-Johnson-Seite: 67.860 Zeichen (jede Überschrift mit `data-*`-Übersetzungen in 12 Sprachen), der Prompt kürzte bei 60.000 — genau vor dem Quiz-Skript. Das Modell sah weder Skript noch Reset-Button noch die „Hidden Figures"-Kachel, erfand das Skript im SEARCH und legte eine zweite Hidden-Figures-Kachel an. Grenze jetzt 150.000/Datei. **Bei sehr großen Dateien zählt das Google-Kontingent von 250K Tokens/Minute** (~70K Zeichen ≈ 20K Tokens pro Anfrage) — bei Engpass springt die Kette auf das andere Flash Lite. Außerdem: Eine komplette HTML-Seite, die eine ganz andere belegte Seite ersetzen soll (#4: „erstelle mir einen Bit Flieger" bei vorhandenem Quiz in `index.html`), wird von `eigeneSeite()` als neue Datei angelegt (Name aus `<title>`) statt im Chat zu landen; und ein kurzer Block ohne Codezeichen (Abschlusssatz in einem offenen ```` ```index.html ````) zählt nicht als Teil-Ausgabe.

  **Vier weitere SEARCH-Muster (2026-12-04, Bugreports #6–#11 + einer ohne Issue, alle Gemini 3.5 Flash Lite, Fälle 33–38):** (1) Endmarker im Git-Konflikt-Stil `>>>>>>> datei.html` statt `>>>>>>> REPLACE` — alle fünf Marker-Regexe akzeptieren jetzt `>>>>>>> ` + beliebigen Text. (2) Gleicher Code, anders umbrochen (`else if` vs. `} else if`) → `ohneLeerraum()` vergleicht ohne jeden Leerraum (eindeutig, ≥ 30 Zeichen). (3) Langer Block, eine Zeile leicht anders (`new BoxGeometry` statt `new THREE.BoxGeometry`) → `fastGleich()`: ≥ 5 Zeilen, erste/letzte exakt, höchstens jede achte abweichend und ≥ 80 % ähnlich, eindeutig. (4) Nur das `<body>`-Tag mit Klassen aus altem Stand → `tagAnker()`: Strukturelement genau einmal vorhanden oder gleiche eindeutige id. Reihenfolge in `applyOneBlock()`: exakt → zeilenweise → locker → ohneLeerraum → kernErsatz → fastGleich → tagAnker. Außerdem: Ist das Ergebnis eines Blocks identisch mit dem Stand vorher (Modell hatte SEARCH/REPLACE vertauscht), meldet die App „nichts geändert" statt ✓ und sagt es dem Modell im Verlauf. Alle 7 echten Reports laufen damit durch; Gegenproben 28 und 37 (mehrdeutig → nicht raten) bleiben grün.

  **Nackter Endmarker (2026-12-04, Bugreport #14, Fall 39):** `>>>>>>>` ohne irgendetwas dahinter beendet jetzt ebenfalls einen Block. **Achtung beim Auswerten von Reports:** Schüler lassen die Seite die ganze Stunde offen; ein Deploy erreicht sie erst nach Neuladen (und Neuladen löscht ungespeicherte Dateien, `vfs` lebt nur im Speicher). #13 und #15 kamen nach dem Deploy und liefen lokal schon durch — sie stammten von einer vorher geladenen Seite. Reports tragen deshalb `gemeldet.seiteGeladen`; mit dem Deploy-Zeitpunkt vergleichen, bevor man einen „neuen" Fehler sucht.

  Test-Rezept: im Browser `window.fetch` für `/api/chat` durch einen Fake-SSE-Stream mit gespeicherten Modellantworten ersetzen und `sendMessage()` aufrufen — so laufen echte Antworten durch die komplette Pipeline inkl. Live-Streaming, ohne Kontingent zu verbrauchen. **Das ist jetzt automatisiert, siehe „Replay-Tests".**

### Fehler melden (`api/report.js`, seit 2026-12-01)

Käfer-Button im Chat-Kopf und „Melden?" an jeder ⚠-Meldung öffnen einen Dialog; gesendet wird erst nach Bestätigung (Schülerdaten, deshalb kein Automatismus). `starteLauf()` schneidet pro Frage mit: Projekt vorher (max. 300.000 Zeichen, offene Tabs zuerst), Verlauf, Modellversuche, rohe Antwort. `baueReportFall()` macht daraus einen **fertigen Replay-Fall** plus `gemeldet` (Beschreibung, Meldungen der App, Versuche, Dateien nachher).

Ziel: privates Repo **`simon23-12/lmgcode-reports`** (darf nie öffentlich werden). Jeder Report = `reports/<id>.json` + Issue mit Label `bugreport`. Token: fine-grained PAT nur für dieses Repo, Rechte *Contents* + *Issues* read/write, in Vercel als `GITHUB_REPORT_TOKEN`. **Läuft ab um den 2027-03-01** (90 Tage, angelegt 2026-12-01, Name `lmgcode-reports`) — danach meldet der Dialog „Melden hat nicht geklappt". Neu anlegen wie gehabt, dann `vercel env rm GITHUB_REPORT_TOKEN production` + `vercel env add GITHUB_REPORT_TOKEN production` (Typ Secret) und neu deployen. Ohne Token antwortet `/api/report` mit 503 und der Dialog sagt „nicht eingerichtet". Spam-Bremse: 5 Meldungen/Minute pro IP und Instanz.

Report übernehmen (Befehl steht auch im Issue):
```bash
gh api repos/simon23-12/lmgcode-reports/contents/reports/<id>.json --jq .content | base64 -d > tests/faelle/pruefen/<id>.json
cd tests && node replay.mjs --pruefen --ausgabe <id>
```
Dann wie beim Sammler: `erwartet` ergänzen, rot sehen, fixen, nach `faelle/` verschieben.

### Replay-Tests (`tests/`)

Vor jedem Deploy, nach jeder Änderung am Parser/Streaming/Backend (`npm test` = `backend.mjs` + `report.mjs` + `replay.mjs`):
```bash
cd "/Users/sim/Documents/LMG Code/tests" && npm test
```
Einmalig vorher `cd tests && npm install`. Nutzt das installierte Google Chrome (headless), fällt sonst auf Playwrights Chromium zurück (`npx playwright install chromium`). Ein Lauf dauert ~5 s, kein `vercel dev` nötig — `replay.mjs` startet einen eigenen statischen Server; jeder echte `/api/*`-Aufruf schlägt absichtlich fehl.

- `npm test -- reset` nur Fälle mit „reset" im Namen · `--ausgabe` zeigt Chat und Endstand aller Dateien bei Rot · `--sichtbar` mit Browserfenster
- **Ein Fall** (`faelle/NN-name.json`): `dateien` (Projekt vorher), `offen`, `aktiv`, `modell`, `frage`, `antworten` (eine pro Kettenglied: `{text, chunk?, pause?, ohneDone?, abbruchNach?, sseFehler?}` oder `{status, error, retryable?}`) und `erwartet` (`dateien.<pfad>.{enthaelt, enthaeltNicht, vorkommen, unveraendert, gleich, fehlt, nichtLeer}`, `requests` = exakte Modellfolge, `keinCodeImChat` (Standard: an), `chatEnthaelt`, `keineNeuenDateien`, `aktiv`).
- Immer geprüft: kein JS-Fehler, `vfs.content` = Monaco-Modell, keine Requests über die hinterlegten Antworten hinaus.
- **Neuer Bug aus dem Unterricht → zuerst als Fall anlegen** (echte Modellantwort reinkopieren), rot sehen, dann fixen. Fälle 01–17 sind die Muster aus diesem Abschnitt, nachgebaut.

- Rote Meldungen sind in **[App]** (Invariante verletzt: Code im Chat, Datei geleert, `<!DOCTYPE>`/`<head>` verloren, `vfs` ≠ Monaco, JS-Fehler — liegt sicher an der App) und Inhalt (Erwartung nicht erfüllt — Modell *oder* App) getrennt.

### Sammler (`tests/sammler.mjs`)

Holt **echte** Antworten: jede Aufgabe aus `sammler/aufgaben.mjs` × jedes Modell, live durch die App und das echte `api/chat.js` (Keys aus `.env.local`, nicht über Vercel). Pro Modell genau ein Versuch, **ohne Fallback-Kette** (`nurDiesesModell`). Die mitgeschnittene Antwort wird als Fall gespeichert und sofort per Replay gegengeprüft:

- live + Replay grün → `faelle/gesammelt/` (ab dann Regressionstest)
- sonst → `faelle/pruefen/` mit `befund` im Fall. Symbol **A** = App-Invariante (Bug!), **M** = Erwartung nicht erfüllt (Modell oder zu strenge Erwartung), **T** = nur live rot, im Replay grün (Timing im Streaming).
- Nicht erreichbare Modelle (429/503/404) werden **nicht** gespeichert, nur gemeldet — daran sieht man nebenbei kaputte Modelle.

```bash
cd tests && node sammler.mjs --trocken                       # zeigt Anzahl Anfragen
cd tests && node sammler.mjs                                  # alles: 7 Aufgaben × 8 Modelle = 56 Anfragen
cd tests && node sammler.mjs --modelle qwen,gemma --aufgaben reset
```

Sperrt sich **Mo–Fr 7:30–15:30** (Unterricht teilt sich das Kontingent), außer mit `--trotzdem`. 4 s Pause zwischen Anfragen (`--pause`). Ein voller Lauf kostet 21 der 1.000 OpenRouter-Anfragen/Tag. Fälle aus `pruefen/` ansehen: `node replay.mjs --pruefen --ausgabe <name>`; ist es ein Modellproblem, Datei löschen; ist es ein App-Bug, fixen und den Fall nach `gesammelt/` verschieben. Erwartungen in `aufgaben.mjs` bewusst locker (Regex) halten, sonst landen gute Antworten in `pruefen/`.

**Erster Lauf (2026-11-20):** North Mini Code ist auf OpenRouter weg (HTTP 404 „no provider serves this model anymore"). Weil `streamOpenRouter()` alles außer 429/503 als fatal markiert, **bricht die Fallback-Kette an North ab**, statt zum nächsten Modell zu gehen — fällt Gemini Flash Lite aus, sehen Schüler eine Fehlermeldung. **Behoben am selben Tag:** 404 und 5xx sind jetzt retryable (vorher stoppten bei OpenRouter/Groq auch 500/502/504 die Kette, 18 von 54 Fehlerklassen falsch), und North wurde durch **Nemotron 3 Ultra** ersetzt — ausgewählt per Sammler gegen Ling 3.2 Flash, Particle-1 und Nemotron 3.5 Lightning (nur Ultra 3/3 erreichbar und grün).

**Erster Fund (2026-11-20):** Kommen letzter Chunk und `[DONE]` im selben Frame an, feuerte der noch ausstehende `requestAnimationFrame` des Live-Streamings *nach* dem finalen Anwenden und schrieb den rohen Ausschnitt zurück — bei North-`<body>`-Antworten blieb von `index.html` nur der Body übrig. `fetchStream()` bricht den Frame jetzt bei jedem Stream-Ende ab (`stoppeLiveUpdate()`). Der Fake-Stream pausiert deshalb standardmäßig nur 2 ms zwischen Chunks — genau dieses Timing deckt den Fehler auf; mit 30 ms war er unsichtbar.

### Prompt-Struktur
```
[System-Instruktion]
[Projektdateien — nur offene Tabs]
[Aktuell sichtbare Datei]
[Gesprächsverlauf — letzte 10 Nachrichten]
[Aktuelle Frage]
```

### Serverless Function (`api/chat.js`)
- Empfängt `{ prompt: string, model: 'qwen' | 'step' | 'nemotron' | 'gemma', stream?: boolean }` — Prompt komplett im Frontend assembliert
- Probiert **genau ein Modell** pro Request — kein interner Fallback-Loop
- **Streaming-Modus** (`stream: true`): antwortet mit `Content-Type: text/event-stream` (SSE), SSE-Response direkt an Client gepipet
- **Non-Streaming-Modus**: antwortet mit `{ text, promptTokens, completionTokens }` oder `{ error, retryable }`
- Input-Limit: 500.000 Zeichen
- 57s AbortController-Timeout für den initialen HTTP-Connect (Streaming-Funktionen: nur bis Headers empfangen)

### Fallback-Strategie (Frontend)
Fallback-Logik liegt im **Frontend** (`FALLBACK_CHAINS` in `index.html`), nicht im Backend. Jeder Retry ist ein neuer HTTP-Request → neue Vercel-Instanz → frische 300 Sekunden.

<!-- models:chains -->
| Gewähltes Modell | Kette |
|---|---|
| Gemini 3.5 Flash Lite (Standard) | Gemini 3.5 Flash Lite → Gemini 3.1 Flash Lite → Nemotron 3 Ultra → Nemotron 3.5 Super → Gemma 4 31B |
| Gemini 3.1 Flash Lite | Gemini 3.1 Flash Lite → Gemini 3.5 Flash Lite → Nemotron 3 Ultra → Nemotron 3.5 Super → Gemma 4 31B |
| Gemini 3.6 Flash | Gemini 3.6 Flash → Gemini 3.1 Flash Lite → Nemotron 3 Ultra → Nemotron 3.5 Super → Gemma 4 31B |
| Gemini 4 Hydrogen | Gemini 4 Hydrogen → Gemini 3.5 Flash Lite → Gemini 3.1 Flash Lite → Nemotron 3 Ultra → Nemotron 3.5 Super |
| Nemotron 3 Ultra | Nemotron 3 Ultra → Gemini 3.5 Flash Lite → Gemini 3.1 Flash Lite → Nemotron 3.5 Super → Gemma 4 31B |
| Nemotron 3.5 Super | Nemotron 3.5 Super → Gemini 3.5 Flash Lite → Gemini 3.1 Flash Lite → Nemotron 3 Ultra → Gemma 4 31B |
| Gemma 4 31B | Gemma 4 31B → Nemotron 3 Ultra → Gemini 3.5 Flash Lite → Gemini 3.1 Flash Lite → Nemotron 3.5 Super |
| Qwen3.8-27B | Qwen3.8-27B → Gemini 3.5 Flash Lite → Gemini 3.1 Flash Lite → Nemotron 3 Ultra → Nemotron 3.5 Super |
| GPT-OSS 120B | GPT-OSS 120B → Gemini 3.5 Flash Lite → Gemini 3.1 Flash Lite → Nemotron 3 Ultra → Nemotron 3.5 Super |
| Free Models Router | Free Models Router → Gemini 3.5 Flash Lite → Gemini 3.1 Flash Lite → Nemotron 3 Ultra → Nemotron 3.5 Super |
<!-- /models:chains -->

Die Fallback-Kette gilt für **beide Modi** (streaming und non-streaming):
- Retryable-Fehler (429, 503, Timeout, Stream ohne `[DONE]` und ohne Content) → nächste Stufe
- Fatale Fehler (nur 400/401/403: Auth, bad request) → sofort stoppen. **404 (Modell weg) und 5xx sind retryable** — `httpFehlerIstFatal()` / `googleFehlerIstFatal()` in `api/chat.js`, abgesichert durch `tests/backend.mjs`

**Regel beim Hinzufügen/Ändern von Modellen:** Nur `models.json` bearbeiten, danach `node scripts/sync-models.mjs`. Die Datei ist die einzige Quelle der Wahrheit; `MODEL_MAP`, `GOOGLE_MODELS`, `FALLBACK_CHAINS`, `SLASH_MODEL_NAMES`, das Dropdown, `api/sanity.js` und die Modell-Listen in `about.html`/`CLAUDE.md`/`README.md` werden daraus generiert (Bereiche zwischen `models:*`-Markern — nicht von Hand editieren).

### Multi-Agent-Modus
Mehrere unabhängige Chat-Agenten können gleichzeitig aktiv sein. Jeder Agent hat seinen eigenen State:

```js
agents: Map<id, {
  id, chatHistory, learnMode, isTyping, sessionTokens, model,
  srStreamBase, srStreamPfad, undoSnapshot, messagesEl  // eigener DOM-Pane
  // undoSnapshot = [{ path, content }] — eine Antwort kann mehrere Dateien ändern
}>
```

- **Plus-Button** im Chat-Header spawnt einen neuen Agenten
- **Agent-Tabs** erscheinen automatisch ab 2 Agenten (×-Button schließt einzelne Agenten, letzter kann nicht geschlossen werden)
- Beim Tab-Wechsel (`switchAgent`) wird Modell-Dropdown und Lernmodus-Toggle auf den jeweiligen Agenten umgeschaltet
- Jeder Agent führt seinen eigenen Fallback-Chain-Durchlauf durch — parallel möglich
- `sendMessage()` und `buildPrompt()` nehmen das `agent`-Objekt als Parameter — kein globaler State mehr für Chat
- `activePane()` liefert den DOM-Pane des aktiven Agenten für `sysMsg`/`sysMsgHtml`

### Streaming-Architektur (`fetchStream` in `index.html`)
Live-Modus ist **immer aktiv** (`liveMode = true`). Code erscheint token-by-token im Monaco-Editor.

- `fetchStream(prompt, modelKey, onStreamStart, onSRDetected, agent)` — versucht genau ein Modell
  - Schlägt fehl **vor** Stream-Start (429, Timeout auf Connect): gibt `{ error, retryable }` zurück, `onStreamStart` wird **nicht** aufgerufen → Typing-Indikator bleibt, nächstes Modell wird versucht
  - Stream startet erfolgreich: ruft `onStreamStart()` auf (Typing-Indikator weg), streamt Chunks
  - **Zweiphasiges Timeout-Modell:**
    - **Phase 1 — Connect:** 57s AbortController bis HTTP-Response-Headers (löst bei Streaming fast sofort auf, da Backend `res.flushHeaders()` sofort sendet)
    - **Phase 2 — First-Token:** 60s Timer startet nach `onStreamStart()`. Kommt kein Token → `controller.abort()` → `{ error, retryable: true }` → Fallback. Kommt erster Token → Timer gelöscht → Stream läuft bis zu Vercels 300s Hard-Limit
  - Monaco-Update via `requestAnimationFrame` (throttled) — `extractStreamingCode()` parst offene/geschlossene Codeblöcke
  - Stream endet mit `[DONE]` → Erfolg: `{ text }`
  - Stream endet abrupt ohne Content → `{ error, retryable: true }` → nächstes Modell
  - Stream endet abrupt mit partiellem Content → gibt partial Text zurück (wird als Erfolg behandelt)
- Chat-Panel zeigt während des Streamings **nichts** — erst nach Abschluss erscheint Quip oder vollständige Antwort

### OpenRouter-Integration
- Kein SDK — nativer `fetch` gegen `https://openrouter.ai/api/v1/chat/completions` (OpenAI-kompatibel)
- Non-Streaming: `tryOpenRouter(prompt, orModel)` gibt Text zurück oder wirft
- Streaming: `streamOpenRouter(prompt, orModel, res)` pipet SSE-Body direkt via `res.write()`
- Welche Modelle über welchen Provider laufen, steht in `models.json` — nicht hier pflegen
- Google AI Studio: `gemma-4-31b-it` via `@google/generative-ai` SDK (rate-limited, kostenlos)
- Kriterien für Free-Modelle: kostenlos (`:free` bzw. Freikontingent), Kontext ≥ 128K, Text→Text. `scripts/update-models.mjs` filtert genau danach und schlägt passende Kandidaten vor.
- **Groq deckelt ohne explizites `max_tokens` bei 2048 Tokens** (`finish_reason: "length"`), obwohl die Modelle 16k–64k könnten. Längerer Code bricht dann mitten im HTML ab, der Codeblock bleibt ungeschlossen und die Antwort landet als Rohtext im Chat statt in der Datei. Deshalb trägt `models.json` für Groq-Modelle ein `maxTokens`-Feld, das nach `MAX_TOKENS` in `api/chat.js` generiert und bei beiden Groq-Pfaden mitgeschickt wird. Bei einem neuen Groq-Modell den Wert aus dem Katalog übernehmen (`max_completion_tokens`) — zu hoch gesetzt quittiert Groq mit HTTP 400. OpenRouter und Google haben dieses Problem nicht (dort läuft die Antwort ohne Angabe bis zum Ende).
- $1-Spending-Limit auf dem OpenRouter-Key als Sicherheitsnetz; alle `:free`-Modelle kosten $0

### Kontingente — der eigentliche Engpass

**OpenRouter `:free` (Stand 2026-09-03):** 20 Anfragen/Minute und **50 pro Tag** — pro **Account**, nicht pro Key. Zusätzliche Keys oder Accounts ändern daran nichts, OpenRouter steuert die Kapazität global.

Die Schwelle für **1.000 Anfragen/Tag** sind **10 $ kumuliert gekaufte Credits (all-time)** — kein Mindestguthaben. Der Schalter bleibt umgelegt, auch wenn das Guthaben später wieder auf 0 fällt. `:free`-Modelle kosten $0 pro Token (im Katalog steht bei allen `pricing.prompt: "0"`), das Guthaben wird davon also nicht aufgezehrt.

**Erledigt am 2026-09-03:** Schwelle genommen — `total_credits: 10`, `total_usage: 0.77`. Das Tageslimit liegt damit bei **1.000 Anfragen**. Gegenprobe: `node scripts/sanity.mjs` meldete danach 9/9 online. Kontostand abfragen mit:
```bash
curl -H "Authorization: Bearer $OPENROUTER_API_KEY" https://openrouter.ai/api/v1/credits
```

**Welcher Account:** Der Key `lmgcode` (`sk-or-v1-35a…737`, in Vercel als `OPENROUTER_API_KEY`) gehört zum OpenRouter-Konto, das über **GitHub** (`simon23-12`) angelegt wurde — **nicht** zu dem, in das man sich mit Google/spam2312@googlemail.com einloggt. Beim Nachsehen im Dashboard also erst prüfen, ob ein Key auf `…737` endet; sonst ist es das falsche Konto.

**Im selben Konto liegen weitere Keys** (`cline`, `ewhgen3test1`). Da das Tageslimit pro Account gilt, teilen die sich den Topf mit dem Unterricht. Bei 1.000/Tag unkritisch, bei einem künftigen Engpass aber die erste Stelle zum Nachsehen.

**Was der Kauf NICHT ändert:** die 20 Anfragen/Minute. Bei 30 Schülern, die gleichzeitig auf Senden drücken, ist das weiterhin der bindende Engpass — ein Grund mehr, warum der Standard auf Google liegt. Der Tageszähler läuft um Mitternacht UTC zurück. Ungenutztes Guthaben kann OpenRouter nach einem Jahr verfallen lassen; die freigeschaltete Stufe bleibt davon unberührt.

Quelle: https://openrouter.ai/docs/api-reference/limits

> 50 Anfragen/Tag sind bei einem Kurs mit 30 Schülern nach zehn Minuten weg. Symptom: HTTP 429 `Rate limit exceeded: free-models-per-day`. `/sanity` in der App zeigt solche Modelle als **Tageslimit erreicht** (orange ⚠), `node scripts/sanity.mjs` als ✗ mit der Fehlermeldung. Vor jeder Fehlersuche also erst prüfen, ob es nur das Tageslimit ist — die Modelle sind nicht kaputt.

Das Limit gilt **gemeinsam für alle** OpenRouter-Modelle in `models.json` (aktuell Nemotron 3 Ultra, Nemotron 3.5 Super, Free Models Router). Deshalb steht als Standard bewusst ein Google-Modell — sonst läuft der komplette Unterrichtsalltag durch diesen einen Topf.

**Google AI Studio:** ebenfalls ein Free Tier mit Limits, aber **pro Modell** statt aus einem gemeinsamen Topf — Gemini Flash Lite und Gemma haben getrennte Kontingente. Google veröffentlicht die Zahlen nicht mehr in den Docs; die tatsächlichen Limits des Keys stehen unter https://aistudio.google.com/rate-limit

Stand laut https://aistudio.google.com/rate-limit (2026-11-20, Free Tier, je Modell — Anfragen/Minute · Tokens/Minute · Anfragen/Tag):

| Modell | RPM | TPM | RPD |
|---|---|---|---|
| Gemini 3.1 Flash Lite | 15 | 250K | 500 |
| **Gemini 3.5 Flash Lite** | 15 | 250K | 500 — **eigener Topf** |
| Gemini 3.6 Flash / 3.8 Flash / 3 Flash | 5 | 250K | **20** |

Deshalb stehen die beiden Flash-Lite-Modelle jeweils als **erster Fallback** des anderen in der Kette: Läuft 3.1 im Unterricht auf 15/min (am 2026-11-20 vormittags 13/15), fängt 3.5 mit eigenen 15/min auf, bevor es zu OpenRouter geht. Gemini 3.6 Flash ist mit 20 Anfragen/Tag für eine Klasse praktisch nicht nutzbar (war am selben Tag schon bei 21/20).

**Groq:** eigenes Freikontingent, unabhängig von beiden.

### Modellwahl — Messwerte (2026-09-03)

Gemessen mit dem echten App-Prompt und dem Schul-Key, mehrere Läufe je Modell:

| Modell | Neubau (Flappy Bird, leeres Projekt) | Kleiner Edit |
|---|---|---|
| gemini-3.1-flash-lite (Standard) | 3/3 erfolgreich, aber nur 29–30 Zeilen ohne Röhren/Punkte | **1,7s** |
| gemini-3.6-flash | 1/3 erfolgreich (sonst HTTP 503), dann 95–101 Zeilen vollständig | 7,6s |
| gemini-3.7-flash / gemini-3.8-flash | **0/3** — durchgehend HTTP 503 „high demand" | 4,2s |
| gemini-3.5-flash-lite (2026-09-03) | 0/1 — gar kein Code | 20,4s |
| gemini-3.5-flash-lite (2026-11-20, Sammler) | **7/7 grün**, Neubau 70 Zeilen in 3,5s (3.1 Lite: 43) | **~2s** |
| MiniMax M3 (seit 2026-11 nicht mehr frei, entfernt) | 220 Zeilen vollständig (18s) | 3,5s |
| North Mini Code (2026-11-19, seit 2026-11-20 nicht mehr verfügbar, ersetzt) | 265 Zeilen vollständig (15s) | — |
| Nemotron 3 Ultra (2026-11-20, Sammler) | 107–141 Zeilen vollständig (20–31s) | 6–9s |
| Nemotron 3.5 Super VL (2026-11-19) | 326 Zeilen vollständig (83s) | — |
| Free Models Router | 99–218 Zeilen vollständig (27–51s) | 6,8–14,2s |

**Seit 2026-11-20 ist Gemini 3.5 Flash Lite Standard** (7/7 im Sammler, ~2 s, mehr Code beim Neubau als 3.1), 3.1 Flash Lite ist sein erster Fallback mit eigenem Kontingent. Beide stehen in `SCHWACH_BEI_NEUBAU`, der Neubau-Hinweis bleibt also.

**Warum Flash Lite trotzdem Standard ist:** nicht weil es das stärkste ist, sondern weil es als einziges zuverlässig antwortet und beim häufigen Fall (kleine Edits) das schnellste ist. Die starken Flash-Modelle sind im Free Tier kapazitätsgedeckelt. Der 503 kommt als retryable durch, die Fallback-Kette greift also korrekt.

**Free Models Router** (`openrouter/free`) liefert bei Neubauten die besten Ergebnisse, ist aber ein **Zufalls-Router** — bei identischem Prompt 99 vs. 186 vs. 218 Zeilen. Für den Unterricht als Standard ungeeignet (nicht reproduzierbar, 4–8× langsamer bei kleinen Edits, hängt am geteilten Tageslimit, und es ist nicht nachvollziehbar welcher Anbieter die Eingaben bekommt). Als bewusst wählbare Option dagegen sinnvoll — darauf weist `neubauHinweis()` in `index.html` bei leerem Projekt einmalig hin.

### Code-Execution

| Sprache | Endpoint | Mechanismus |
|---|---|---|
| Python (`.py`) | — (Browser) | Pyodide 0.27.0 (WASM) |
| TigerJython (`.tj`) | — (Browser) | Pyodide + `repeat n:` Preprocessing |
| Java/BlueJ (`.java`) | `api/jdoodle.js` | onlinecompiler.io |
| C, C++, C#, TypeScript, Ruby, Swift | `api/run.js` | Wandbox API |
| Go, Rust, Haskell | `api/jdoodle.js` | onlinecompiler.io REST API (`POST https://api.onlinecompiler.io/api/run-code-sync/`) |
| HTML/CSS/JS | — (Browser) | Live-Vorschau im iframe |

**onlinecompiler.io:** Empfängt `{ compiler, code }`, Auth via `Authorization: <key>` (kein Bearer-Prefix). Free-Tier: 1 Mio Requests/Monat. Compiler-IDs: `openjdk-25` (Java), `go-1.26` (Go), `rust-1.93` (Rust), `haskell-9.12` (Haskell). Response-Felder: `output`, `stderr`, `exitCode`. Output truncated at 999 Zeichen.

**Swift:** Läuft über Wandbox (`swift-6.0.1`), aber der Wandbox-Container ist derzeit defekt (catatonit-Fehler). Swift ist eingebaut, funktioniert aber nicht zuverlässig — Xcode-Ökosystem fehlt ohnehin für sinnvolle Nutzung.

**Verworfene Alternativen:**
- **JDoodle**: Ersetzt durch onlinecompiler.io — JDoodle hatte nur ~22 Ausführungen/Tag effektiv.
- **Piston API** (emkc.org): Im Februar 2026 eingestellt — nicht mehr verfügbar.
- **Wandbox für Java**: Funktioniert nicht für Java.
- **Judge0** (self-hosted): Zu komplex, benötigt Docker-fähigen Server.

## Frugal Coding Rules

- Single-file Frontend — kein Build-Step, kein Bundler
- Kein Framework, kein npm im Root
- Kein Datenbankbedarf (State lebt im Browser)
- Nur geöffnete Tabs als Kontext (nicht alle Dateien)

## Wichtige Pitfalls (Vorschau)

Die Vorschau ist ein `<iframe srcdoc>` mit `sandbox="allow-scripts allow-forms allow-modals"`. Daraus folgen zwei Fallen, die im Schülerprojekt als „geht einfach nicht" auftauchen:

- **Die CSP der Elternseite gilt auch im iframe.** `srcdoc`-Dokumente erben sie. Externe Bibliotheken laufen deshalb nur von `cdn.jsdelivr.net`, `cdnjs.cloudflare.com`, `unpkg.com` und `esm.sh` — alles andere (z.B. `threejs.org/build/...`) wird blockiert. Bilder und Medien sind über `img-src`/`media-src https:` freigegeben, weil sie inert sind; sonst scheitern Texturen und Sprites an einer unsichtbaren Wand. Neue CDNs müssen in `vercel.json` **und** im Prompt-Zweig „LEERES PROJEKT" in `index.html` ergänzt werden.
- **Kein `allow-same-origin` → undurchsichtiger Origin.** `localStorage` und `sessionStorage` werfen dort `SecurityError`; ein Spiel, das seinen Highscore speichert, stirbt kommentarlos. `buildPreviewHtml()` stellt der Vorschau deshalb `LOCALSTORAGE_SHIM` voran — ein Ersatz im Arbeitsspeicher mit gleicher API, der bis zum Neuladen der Vorschau hält. `allow-same-origin` darf **nicht** ergänzt werden: zusammen mit `allow-scripts` könnte der Vorschau-Code sonst auf die App selbst zugreifen.

- **Relative Links zeigen auf den Server, nicht aufs Projekt.** In einem `srcdoc`-iframe ist die Basis-URL die der Elternseite: `<a href="about.html">` löst zu `lmgcode.vercel.app/about.html` auf — 404 bei jeder mehrseitigen Website. `navShim()` fängt solche Klicks ab und schickt Ziel plus Quellpfad per `postMessage` an die Elternseite; `loesePreviewPfad()` löst relativ zum Verzeichnis der aktuellen Seite auf (inkl. `../`, `shop/` → `shop/index.html`) und `buildPreviewHtml(ziel)` rendert neu. Existiert die Seite nicht, sagt die App das, statt stumm zu scheitern.

- **Leertaste schaltete die Ansicht um.** Nach dem Klick auf „Vorschau“ behielt der Button den Fokus, und Browser „klicken“ einen fokussierten Button auch per Leertaste/Enter — ein Spiel, das mit Leertaste springt, sprang zurück in den Code. `nurPerMaus()` ignoriert Tastatur-Klicks (`event.detail === 0`) für Vorschau- und Ausführen-Button und gibt danach der Vorschau den Fokus (2026-11-20).

Verifiziert (2026-09-03): Three.js r160 per ESM-Importmap von unpkg lädt, WebGL rendert, `localStorage` funktioniert über den Shim, und eine dreiseitige Website navigiert in der Vorschau zwischen den Seiten.

## Wichtige Pitfalls (Monaco)

- **CSP:** `unsafe-eval` + `blob:` + `worker-src blob:` in vercel.json zwingend — sonst kein Syntax-Highlighting
- **Worker:** `window.MonacoEnvironment.getWorkerUrl` muss auf CDN-Worker zeigen (via data-URL)
- **Resize:** `editor.layout()` manuell aufrufen — Monaco reagiert nicht auf CSS-Änderungen
- **Models:** Pro Datei genau ein `ITextModel` — beim Tab-Wechsel nur `editor.setModel()`, nie `dispose()` + neu erstellen (sonst geht Undo-History verloren)

## System-Prompt Philosophie

Der Assistent **schreibt Code wenn gewünscht** — er ist kein Lehrer der nur Hinweise gibt. Er erklärt kurz was der Code macht, hält Erklärungen aber knapp. Antwortet in der Sprache des Schülers (DE/EN).

## Lokale Entwicklung (vercel dev)

Simuliert die Vercel-Umgebung lokal — API-Funktionen laufen identisch zu Produktion, kein echter Deploy.

```bash
cd "/Users/sim/Documents/LMG Code"

# Einmalig (oder nach Änderungen an Env-Vars auf Vercel):
vercel env pull .env.local

# Dev-Server starten:
vercel dev
# → http://localhost:3000
Crtl+C: Dev Modus stoppen

- `api/node_modules` muss lokal installiert sein: `cd api && npm install`
- `.env.local` enthält alle API-Keys — nicht committen (steht in .gitignore)
- Seite neu laden reicht für HTML/JS-Änderungen — kein Restart nötig

## Deployment

Bei jedem Deploy auch GitHub aktualisieren (`origin` = github.com/simon23-12/lmgcode) — erst committen, dann pushen, dann deployen:
```bash
cd "/Users/sim/Documents/LMG Code"
git push
vercel --prod --yes
```

Windows:
- cd "C:\Users\simon\Desktop\Programmieren\lmgcode
- vercel login
- vercel --prod --yes

Vercel setzt den API-Key automatisch (bereits konfiguriert unter Settings → Environment Variables).
