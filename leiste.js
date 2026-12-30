// Die Seitenleiste: zeigt die Unterhaltung, findet die KI und lässt Qwen arbeiten. Geht sie zu, hört Qwen auf.
import {Draht, Nutzer, alsAdresse, verkleinern} from './browser.js';
import {Gespraech} from './gespraech.js';
import * as ki from './ki.js';

const $ = id => document.getElementById(id), verlauf = $('verlauf');
const neu = (tag, klasse, text) => { const e = document.createElement(tag); if (klasse) e.className = klasse; if (text !== undefined) e.textContent = text; return e; };
const {id: fenster} = await chrome.windows.getCurrent(), PLATZ = 'fenster' + fenster;
const {einst = {}, immer = []} = await chrome.storage.local.get(['einst', 'immer']);
const erlaubteSeiten = new Set(immer);
let k = null, laeuft = false, arbeit = Promise.resolve(), sitzung, bilder = [], schritte = null, strom = null, zaehler = 0;

// ---------- Verbindung zum Hintergrund: Er räumt auf, wenn die Leiste zugeht ----------
let draht;
const melden = () => { try { draht.postMessage([...v.angehaengt]); } catch { /* verbindet sich gleich neu */ } };
const v = new Draht(melden);
(function verbinden() {
  draht = chrome.runtime.connect();
  draht.onDisconnect.addListener(() => setTimeout(verbinden, 500));      // der Hintergrund wurde schlafen gelegt
  melden();
})();

// ---------- Unterhaltung ----------
function neueSitzung(alt = {}) {
  const s = sitzung = {verlauf: []}, nurHier = f => (...a) => { if (s === sitzung) return f(...a); };      // Reste einer weggeworfenen Unterhaltung nicht mehr zeigen
  s.n = new Nutzer({immer: erlaubteSeiten, immerMerken: () => chrome.storage.local.set({immer: [...erlaubteSeiten]}), tippen: nurHier(live),
    zeigen: nurHier(text => dazu({wer: 'schritt', text})), bild: nurHier(daten => dazu({wer: 'bild', daten})), karte: f => s === sitzung ? karte(f) : f.beantworten(f.knoepfe.at(-1))});
  s.n.texte = alt.texte || [];
  s.n.erlaubt = new Set(alt.erlaubt);
  s.g = new Gespraech(s.n, v, alt.msgs);
  verlauf.replaceChildren();
  schritte = strom = null;
  leer();
  for (const e of alt.verlauf || []) dazu(e);
}

// Bleibt, bis der Browser zugeht, aber ohne Bilder: Dafür ist der Platz zu klein
let speichert;
function speichern() { clearTimeout(speichert); speichert = setTimeout(ablegen, 400); }
function ablegen() {
  const {verlauf: l, n, g} = sitzung, ohneBilder = m => typeof m.content === 'string' ? m : {...m, content: m.content.at(-1).text};
  chrome.storage.session.set({[PLATZ]: {verlauf: l.filter(e => e.wer !== 'bild').map(({bilder: _, ...e}) => e), texte: n.texte, erlaubt: [...n.erlaubt], msgs: g.msgs.map(ohneBilder)}}).catch(e => console.warn(e));
}
addEventListener('pagehide', ablegen);

async function lauf(text, dabei) {
  const {n, g} = sitzung, meine = sitzung, vorher = arbeit;
  zustand(true);
  n.beginnen();                                             // vor dem Warten, sonst ginge ein Stopp in der Zwischenzeit verloren
  n.texte.push(text);
  arbeit = (async () => {
    await vorher;                                           // „Neu“ mitten in der Arbeit: Der alte Auftrag lässt zuerst die Tabs los
    for (;;) {
      let e;
      try {
        const [tab] = await chrome.tabs.query({active: true, windowId: fenster});
        e = {wer: 'qwen', text: await g.auftrag(k, text, tab.id, dabei)};
      } catch (f) { console.error(f); e = {wer: 'fehler', text: f.message}; k = null; }
      if (meine !== sitzung) return;
      dazu(e);
      const naechster = !n.halt && n.rufe.shift(), offen = n.rufe;
      if (!naechster) break;
      ({text, bilder: dabei} = naechster);                  // kam, als der Bericht schon fertig war: ein neuer Auftrag
      n.beginnen();
      n.rufe = offen;
    }
    zustand(false);
  })();
}

function zustand(an) {
  laeuft = an;
  $('stopp').hidden = !an;
  $('text').placeholder = an ? 'Dazwischenrufen …' : 'Was soll Qwen im Browser machen?';
  $('stand').textContent = an ? 'Qwen arbeitet …' : '';
}

function leer() {
  const e = neu('p', '', 'Schreib, was Qwen in diesem Tab tun soll. Du siehst jeden Schritt. Vor dem Abschicken, Kaufen oder Löschen fragt es immer. Während es arbeitet, kannst du jederzeit dazwischenrufen. Esc hält es an.');
  e.id = 'leer';
  verlauf.append(e);
}

function dazu(e) {
  sitzung.verlauf.push(e);
  $('leer')?.remove();
  strom?.remove(); strom = null;                            // der fertige Eintrag löst die Mitschrift ab
  const unten = amEnde();
  if (e.wer === 'schritt') {
    if (!schritte) { schritte = neu('details'); schritte.open = true; schritte.append(neu('summary')); verlauf.append(schritte); }
    schritte.append(neu('div', '', e.text));
    schritte.firstChild.textContent = schritte.children.length === 2 ? '1 Schritt' : schritte.children.length - 1 + ' Schritte';
  } else {
    if (e.wer === 'qwen' || e.wer === 'fehler') { if (schritte) schritte.open = false; schritte = null; }
    if (e.wer === 'nutzer') { const x = neu('div', 'nutzer', e.text); x.append(...(e.bilder || []).map(bild)); verlauf.append(x); }
    else if (e.wer === 'bild') verlauf.append(bild(e.daten));
    else if (e.wer === 'frage') verlauf.append(frage(e));
    else { const x = neu('div', e.wer); x.append(...e.wer === 'qwen' ? markdown(e.text) : [neu('p', '', e.text)]); verlauf.append(x); }
  }
  if (unten || e.wer === 'frage' || e.wer === 'nutzer') verlauf.scrollTop = verlauf.scrollHeight;
  speichern();
}

// Der Bericht, während Qwen ihn schreibt. Vorgelesen wird erst der fertige
function live(text) {
  const unten = amEnde();
  if (!strom) { strom = neu('div', 'qwen'); strom.setAttribute('aria-hidden', 'true'); verlauf.append(strom); }
  strom.replaceChildren(...markdown(text));
  if (unten) verlauf.scrollTop = verlauf.scrollHeight;
}
const amEnde = () => verlauf.scrollHeight - verlauf.scrollTop - verlauf.clientHeight < 80;

function bild(daten) {
  const a = neu('a'), b = neu('img', 'bild');
  b.src = a.href = daten;
  b.alt = 'Bild, anklicken speichert es';
  a.download = 'Bild.png';
  a.append(b);
  return a;
}

// Karte: Qwen wartet, bis der Nutzer einen Knopf drückt
function karte(f) {
  const e = {wer: 'frage', nr: ++zaehler, titel: f.titel, text: f.text, knoepfe: f.knoepfe, f};
  dazu(e);
  delete e.f;
  chrome.windows.update(fenster, {drawAttention: true}).catch(() => {});
  f.danach = a => {
    e.antwort = typeof a === 'string' || a === null ? a : a.map(d => d.name).join(', ');
    const x = verlauf.querySelector(`[data-nr="${e.nr}"]`);
    if (x) erledigt(x, e.antwort);
    speichern();
  };
}
function frage(e) {
  const x = neu('section', 'frage'), knoepfe = neu('div'), {f} = e;
  x.dataset.nr = e.nr;
  x.setAttribute('aria-label', e.titel);
  x.append(neu('h2', '', e.titel), neu('p', '', e.text), knoepfe);
  if (!f) { erledigt(x, e.antwort); return x; }
  e.knoepfe.forEach((t, i) => {
    const b = neu('button', i ? '' : 'stark', t);
    b.disabled = true;                                      // kurz warten: Vielleicht klickst du gerade woanders hin
    setTimeout(() => { b.disabled = false; }, 600);
    b.onclick = () => f.beantworten(t);
    if (f.datei && !i) {
      const w = neu('input');
      Object.assign(w, {type: 'file', multiple: true, hidden: true, onchange: () => w.files.length && f.beantworten([...w.files])});
      b.onclick = () => w.click();
      knoepfe.append(w);
    }
    knoepfe.append(b);
  });
  return x;
}
function erledigt(x, knopf) {
  x.classList.add('zu');
  x.lastChild.replaceChildren(neu('span', '', knopf ? 'Deine Antwort: ' + knopf : 'Abgebrochen'));
}

// Kleines Markdown. Alles wird als Text eingesetzt, nie als HTML: Der Bericht enthält Text von fremden Webseiten
function markdown(t) {
  const aus = [];
  let liste = null, tabelle = null;
  t.split(/(```[\s\S]*?(?:```|$))/).forEach(teil => {
    if (teil.startsWith('```')) { aus.push(neu('pre', '', teil.replace(/^```[^\n]*\n?|\n?```$/g, ''))); liste = tabelle = null; return; }
    for (const z of teil.split('\n')) {
      const p = /^\s*(?:[-*•]|(\d+)[.)])\s+(.*)/.exec(z), h = /^#{1,6}\s+(.*)/.exec(z), s = /^\s*\|(.+)\|\s*$/.exec(z);
      if (s) {
        if (!tabelle) { tabelle = neu('table'); aus.push(tabelle); }
        if (/^[\s|:-]+$/.test(s[1])) continue;              // der Strich unter der Kopfzeile
        const r = tabelle.insertRow();
        for (const f of s[1].split('|')) r.insertCell().append(...zeile(f.trim()));
        liste = null;
        continue;
      }
      tabelle = null;
      if (p) {
        const art = p[1] ? 'OL' : 'UL';
        if (liste?.tagName !== art) { liste = neu(art); if (p[1]) liste.start = p[1]; aus.push(liste); }
        const l = neu('li'); l.append(...zeile(p[2])); liste.append(l);
      } else if (z.trim()) { const e = neu(h ? 'h2' : 'p'); e.append(...zeile(h ? h[1] : z)); aus.push(e); liste = null; }
    }
  });
  return aus;
}
function zeile(t) {
  return t.split(/(\*\*.+?\*\*|`[^`]+`|\[[^\]]+\]\(https?:[^)\s]+\)|https?:\/\/[^\s<>)\]]+)/).filter(Boolean).map(s => {
    const l = /^\[([^\]]+)\]\((https?:[^)\s]+)\)$/.exec(s) || (/^https?:\/\//.test(s) && [0, s, s]);
    if (l) { const a = neu('a', '', l[1]); a.href = l[2]; a.target = '_blank'; a.rel = 'noreferrer'; return a; }
    if (/^\*\*.+\*\*$/.test(s)) return neu('strong', '', s.slice(2, -2));
    if (/^`.+`$/.test(s)) return neu('code', '', s.slice(1, -1));
    return document.createTextNode(s);
  });
}

// ---------- KI finden und einrichten ----------
let laedt = null;                                           // läuft gerade ein Download, um ihn abzubrechen
async function suchen() {
  k = await ki.finden(einst).catch(e => { console.warn(e); return null; });
  $('modell').replaceChildren(...(k?.modelle || []).map(m => { const o = neu('option', '', m); o.selected = m === k.modell; return o; }));
  $('modell').disabled = !k?.modelle.length;
  $('warnung').hidden = !k || ki.lokal(k);
  if (k?.modell) $('start')?.remove();
  else { einrichten(); k = null; }
  return k;
}
function einrichten() {
  if (laedt) return;
  const da = !!k, art = da ? 'modell' : 'programm ' + (einst.adresse || '');
  if ($('start')?.dataset.art === art) return;
  $('start')?.remove();
  const x = neu('section');
  x.id = 'start';
  x.dataset.art = art;
  if (!da) {
    const a = neu('a', '', 'ollama.com/download'), p = neu('p', '', '1. Installiere das kostenlose Programm Ollama: ');
    Object.assign(a, {href: 'https://ollama.com/download', target: '_blank'});
    p.append(a);
    x.append(neu('h2', '', 'Es fehlt noch die KI'), p, neu('p', '', '2. Starte es. Hier geht es dann von selbst weiter.'),
      neu('small', '', einst.adresse ? `Unter ${einst.adresse} antwortet keine KI. Stimmt die Adresse in den Einstellungen?` : 'LM Studio oder llama.cpp gehen auch: Starte dort den Server.'));
  } else {
    const stand = neu('small'), balken = neu('progress');
    balken.hidden = true;
    x.append(neu('h2', '', 'Ein Modell laden'), neu('p', '', 'Das ist nur einmal nötig. Danach läuft alles auf deinem PC.'));
    for (const m of ki.MODELLE) {
      const b = neu('button', '', `${m.name} (${String(m.gb).replace('.', ',')} GB)`);
      b.append(neu('small', '', m.fuer));
      b.onclick = () => modellLaden(m, x, stand, balken);
      x.append(b);
    }
    x.append(balken, stand);
  }
  verlauf.append(x);
}
async function modellLaden(m, x, stand, balken) {
  const ort = await ki.finden(einst), knoepfe = [...x.querySelectorAll('button')], ab = neu('button', '', 'Abbrechen'), gb = b => (b / 1e9).toFixed(1).replace('.', ',');
  laedt = new AbortController();
  ab.onclick = () => laedt.abort();
  for (const b of knoepfe) b.hidden = true;
  balken.hidden = false;
  balken.removeAttribute('value');
  x.append(ab);
  try {
    await ki.laden(ort, m.name, (da, von, fast) => {
      von = Math.max(von, m.gb * 1e9);
      if (da) balken.value = da / von;
      stand.textContent = fast ? 'Fast fertig …' : `${gb(da)} von ${gb(von)} GB`;
    }, laedt.signal);
    laedt = null;
    einst.modell = m.name;
    await chrome.storage.local.set({einst});
    await suchen();
  } catch (e) {
    stand.textContent = laedt.signal.aborted ? 'Angehalten. Beim nächsten Mal geht es dort weiter.' : `Das ging nicht: ${e.message}`;
    laedt = null;
    for (const b of knoepfe) b.hidden = false;
    balken.hidden = true;
    ab.remove();
  }
}
setInterval(() => { if ($('start') && !laedt) suchen(); }, 3000);

// ---------- Bedienung ----------
async function abschicken() {
  const text = $('text').value.trim(), dabei = bilder;
  if (!text && !dabei.length || !k && !await suchen()) return;
  $('text').value = '';
  bilder = [];
  $('bilder').replaceChildren();
  dazu({wer: 'nutzer', text, bilder: dabei});
  if (laeuft) sitzung.n.rufen(text, dabei);
  else lauf(text, dabei);
}
async function bildDazu(datei) {
  const e = neu('img');
  e.src = await verkleinern(datei, 1280);
  e.alt = 'Angehängtes Bild, anklicken entfernt es';
  bilder.push(e.src);
  e.onclick = () => { bilder.splice(bilder.indexOf(e.src), 1); e.remove(); };
  $('bilder').append(e);
}
const anhalten = () => sitzung.n.anhalten();

$('f').onsubmit = e => { e.preventDefault(); abschicken(); };
$('text').onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); abschicken(); } };
$('text').onpaste = e => [...e.clipboardData.files].filter(f => f.type.startsWith('image/')).forEach(bildDazu);
$('klammer').onclick = () => $('datei').click();
$('datei').onchange = () => { [...$('datei').files].forEach(bildDazu); $('datei').value = ''; };
$('stopp').onclick = anhalten;
document.onkeydown = e => { if (e.key === 'Escape' && laeuft) anhalten(); };
$('neu').onclick = () => { anhalten(); zustand(false); neueSitzung(); speichern(); if (!k) suchen(); };
$('zahnrad').onclick = () => { $('einst').hidden = !$('einst').hidden; $('zahnrad').setAttribute('aria-expanded', !$('einst').hidden); if (!laeuft) suchen(); };      // vielleicht ist ein Modell dazugekommen
for (const id of ['modell', 'adresse', 'schluessel']) {
  $(id).value = einst[id] || '';
  $(id).onchange = async () => { einst[id] = $(id).value.trim(); await chrome.storage.local.set({einst}); await suchen(); };
}
$('vergessen').onclick = async () => { erlaubteSeiten.clear(); await chrome.storage.local.set({immer: []}); $('vergessen').textContent = 'Vergessen. Qwen fragt wieder.'; };

neueSitzung((await chrome.storage.session.get(PLATZ))[PLATZ]);
$('text').focus();
await suchen();
document.documentElement.dataset.bereit = '1';
