// Handgriffe im Browser: lesen, klicken, schreiben, Tabs. Dazu der Draht zum Nutzer (Karten, Zwischenrufe) und zu den Tabs.
// seite.js liest die Webseite, echte Klicks und Tasten macht chrome.debugger. Was vorher eine Erlaubnis braucht, steht in regeln.js.
import {FELDER, domain, genannt, heikel} from './regeln.js';

export class Abbruch extends Error {}                       // der Nutzer hat gestoppt
export class Fehler extends Error {}                        // verständliche Meldung für das Modell

const TEIL = 9000;                                          // Zeichen Seitentext auf einmal
const EINGABE = RegExp(`^\\[(\\d+)\\] (?:${FELDER.filter(f => !/Regler|Datei/.test(f)).join('|')}) `);      // Zeile eines Schreibfelds
const RAHMEN = 10000;                                       // Elementnummern: Stelle des Rahmens * RAHMEN + Nummer im Rahmen
export const RUF = 'Nicht ausgeführt: Der Nutzer hat dazwischengerufen.';
const NEIN = 'Der Nutzer hat Nein gesagt. Versuch das nicht nochmal, auch nicht auf anderem Weg. Mach ohne das weiter oder beende den Auftrag mit fertig.';

let uhr, gezaehlt = 0;
const wartende = new Map();
export function schlaf(ms) {
  if (!uhr) { uhr = new Worker('uhr.js'); uhr.onmessage = e => { wartende.get(e.data)(); wartende.delete(e.data); }; }
  return new Promise(f => { wartende.set(++gezaehlt, f); uhr.postMessage([gezaehlt, ms]); });
}

// ---------- Draht zum Nutzer: was er getippt und erlaubt hat, und die Karten, auf die er klickt ----------
export class Nutzer {
  // karte(frage) zeigt eine Frage, zeigen(text) eine Zeile, bild(adresse) ein Bild
  constructor({karte, zeigen = () => {}, bild = () => {}, tippen = () => {}, immer = new Set(), immerMerken = () => {}}) {
    Object.assign(this, {karte, zeigen, bild, tippen, immer, immerMerken});
    this.texte = [];                                        // nur was er selbst getippt hat, das Neueste zuletzt
    this.erlaubt = new Set();
    this.namen = {};
    this.wecker = new Set();                                // läuft, sobald er dazwischenruft oder stoppt
    this.beginnen();
  }
  beginnen() {                                              // neuer Auftrag: Er darf es sich anders überlegt haben
    this.abgelehnt = [];
    this.notizen = [];
    this.geschickt = [];                                    // Texte, die er freigegeben hat
    this.rufe = [];                                         // was er sagt, während Qwen arbeitet: geht allem anderen vor
    this.halt = false;
    this.abbruch = new Promise((_, nein) => { this.abbrechen = nein; });
    this.abbruch.catch(() => {});
  }
  rufen(text, bilder = []) {
    this.texte.push(text);
    this.abgelehnt = [];
    this.rufe.push({text, bilder});
    for (const w of [...this.wecker]) w();
  }
  anhalten() {
    this.halt = true;
    this.abbrechen(new Abbruch());
    for (const w of [...this.wecker]) w();
  }

  // Ohne Antwort gilt der letzte Knopf, also Nein. datei: Mit dem ersten Knopf wählt er Dateien aus, die Antwort ist dann die Liste
  fragen(titel, text, knoepfe = ['Erlauben', 'Nein'], {minuten = 15, datei = false} = {}) {
    return new Promise((gut, schlecht) => {
      const f = {titel, text, knoepfe, datei, danach: () => {}, beantworten: a => { schluss(); f.danach(a); gut(a); }};
      const stoerung = () => {
        if (!this.halt && !this.rufe.length) return;
        schluss();
        f.danach(null);                                     // Karte verschwindet
        schlecht(this.halt ? new Abbruch() : new Fehler(RUF));
      };
      const zeit = setTimeout(() => f.beantworten(knoepfe.at(-1)), minuten * 60000);
      const schluss = () => { clearTimeout(zeit); this.wecker.delete(stoerung); f.beantworten = () => {}; };
      this.wecker.add(stoerung);
      this.karte(f);
      stoerung();
    });
  }

  notizblock(ohne = '') { return this.notizen.filter(n => !ohne.includes(n.url)).map(n => `- ${n.text} [öffnen](${n.url.replaceAll('(', '%28').replaceAll(')', '%29')})`).join('\n'); }

  // Ohne Rückfrage: Seiten, die er selbst genannt oder erlaubt hat
  darfHin(url) {
    const d = domain(url);
    if (this.erlaubt.has(d) || this.immer.has(d)) return true;
    // „auf willhaben“ gilt für die erste Seite mit diesem Namen: willhaben.xyz soll nicht über einen Link hineinrutschen
    return genannt(d, this.texte.join('\n')) && (this.namen[d.split('.')[0]] ??= d) === d;
  }
  // Andere Seiten fragt er ab: Dort ist er vielleicht angemeldet (Mail, Schule, Bank)
  async zutritt(url) {
    if (!/^https?:/.test(url) || this.darfHin(url)) return;
    const d = domain(url), a = await this.fragen('Neue Seite', `Darf Qwen auf ${d} arbeiten? Es sieht dort alles, was du auch siehst.\n\n${url.slice(0, 300)}`, ['Einmal', 'Immer', 'Nein']);
    if (a !== 'Einmal' && a !== 'Immer') throw new Fehler(`Der Nutzer erlaubt ${d} nicht. Arbeite ohne diese Seite weiter.`);
    this.erlaubt.add(d);
    if (a === 'Immer') { this.immer.add(d); await this.immerMerken(); }
  }
}

const glatt = t => t.replace(/\s+/g, ' ').trim().slice(0, 2000);

// ---------- Draht zu den Tabs ----------
const ZU_SPAET = Symbol();
export class Draht {
  constructor(melden = () => {}) {                          // melden(): Die Liste der Tabs, an denen wir hängen, hat sich geändert
    this.melden = melden;
    this.angehaengt = new Set();
    this.zuruecksetzen(null);
    chrome.debugger.onEvent.addListener((q, methode, daten) => { if (this.angehaengt.has(q.tabId) && this.n) this.ereignis(q.tabId, methode, daten); });
    chrome.debugger.onDetach.addListener((q, grund) => {
      if (this.angehaengt.delete(q.tabId) && grund === 'canceled_by_user') this.n?.anhalten();      // „Abbrechen“ in der Leiste oben im Browser
    });
  }
  zuruecksetzen(n) {
    this.n = n;
    this.meldungen = [];                                    // was die Seite in Fenstern gemeldet hat (alert, confirm)
    this.dateiwunsch = null;                                // die Seite wollte gerade eine Datei: Knoten des Datei-Felds
    this.eigen = null;                                      // Tab, der vor dem Auftrag schon offen war: Dort steht vielleicht etwas, das der Nutzer noch braucht
    this.konsole = [];
    this.frage = null;                                      // offenes Meldungsfenster der Seite
  }

  // Auftrag zu Ende: Tabs loslassen
  async fertig() {
    const tabs = [...this.angehaengt];
    this.angehaengt.clear();
    this.melden();
    this.zuruecksetzen(null);
    await Promise.allSettled(tabs.flatMap(tabId => [chrome.debugger.detach({tabId}), chrome.scripting.executeScript({target: {tabId}, func: () => globalThis.qwen?.weg()})]));
  }

  // Wartet auf den Browser, aber nicht ewig und nicht, wenn der Nutzer stoppt. Solange eine Karte offen ist, zählt die Zeit nicht
  async ruf(f) {
    if (this.n.halt) throw new Abbruch();
    const p = (async () => f())().catch(e => { throw new Fehler(e.message); });
    p.catch(() => {});
    for (;;) {
      let zeit;
      const w = await Promise.race([p, this.n.abbruch, new Promise(g => { zeit = setTimeout(g, 20000, ZU_SPAET); })]).finally(() => clearTimeout(zeit));
      if (w !== ZU_SPAET) return w;
      if (!this.frage) throw new Fehler('Die Seite antwortet nicht, sie hängt. Öffne sie neu oder nimm eine andere.');
      await Promise.race([this.frage, this.n.abbruch]);
    }
  }
  api(name, ...args) { const [o, f] = name.split('.'); return this.ruf(() => chrome[o][f](...args)); }

  async cdp(tabId, methode, args = {}) {
    if (!this.angehaengt.has(tabId)) {
      await this.ruf(() => chrome.debugger.attach({tabId}, '1.3'));
      this.angehaengt.add(tabId);
      this.melden();
      for (const [m, a] of [['Page.enable', {}], ['Page.setInterceptFileChooserDialog', {enabled: true}],      // kein Dateifenster auf deinem Schirm
        ['Emulation.setFocusEmulationEnabled', {enabled: true}]]) await this.ruf(() => chrome.debugger.sendCommand({tabId}, m, a));      // sonst schläft die Seite, während du woanders tippst
    }
    return this.ruf(() => chrome.debugger.sendCommand({tabId}, methode, args));
  }

  // Funktion aus seite.js in einem Rahmen; rahmen null: in allen, liefert [{rahmen, wert}]
  async seite(tabId, name, args = [], rahmen = 0) {
    const target = rahmen === null ? {tabId, allFrames: true} : {tabId, frameIds: [rahmen]};
    // injectImmediately: Sonst wartet Chromium auf jeden Rahmen, und ein einziger hängender Werbe-Rahmen hält die ganze Seite auf
    for (let versuch = 0; ; versuch++) {
      await this.ruf(() => chrome.scripting.executeScript({target, injectImmediately: true, files: ['seite.js']}));
      const e = await this.ruf(() => chrome.scripting.executeScript({target, injectImmediately: true, args: [name, args], func: async (n, a) => {
        if (!globalThis.qwen) return {weg: true};
        try { return {wert: await qwen[n](...a) ?? null}; } catch (f) { return {fehler: f.message}; }
      }}));
      if (versuch < 3 && e.some(x => x.frameId === (rahmen ?? 0) && x.result?.weg)) continue;       // genau dazwischen kam die nächste Seite
      if (rahmen === null) return e.map(x => ({rahmen: x.frameId, wert: x.result?.wert ?? null}));
      if (e[0]?.result?.fehler) throw new Fehler(e[0].result.fehler);
      return e[0]?.result?.wert ?? null;
    }
  }

  ereignis(tab, methode, d) {
    if (methode === 'Page.javascriptDialogOpening') this.frage = this.dialog(tab, d).finally(() => { this.frage = null; });
    else if (methode === 'Page.fileChooserOpened') this.dateiwunsch = d.backendNodeId;
    else if (methode === 'Runtime.exceptionThrown') this.konsole.push(d.exceptionDetails.exception?.description || d.exceptionDetails.text);
    else if (methode === 'Log.entryAdded' && /error|warning/.test(d.entry.level)) this.konsole.push(`${d.entry.text} ${d.entry.url || ''}`);
    else if (methode === 'Runtime.consoleAPICalled' && /error|warning|assert/.test(d.type)) this.konsole.push(d.args.map(a => a.value ?? a.description ?? '').join(' '));
  }

  // Ein Meldungsfenster der Seite hält alles an, bis es zu ist. „Wirklich löschen?“ beantwortet nur der Nutzer
  async dialog(tab, d) {
    const text = d.message || '';
    let ja = d.type !== 'prompt';
    try {
      if (d.type === 'confirm') ja = await this.n.fragen('Die Seite fragt nach', `${domain(d.url)}:\n„${text}“`, ['OK', 'Abbrechen']) === 'OK';
      else if (d.type === 'beforeunload' && tab === this.eigen) {
        ja = await this.n.fragen('Seite verlassen?', `Auf ${domain(d.url)} steht etwas, das noch nicht gespeichert ist. Es geht verloren.`, ['Verlassen', 'Bleiben']) === 'Verlassen';
        if (!ja) this.meldungen.push('Der Nutzer will diese Seite nicht verlassen. Mach mit tab einen neuen Tab auf.');
      }
    } catch { ja = false; }                                 // gestoppt oder dazwischengerufen: gilt als Nein, das Fenster muss trotzdem zu
    if (d.type === 'alert') this.meldungen.push(`Die Seite hat gemeldet: „${text}“ (schon geschlossen)`);
    else if (d.type !== 'beforeunload') this.meldungen.push(`Die Seite hat gefragt: „${text}“. ${ja ? 'Der Nutzer hat zugestimmt' : 'Das wurde abgebrochen'}, das ist erledigt.`);
    await chrome.debugger.sendCommand({tabId: tab}, 'Page.handleJavaScriptDialog', {accept: ja}).catch(() => {});
  }
}

const TASTEN = {Enter: [13, '\r'], Tab: [9], Escape: [27], Backspace: [8], Delete: [46], ArrowLeft: [37], ArrowUp: [38], ArrowRight: [39], ArrowDown: [40], PageUp: [33], PageDown: [34],
  End: [35], Home: [36], Space: [32, ' ']};
export const TASTENNAMEN = Object.keys(TASTEN);
const CAPTCHA = /recaptcha\/(api2|enterprise)\/(?!.*size=invisible)|hcaptcha\.com|challenges\.cloudflare\.com|arkoselabs|funcaptcha|geetest|captcha-delivery/;
const LAEDT = /(?<!\p{L})(lädt|laden|geladen|loading|bitte warten|please wait|einen moment)(?!\p{L})/iu;
const HEIMLICH = 'Passwörter, Codes und Kartendaten gibt nur der Nutzer selbst ein. Benutze den Befehl bitte.';
const LEER = /^(chrome|edge|brave|vivaldi):\/\/(newtab|new-tab-page|vivaldi-webui\/startpage)/;
const angegeben = x => x !== undefined && x !== null && x !== '';
const gleich = (a, b) => a.size === b.size && [...a].every(x => b.has(x));

// Die Handgriffe. Jede Methode aus gespraech.BEFEHLE bekommt ihre Angaben als Objekt und liefert Text für das Modell, bild zusätzlich ein Bild
// „Wonach suchst du? KTM“: Kleine Modelle schreiben die Beschriftung des Suchfelds mit hinein und finden dann nichts
export function ohneSchild(text, {art, name}) {
  const schild = /^„(.+)“$/.exec(name)?.[1], t = text.replace(/^["„“]/, '');
  if (!schild || !(/[?:….]$/.test(schild) || art === 'Suchfeld' && schild.includes(' ')) || !t.toLowerCase().startsWith(schild.toLowerCase())) return text;
  return t.slice(schild.length).replace(/^["“”]?[\s:=]*/, '') || text;
}

// Nichts gefunden und viele Wörter im Suchfeld: Kleine Modelle geben dann auf, statt kürzer zu suchen
const TREFFERLOS = /(^|[^\d.,])0 (Treffer|(Such)?ergebnisse|Anzeigen|results|matches)\b|\b(keine?|no|nichts|nothing) (?!weiter|ander|more|further|other)(\S+ ){0,2}(Treffer|(Such)?ergebnisse|Anzeigen|results|matches|gefunden|found)\b|did not match/i;
export function zuViel(zeilen, auftrag = '') {
  const worte = zeilen.map(z => /^\[\d+\] (?:Feld|Suchfeld) .*? = „([^“]+)“/.exec(z)?.[1].split(' ')).find(w => w?.length > 2);
  if (!worte || !zeilen.some(z => z.length < 160 && TREFFERLOS.test(z))) return '';
  const seine = worte.filter(w => auftrag.toLowerCase().includes(w.toLowerCase()));      // „Motorrad KTM 500“: Das erste Wort hat das Modell dazugegeben
  return `\n(Nichts gefunden. Such mit weniger Wörtern, zum Beispiel nur „${(seine.length > 1 ? seine : worte).slice(0, 2).join(' ')}“. Alles andere kommt in die Filter oder danach in prüfe.)`;
}

export class Browser {
  constructor(v, n) {
    Object.assign(this, {v, n});
    this.rahmen = new Map();                                // Tab -> Rahmen-Kennungen (Stelle = Nummernbereich)
    this.pfade = new Map();                                 // Tab -> Weg zum Rahmen -> Kennung, vom letzten Lesen
    this.offen = [];                                        // Treffer, die beim Scrollen dazugekommen und noch nicht geprüft sind
    this.geburt = new Map();                                // Tab -> Rahmen -> Kennung der Seite darin. Eine neue Seite zählt ihre Nummern wieder ab 1
    this.gesehen = new Map();                               // Tab -> Zeilen, die beim letzten Lesen da waren
    this.kopf = '';                                         // Tab, Titel und Adresse, die das Modell schon kennt
    this.bekannt = null;                                    // Tab und Seiten, die das Modell vor seiner Antwort gesehen hat
    this.neu = false;                                       // gerade eine Seite geöffnet
    this.gerollt = new Set();                               // Seiten, deren leere Liste schon einmal gefüllt wurde
    this.bleibt = new Set();                                // Seiten, deren Cookie-Fenster nicht wegging
    this.haengt = new Set();                                // Seiten, auf denen etwas ewig lädt: dort nicht jedes Mal darauf warten
    this.besucht = new Set();                               // Links, die das Modell schon angeklickt hat
    this.wirkt = 0;                                         // so viele ms darf es noch dauern, bis man sieht, was der letzte Schritt bewirkt hat
  }

  // tab: der Tab, in dem der Nutzer die Seitenleiste benutzt
  static async starten(v, n, tab) {
    const b = new Browser(v, n);
    v.zuruecksetzen(n);
    const {url} = await v.api('tabs.get', tab);
    if (/^https?:/.test(url)) { n.erlaubt.add(domain(url)); v.eigen = tab; }                      // er hat Qwen selbst auf dieser Seite gerufen
    else if (LEER.test(url)) await v.api('tabs.update', tab, {url: 'about:blank'});
    else if (url && url !== 'about:blank') tab = (await v.api('tabs.create', {url: 'about:blank'})).id;      // Einstellungen, PDF vom PC …: Da darf keine Erweiterung hinein
    await b.uebernehmen(tab);
    return b;
  }

  // ----- Tabs -----
  tabs() { return this.v.api('tabs.query', {groupId: this.gruppe}); }

  // In diesem Tab arbeiten. Jedes Fenster hat seine eigene Gruppe, sonst springt der Tab in ein anderes
  async uebernehmen(tab) {
    this.tab = tab;
    const {windowId} = await this.v.api('tabs.get', tab), [g] = await this.v.api('tabGroups.query', {title: 'Qwen', windowId});
    this.gruppe = await this.v.api('tabs.group', {tabIds: [tab], ...g ? {groupId: g.id} : {createProperties: {windowId}}});
    if (!g) await this.v.api('tabGroups.update', this.gruppe, {title: 'Qwen', color: 'blue'});
    await this.vor();
  }
  async vor() {
    const t = await this.v.api('tabs.update', this.tab, {active: true});
    await this.v.api('windows.update', t.windowId, {focused: true});
    await this.v.cdp(this.tab, 'Page.enable');              // ab jetzt melden sich Meldungsfenster der Seite bei uns
  }

  // Der Nutzer darf den Tab jederzeit zumachen: dann in einem anderen der Gruppe weiter, sonst in einem neuen
  async tabPruefen() {
    let t;
    try { t = await this.v.api('tabs.get', this.tab); } catch (e) { if (e instanceof Abbruch) throw e; }
    if (!t) {
      const rest = await this.tabs().catch(() => []);
      await this.uebernehmen((rest.at(-1) || await this.v.api('tabs.create', {url: 'about:blank'})).id);
      throw new Fehler('Der Nutzer hat den Tab geschlossen. Es geht in einem anderen weiter, lies ihn zuerst.');
    }
    if (t.groupId !== this.gruppe) await this.uebernehmen(this.tab);      // herausgezogen, Gruppe aufgelöst oder in ein anderes Fenster geschoben
  }

  // Hat der letzte Schritt einen Tab geöffnet, dort weitermachen
  async neueTabs(vorher) {
    const neu = (await this.v.api('tabs.query', {})).filter(t => !vorher.has(t.id) && (t.groupId === this.gruppe || t.openerTabId === this.tab));
    if (!neu.length) return;
    this.tab = neu.at(-1).id;
    await this.v.api('tabs.group', {tabIds: neu.map(t => t.id), groupId: this.gruppe});
    await this.vor();
    this.v.meldungen.push('Ein neuer Tab ist aufgegangen und jetzt aktiv.');
  }
  async alleTabs() { return new Set((await this.v.api('tabs.query', {})).map(t => t.id)); }

  // Bis die Seite geladen ist und sich nichts mehr bewegt. „complete“ meldet Chromium erst nach dem letzten Bild: Ein hängender Zähler oder
  // Werbe-Rahmen hielte uns ewig auf. Nach einer Sekunde reicht es, dass der Text da ist
  async warteLaden() {
    await schlaf(50);
    const start = Date.now();
    let t = {};
    while (Date.now() < start + 12000) {
      try {
        t = await this.v.api('tabs.get', this.tab);
        const fertig = t.status === 'complete', da = !fertig && await this.v.seite(this.tab, 'bereit');
        if (!t.pendingUrl && (fertig || da && (this.haengt.has(da) || Date.now() > start + 1000))) {
          if (da) this.haengt.add(da);
          await this.v.seite(this.tab, 'ruhe', [2500]);
          return;
        }
      } catch (e) { if (!(e instanceof Fehler)) throw e; }  // mitten im Seitenwechsel
      await schlaf(150);
    }
    this.v.meldungen.push(t.pendingUrl ? 'Die nächste Seite lädt noch, das hier ist die alte.' : 'Die Seite lädt noch.');
  }

  // Was die Schritte einer Antwort bewirkt haben. Hat sich nach einem Klick noch nichts getan oder steht da „lädt“, kommt gleich noch etwas: kurz warten
  async nachsehen() {
    const bis = Date.now() + this.wirkt, vorher = this.gesehen.get(this.tab) || new Set();
    while (Date.now() < bis && !this.n.rufe.length) {
      try {
        const jetzt = new Set((await this.roh()).zeilen);
        if (!gleich(jetzt, vorher) && ![...jetzt].some(z => !vorher.has(z) && z.length < 80 && LAEDT.test(z))) break;
      } catch (e) { if (!(e instanceof Fehler)) throw e; }  // die Seite wechselt gerade
      await schlaf(100);
      await this.warteLaden();
    }
    this.wirkt = 0;
    await this.vorbereiten();
    const s = await this.stand() + zuViel([...this.gesehen.get(this.tab) || []], this.n.texte.join(' ')), gefragt = this.gefragt;
    this.gefragt = false;
    return s + (gefragt ? '\n(Die Frage ist abgeschickt, beantwortet ist sie nicht: Es ist noch offen. Schreib in den Bericht: Gefragt, die Antwort steht noch aus.)' : '');      // ganz am Ende, den Anfang überlesen kleine Modelle
  }

  // Was auf fast jeder Seite im Weg ist, macht das Programm selbst. Das spart dem Modell mehrere Schritte
  async vorbereiten() {
    try {
      const {zeilen} = await this.roh(), bis = Date.now() + 2000;
      while (this.neu && zeilen.length < 15 && Date.now() < bis && !this.n.rufe.length) {      // leere Hülle: Der Inhalt oder das Cookie-Fenster kommt erst
        await schlaf(200);
        await this.warteLaden();
        if ((await this.roh()).zeilen.length > zeilen.length + 3) break;
      }
      this.neu = false;
      await this.cookies();
      const seite = this.geburt.get(this.tab).get(0);
      if (!this.gerollt.has(seite) && await this.v.seite(this.tab, 'leere') > 2) {
        this.gerollt.add(seite);
        await this.v.seite(this.tab, 'durchrollen');
        await this.warteLaden();
      }
    } catch (e) { if (!(e instanceof Fehler)) throw e; }    // die Seite wechselt gerade: Dann liest sie das Modell eben so, wie sie ist
  }

  // Cookie-Fenster ablehnen. Nicht im Tab des Nutzers, dort entscheidet er selbst. true, wenn eines weg ist
  async cookies() {
    const ids = this.rahmen.get(this.tab), seite = this.geburt.get(this.tab).get(0);
    const wo = async () => (await this.v.seite(this.tab, 'cookies', [], null)).find(x => x.wert && ids.includes(x.rahmen));
    let x;
    if (this.tab === this.v.eigen || this.bleibt.has(seite) || !(x = await wo())) return false;
    const {bekannt} = this;
    this.bekannt = null;
    try {
      const holen = () => this.ort(ids.indexOf(x.rahmen) * RAHMEN + x.wert), geht = o => 'x' in o && !o.verdeckt;
      let o = await holen();
      for (let i = 0; i < 10 && !geht(o); i++) {            // fährt es gerade erst herein?
        await schlaf(150);
        const alt = o;
        o = await holen();
        if (alt.x === o.x && alt.y === o.y) break;
      }
      if (!geht(o) || heikel(o, await this.texte())) return false;
      this.bleibt.add(seite);                               // nur ein Versuch, sonst kostet jeder Schritt fünf Sekunden
      this.n.zeigen('Lehnt die Cookies ab');
      await this.maus(holen);
      for (const bis = Date.now() + 5000; ;) {              // YouTube speichert die Wahl erst und lädt dann neu
        await this.warteLaden();
        await this.roh();
        if (!await wo()) break;
        if (Date.now() > bis) return false;
        await schlaf(150);
      }
    } finally { this.bekannt = bekannt; }
    this.bleibt.delete(seite);                              // vielleicht kommt noch eines
    this.v.meldungen.push('Cookies sind schon abgelehnt.');
    return true;
  }

  // ----- Seite lesen -----
  // Alle Zeilen samt denen aus Rahmen in der Seite. Nummern sind über alle Rahmen eindeutig. alles: auch, was hinter einem Fenster liegt
  async roh(alles = false) {
    const seiten = (await this.v.seite(this.tab, 'lesen', [alles], null)).filter(x => x.wert), teile = new Map(), oben = seiten.find(x => x.rahmen === 0);
    // neue Seite: Rahmen wieder ab 1 zählen, sonst werden die Nummern immer länger
    if (!this.rahmen.has(this.tab) || oben?.wert.geburt !== this.geburt.get(this.tab)?.get(0)) this.rahmen.set(this.tab, [0]);
    const ids = this.rahmen.get(this.tab);
    for (const {rahmen, wert} of seiten) {
      if (!ids.includes(rahmen)) ids.push(rahmen);
      teile.set(wert.pfad.join(), {basis: ids.indexOf(rahmen) * RAHMEN, rahmen, wert});
    }
    if (!teile.has('')) throw new Fehler('Diese Seite lässt sich nicht lesen.');
    this.pfade.set(this.tab, new Map([...teile].map(([p, t]) => [p, t.rahmen])));
    this.geburt.set(this.tab, new Map([...teile.values()].map(t => [t.rahmen, t.wert.geburt])));
    let captcha = [...teile.values()].some(t => t.wert.url.includes('challenges.cloudflare.com') && t.wert.hoehe > 30);
    const zeilen = teil => {
      if (!teil) return [];
      captcha ||= CAPTCHA.test(teil.wert.url);
      return teil.wert.zeilen.flatMap(z => typeof z !== 'string' ? zeilen(teile.get([...teil.wert.pfad, z.rahmen].join()))
        : [z.replace(z.startsWith('Menü: ') ? /\[(\d+)\]/g : /^\[(\d+)\]/, (_, n) => `[${teil.basis + +n}]`)]);
    };
    const alle = zeilen(teile.get('')), hinweis = 'Hier ist ein Captcha. Das löst nur der Nutzer: Benutze den Befehl bitte.';
    if (captcha && !this.v.meldungen.includes(hinweis)) this.v.meldungen.push(hinweis);
    return {seite: teile.get('').wert, zeilen: alle};
  }

  // Was auf der Seite steht. Kennt das Modell sie schon, nur die neuen Zeilen: spart Lesezeit und zeigt, was der letzte Schritt bewirkt hat
  async stand(teil = 1, ganz = false) {
    const t = await this.v.api('tabs.get', this.tab);
    try { await this.n.zutritt(t.url); } catch (e) {        // dorthin umgeleitet: nichts davon zeigen
      if (e instanceof Fehler) await this.wegVon(t);
      throw e;
    }
    if (!t.url.startsWith('http')) return 'Der Tab ist leer. Öffne eine Seite mit öffne.';
    let w, zeilen;
    try {
      ({seite: w, zeilen} = await this.roh());
      await this.v.seite(this.tab, 'zeigen');
    } catch (e) {
      if (!(e instanceof Fehler)) throw e;
      return e.message.includes('error page') ? `${t.url.slice(0, 150)} lädt nicht: Die Adresse stimmt nicht, der Server ist weg oder es gibt kein Internet.`
        : `Die Seite ${t.url.slice(0, 150)} kann nicht gelesen werden (${e.message}). Sieh dir ein bild an.`;
    }
    if (this.freigegeben?.length) {                         // kleine Modelle melden sonst „gesendet“, obwohl Enter nichts abgeschickt hat, oder „Franz hat bestätigt, dass sie noch da ist“
      const da = (await this.texte()).some(t => this.freigegeben.includes(glatt(t.text)));
      if (da) this.v.meldungen.push('Der Text steht noch im Feld. Meldet die Seite nicht, dass er gesendet ist, ist er es auch nicht: Sieh nach, was fehlt, oder klick auf den Knopf zum Senden.');
      else if (this.freigegeben.some(t => t.includes('?'))) this.gefragt = true;
    }
    this.freigegeben = null;
    const alt = this.gesehen.get(this.tab) || new Set(), jetzt = new Set(zeilen), tabs = await this.tabs();
    this.gesehen.set(this.tab, jetzt);
    let kopf = tabs.length > 1 ? `Tab ${tabs.findIndex(x => x.id === this.tab) + 1} von ${tabs.length} · ` : '';
    const wo = [this.tab, w.titel, w.url].join('\n');
    if (this.kopf !== wo) kopf += `${w.titel.slice(0, 100)} · ${w.url.slice(0, 200)} · `;
    this.kopf = wo;
    kopf += `Bildschirm ${w.bild} von ${w.bilder}` + this.v.meldungen.splice(0).map(m => '\n⚠ ' + m).join('');
    if (w.fenster) kopf += '\nEin Fenster liegt über der Seite, nur das zählt gerade:';
    const neu = zeilen.filter(z => !alt.has(z));
    if (!ganz && alt.size && neu.length < zeilen.length / 2) {
      const weg = [...alt].filter(z => !jetzt.has(z)).length;
      return kopf + (!neu.length && !weg ? '\nAuf der Seite hat sich nichts geändert.' : `\nGeändert (der Rest ist wie vorher${weg ? `, ${weg} Zeilen sind weg` : ''}):\n` + neu.join('\n').slice(0, TEIL));
    }
    const teile = [''];
    let n = 0;
    for (const z of zeilen.length ? zeilen : ['(kein Text, sieh dir ein bild an)']) {
      if (n + z.length > TEIL) { teile.push(''); n = 0; }
      teile[teile.length - 1] += z + '\n';
      n += z.length + 1;
    }
    teil = Math.min(Math.max(+teil || 1, 1), teile.length);
    return kopf + '\n' + teile[teil - 1] + (teile.length > 1 ? `(Teil ${teil} von ${teile.length}. Weiter mit „lies ${teil % teile.length + 1}“)` : '');
  }
  async wegVon(t) {
    const tabs = await this.tabs();
    if (t.openerTabId && tabs.length > 1) {
      await this.v.api('tabs.remove', this.tab);
      this.tab = (await this.tabs()).at(-1).id;
      return;
    }
    await this.v.api('tabs.goBack', this.tab).then(() => this.warteLaden(), () => {});
    if (!this.n.darfHin((await this.v.api('tabs.get', this.tab)).url)) await this.v.api('tabs.update', this.tab, {url: 'about:blank'});
  }

  // ----- Elemente finden, Erlaubnis holen -----
  // Ab jetzt gelten nur Nummern und Bildstellen von Seiten, die das Modell schon kennt. Es schickt mehrere Schritte auf einmal: Wechselt beim
  // ersten die Seite, träfe der zweite sonst irgendetwas auf der neuen
  merken() { this.bekannt = {tab: this.tab, seiten: new Map(this.geburt.get(this.tab))}; }
  dieselbe(o, rahmen) {
    if (this.bekannt && (this.tab !== this.bekannt.tab || o.geburt !== this.bekannt.seiten.get(rahmen))) throw new Fehler('Nicht ausgeführt: Inzwischen ist eine andere Seite da. Sieh sie dir zuerst an.');
  }

  // Eine Zeile für den Nutzer: was gerade wirklich passiert
  sagen(was, o) { this.n.zeigen(o ? `${was} ${o.art} ${o.name.replace(/\s*\(ohne .*/, 'ohne Namen').slice(0, 120)}` : was); }

  // Ecke eines Rahmens im Fenster; holt ihn in Sicht
  async lage(p) {
    let x = 0, y = 0;
    const weg = p ? p.split(',') : [];
    for (let i = 0; i < weg.length; i++) {
      const e = await this.v.seite(this.tab, 'rahmenlage', [+weg[i]], this.pfade.get(this.tab).get(weg.slice(0, i).join()));
      if (!e) throw new Fehler('Dieser Teil der Seite ist weg. Lies neu.');
      x += e[0];
      y += e[1];
    }
    return [x, y];
  }

  // Element in Sicht holen. Liefert die Angaben aus seite.js, x/y gelten fürs ganze Fenster
  async ort(nr) {
    const zahl = +String(nr).replace(/[[\] ]/g, '');
    if (!Number.isInteger(zahl) || zahl < 1) throw new Fehler('nr muss die Zahl in den eckigen Klammern sein.');
    const n = zahl % RAHMEN, rahmen = this.rahmen.get(this.tab)?.[Math.floor(zahl / RAHMEN)];
    if (rahmen === undefined) throw new Fehler(`Die Nummer [${nr}] gibt es auf dieser Seite nicht.`);
    const p = [...this.pfade.get(this.tab)].find(([, f]) => f === rahmen)?.[0];
    if (p === undefined) throw new Fehler('Dieses Element gibt es hier nicht mehr. Lies die Seite neu. War es auf der vorigen Seite: öffne zurück');
    await this.lage(p);
    const o = await this.v.seite(this.tab, 'stelle', [n], rahmen);
    this.dieselbe(o, rahmen);
    const [dx, dy] = await this.lage(p);
    if ('x' in o) { o.x += dx; o.y += dy; }
    if (CAPTCHA.test(o.hier)) throw new Fehler('Captchas löst nur der Nutzer. Benutze den Befehl bitte.');
    return {...o, rahmen, pfad: p, n, nr: zahl};
  }

  // Wie ort, aber für eine Stelle auf dem Bild (0 bis 1000)
  async punkt(x, y) {
    const [b, h] = await this.v.seite(this.tab, 'mass'), pfade = this.pfade.get(this.tab) || new Map();
    x = Math.min(Math.max(+x, 0), 1000) * b / 1000;
    y = Math.min(Math.max(+y, 0), 1000) * h / 1000;
    if (Number.isNaN(x + y)) throw new Fehler('X und Y müssen Zahlen von 0 bis 1000 sein.');
    let p = '', dx = 0, dy = 0, rahmen, o;
    for (;;) {
      rahmen = pfade.get(p) ?? 0;
      o = await this.v.seite(this.tab, 'punkt', [x - dx, y - dy], rahmen);
      const tiefer = [p, o.rahmen].filter(t => t !== '').join();
      if (o.rahmen === undefined || !o.lage || !pfade.has(tiefer)) break;
      p = tiefer;
      dx += o.lage[0];
      dy += o.lage[1];
    }
    this.dieselbe(o, rahmen);
    if (CAPTCHA.test(o.hier || '')) throw new Fehler('Captchas löst nur der Nutzer. Benutze den Befehl bitte.');
    return {name: '', art: 'Fläche', hier: '', ...o, x, y};
  }

  // Schreibfelder der Seite. Einfache Felder nur, wenn das Modell selbst hineingeschrieben hat
  async texte() { return (await this.v.seite(this.tab, 'texte', [], null)).flatMap(x => x.wert || []).filter(t => t.nachricht || t.getippt); }

  // Heikles nur mit Klick des Nutzers. Ändert sich die Seite, während er überlegt, fragen wir mit dem neuen Stand nochmal
  async darf(holen, enter = false) {
    for (let gezeigt; ;) {
      const o = await holen(), texte = await this.texte(), grund = heikel(o, texte, enter), stand = JSON.stringify([o.name, o.art, texte.map(t => t.text)]);
      if (!grund || stand === gezeigt) return o;
      if (this.n.abgelehnt.includes(stand)) throw new Fehler(NEIN);
      gezeigt = stand;
      if ('x' in o) await this.v.seite(this.tab, 'zeigen', [o.x, o.y]);
      const t = await this.v.api('tabs.get', this.tab), voll = texte.filter(x => x.text);
      const text = `Auf ${domain(t.url)}: ${enter ? 'Eingabetaste in' : 'Klick auf'} ${o.art} ${o.name}\nSeite: ${t.title}` + voll.map(x => `\n\n${x.feld.replace(/^[„“]+|[„“]+$/g, '')}\n${x.text}`).join('');
      if (await this.n.fragen(voll.length ? 'Darf Qwen das abschicken?' : 'Darf Qwen das?', `${text}\n\n${grund}`) !== 'Erlauben') {
        this.n.abgelehnt.push(stand);
        throw new Fehler(NEIN);
      }
      this.n.geschickt.push(...voll.map(x => glatt(x.text)).filter(t => t.length > 20));
      this.freigegeben = voll.map(x => glatt(x.text));
    }
  }

  mausEreignis(type, x, y, mehr = {}) { return this.v.cdp(this.tab, 'Input.dispatchMouseEvent', {type, x, y, ...mehr}); }

  // Echter Mausklick auf das, was holen() liefert
  async maus(holen, klicks = 1) {
    let o = await holen();
    await this.v.seite(this.tab, 'zeigen', [o.x, o.y]);
    await schlaf(150);                                      // damit man den Mauszeiger ankommen sieht
    for (let i = 0; i < 15; i++) {                          // Menüs klappen beim Bewegen auf, Cookie-Fenster fahren erst herein: warten, bis das Ziel stillsteht
      await this.mausEreignis('mouseMoved', o.x, o.y);
      const alt = o;
      o = await holen();
      if (Math.abs(alt.x - o.x) + Math.abs(alt.y - o.y) <= 2) break;
      await schlaf(100);
    }
    for (let i = 1; i <= klicks; i++) {
      for (const [typ, buttons] of [['mousePressed', 1], ['mouseReleased', 0]]) await this.mausEreignis(typ, o.x, o.y, {button: 'left', buttons, clickCount: i});
    }
  }

  // ----- Befehle des Modells -----
  async oeffnen({url}) {
    url = url.trim().replaceAll(' ', '%20');
    const zurueck = /^(zurück|zurueck|back)$/i.test(url);
    if (zurueck) this.sagen('Geht eine Seite zurück');
    else {
      if (!/^[a-z][a-z0-9+.-]*:(?!\d)/i.test(url)) url = (/^(localhost|[\d.]+)(:|\/|$)/.test(url) ? 'http://' : 'https://') + url;
      if (!/^https?:\/\//i.test(url)) throw new Fehler('Nur Adressen mit http oder https.');
      if (!domain(url)) throw new Fehler('Diese Adresse stimmt nicht.');
      await this.n.zutritt(url);
      this.sagen('Öffnet ' + url.replace(/^https?:\/\/(www\.)?/, '').slice(0, 100));
      if (heikel({name: 'x', art: 'Link', link: url}) && await this.n.fragen('Darf Qwen das?', `Diese Adresse öffnen:\n${url}\n\nSie klingt nach Abschicken, Bestätigen oder Löschen.`) !== 'Erlauben') throw new Fehler(NEIN);
      if (this.tab === this.v.eigen && domain(url) !== domain((await this.v.api('tabs.get', this.tab)).url)) await this.tabBefehl({aktion: 'neu'});      // die Seite des Nutzers bleibt offen
    }
    await (zurueck ? this.v.api('tabs.goBack', this.tab) : this.v.api('tabs.update', this.tab, {url}));
    this.neu = true;
    await this.warteLaden();
  }

  async lesen({teil = 1} = {}) {
    await this.warteLaden();
    await this.vorbereiten();
    return this.stand(teil, true);
  }

  // Nummern der Links, die beim Scrollen nach prüfe dazugekommen sind und wie die geprüften Treffer aussehen. Das Modell übersieht sie sonst und hält alles für geprüft
  async dazugekommen({urls, zeilen: alt}) {
    const stamm = url => url.replace(/\?.*/, '').replace(/[^/]*\/?$/, ''), wie = new Set(urls.map(stamm)), neu = [];
    for (const z of this.gesehen.get(this.tab) || []) {
      const nr = !alt.has(z) && neu.length < 20 && /^\[(\d+)\] Link /.exec(z)?.[1];
      if (!nr) continue;
      const {link = ''} = await this.ort(nr).catch(e => { if (e instanceof Fehler) return {}; throw e; });
      if (wie.has(stamm(link)) && !urls.includes(link)) neu.push(nr);
    }
    return neu;
  }

  // Mehrere Treffer einer Liste nacheinander in einem eigenen Tab öffnen: liefert je {nr, titel, url, text}. Die Liste bleibt, wie sie ist
  async *treffer(nummern) {
    const ziele = [], keine = [], liste = this.tab, ohneNr = z => /^(\[|Menü: )/.test(z) ? z.replace(/\[\d+\] /g, '') : z;
    const links = [...this.gesehen.get(this.tab) || []].map(z => +/^\[(\d+)\] Link /.exec(z)?.[1]).filter(Boolean).sort((a, b) => a - b);
    const alle = new Set([...String(nummern).matchAll(/(\d+)(?:\]?\s*(?:-|–|bis)\s*\[?(\d+))?/g)].flatMap(([, von, bis]) => bis ? links.filter(l => l >= +von && l <= +bis) : +von));
    for (const nr of alle) {
      const o = await this.ort(nr);
      if (!o.link.startsWith('http') || heikel(o)) { keine.push(`[${nr}]`); continue; }
      if (ziele.some(([, url]) => url === o.link)) continue;      // Bild und Titel führen oft zum selben Angebot
      if (ziele.length === 20) { this.v.meldungen.push(`Geprüft ist nur bis [${ziele.at(-1)[0]}]. Prüf danach den Rest.`); break; }
      await this.n.zutritt(o.link);
      ziele.push([nr, o.link]);
    }
    if (!ziele.length) throw new Fehler(`${keine.join(', ') || nummern}: Da ist kein Link zu einem Treffer.`);
    if (keine.length) this.v.meldungen.push(`Nicht geprüft, weil kein Link zu einem Treffer: ${keine.join(', ')}`);
    const menue = new Set((await this.roh()).zeilen.filter(z => /^(\[|Menü: )/.test(z)).map(ohneNr));      // steht auch auf jeder Trefferseite, kostet nur Lesezeit
    await this.uebernehmen((await this.v.api('tabs.create', {url: 'about:blank', openerTabId: liste})).id);
    const eigener = this.tab;
    try {
      for (const [nr, url] of ziele) {
        if (this.n.rufe.length) break;
        await this.v.api('tabs.update', this.tab, {url});
        await this.warteLaden();
        const da = (await this.v.api('tabs.get', this.tab)).url;
        if (!this.n.darfHin(da)) { yield {nr, titel: url, url, text: `(führt zu ${domain(da)}, nicht gelesen)`}; continue; }
        let e;
        try { e = await this.roh(true); } catch (f) {
          if (!(f instanceof Fehler)) throw f;
          yield {nr, titel: url, url, text: `(${f.message})`};
          continue;
        }
        await this.v.seite(this.tab, 'zeigen');
        await this.v.seite(this.tab, 'scrollen', ['runter', null]);
        yield {nr, titel: e.seite.titel, url, text: e.zeilen.filter(z => ohneNr(z) === z || !menue.has(ohneNr(z))).map(ohneNr).join('\n').slice(0, 8000)};
      }
    } finally {
      await chrome.tabs.remove(eigener).catch(() => {});    // hat ihn der Nutzer schon zugemacht, zählt trotzdem, was bis dahin geprüft ist
      this.tab = liste;
      if (!this.n.halt) await this.vor();
    }
  }

  async klicken({nr, x, y, art = 'einfach'}) {
    const holen = () => angegeben(nr) ? this.ort(nr) : this.punkt(x, y);
    if (!angegeben(nr) && !(angegeben(x) && angegeben(y))) throw new Fehler('Gib nr an, oder x und y.');
    if (art === 'ziehen') {
      const o = await this.darf(() => this.ort(nr)), z = await this.punkt(x, y);
      this.sagen('Zieht', o);
      await this.mausEreignis('mouseMoved', o.x, o.y);
      await this.mausEreignis('mousePressed', o.x, o.y, {button: 'left', buttons: 1, clickCount: 1});
      for (let i = 1; i <= 8; i++) await this.mausEreignis('mouseMoved', o.x + (z.x - o.x) * i / 8, o.y + (z.y - o.y) * i / 8, {button: 'left', buttons: 1});
      await this.mausEreignis('mouseReleased', z.x, z.y, {button: 'left', buttons: 0, clickCount: 1});
      this.wirkt = 1200;
      return this.warteLaden();
    }
    let o = art === 'zeigen' && angegeben(nr) ? await this.ort(nr) : await this.darf(holen);
    if (o.typ?.startsWith('select') && art !== 'zeigen') throw new Fehler(`Das ist eine Auswahl. Schreib den gewünschten Eintrag hinein: schreib ${angegeben(nr) ? nr : 'NR'} EINTRAG`);      // klappt außerhalb der Seite auf
    if (o.verdeckt && await this.cookies()) o = await this.darf(holen);      // kam erst, als das Modell die Seite schon gelesen hatte
    if (o.verdeckt) throw new Fehler(`[${nr}] liegt hinter etwas anderem: ${o.verdeckt}. Schließ das zuerst oder nimm das.`);
    this.sagen(art === 'zeigen' ? 'Zeigt auf' : 'Klickt auf', o);
    this.geklickt = o.nr;
    if (art !== 'zeigen' && o.link?.startsWith('http') && o.link !== o.hier) {      // kleine Modelle öffnen sonst zehnmal denselben Treffer
      if (this.besucht.has(o.link)) this.v.meldungen.push('Diesen Link hast du schon einmal geöffnet. Mehrere Treffer prüfst du mit: > prüfe NR NR NR: FRAGE');
      this.besucht.add(o.link);
    }
    const vorher = await this.alleTabs();
    if (o.ohneOrt) await this.v.seite(this.tab, 'klick', [o.n], o.rahmen);
    else if (art === 'zeigen') {
      await this.v.seite(this.tab, 'zeigen', [o.x, o.y]);
      await this.mausEreignis('mouseMoved', o.x, o.y);
    } else await this.maus(holen, art === 'doppelt' ? 2 : 1);
    this.wirkt = 1200;
    await this.warteLaden();
    await this.neueTabs(vorher);
    if (this.v.dateiwunsch) { this.v.dateiwunsch = null; return 'Die Seite will eine Datei. Benutze hochladen mit dieser Nummer.'; }
  }

  async schreiben({nr, text = '', enter = '', feld = false}) {
    text = String(text);
    const zeilen = [...this.gesehen.get(this.tab) || []], felder = zeilen.filter(z => EINGABE.test(z)), welche = felder.length ? ` Eingabefelder hier: ${felder.slice(0, 6).map(z => z.slice(0, 60)).join(' · ')}` : '';
    if (feld && angegeben(nr) && +String(nr).replace(/\D/g, '') > Math.max(0, ...zeilen.join().matchAll(/\[(\d+)\]/g).map(m => +m[1]))) [text, nr] = [`${nr} ${text}`.trim(), ''];      // „schreib 390 Duke“: Die Zahl gehört zum Text
    if (feld && !angegeben(nr)) {                           // kleine Modelle vergessen die Nummer
      const f = await this.aktiv();
      nr = this.geklickt && f?.n === this.geklickt % RAHMEN && FELDER.includes(f.art) ? this.geklickt : felder.length === 1 && EINGABE.exec(felder[0])[1];      // gerade angeklickt, sonst das einzige der Seite
      if (!nr) throw new Fehler(`In welches Feld? So geht es: schreib NR TEXT.${welche}`);
    }
    const o = angegeben(nr) ? await this.ort(nr) : await this.aktiv();      // ohne Nummer: Google Docs, Zeichenprogramme. Der Klick hinein hat das unsichtbare Schreibfeld aktiviert
    if (!angegeben(nr) && !FELDER.includes(o?.art)) throw new Fehler('Es ist kein Schreibfeld aktiv. Klick zuerst hinein (nr, oder x und y auf dem Bild).');
    if (o.heimlich) throw new Fehler(HEIMLICH);
    if (o.art !== 'Auswahl' && !FELDER.includes(o.art)) throw new Fehler(`[${nr}] ist kein Eingabefeld, sondern: ${o.art} ${o.name}. Zum Anklicken: > klick ${nr}.${welche}`);
    text = ohneSchild(text, o);
    const schon = this.n.geschickt.indexOf(glatt(text));
    if (schon >= 0 && !(await this.texte()).some(t => glatt(t.text) === glatt(text))) {      // geht das Fenster nach dem Senden von selbst zu, schickt ein kleines Modell alles nochmal
      this.n.geschickt.splice(schon, 1);
      throw new Fehler('Genau diesen Text hast du schon abgeschickt. Bist du damit fertig, dann fertig. Soll er noch an jemand anderen, schreib ihn nochmal.');
    }
    this.sagen(`Schreibt „${text.split(/\s+/).join(' ').slice(0, 80)}“ in`, o);
    if (!angegeben(nr)) for (const c of text) await this.druecken(c);
    else if (await this.v.seite(this.tab, 'setzen', [o.n, text], o.rahmen) === null) {
      if (o.verdeckt) throw new Fehler(`[${nr}] liegt hinter etwas anderem: ${o.verdeckt}.`);
      await this.maus(() => this.ort(nr));
      await schlaf(150);
      const f = await this.aktiv();
      if (f?.heimlich) throw new Fehler(HEIMLICH);
      if (f?.art !== 'Auswahl' && !FELDER.includes(f?.art)) throw new Fehler('Das Feld nimmt keinen Text an. Klick es an und lies die Seite neu.');
      await this.tastenEreignis('rawKeyDown', {key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65, modifiers: 2, commands: ['selectAll']});
      await this.tastenEreignis('keyUp', {key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65, modifiers: 2});
      await this.v.seite(this.tab, 'alles', [], f.rahmen);
      if (text) {
        await this.v.cdp(this.tab, 'Input.insertText', {text});
        for (const typ of ['rawKeyDown', 'keyUp']) await this.tastenEreignis(typ, {key: 'Shift', code: 'ShiftLeft', windowsVirtualKeyCode: 16});      // einfache Seiten suchen erst bei onkeyup
      } else await this.druecken('Backspace');
    }
    await this.v.seite(this.tab, 'getippt', [o.n, text], o.rahmen);
    if (/^(ja|true|1|enter)$/i.test(enter)) return this.taste({taste: 'Enter'});
    await this.warteLaden();
  }
  async aktiv() { const x = (await this.v.seite(this.tab, 'aktiv', [], null)).find(e => e.wert); return x && {...x.wert, rahmen: x.rahmen}; }
  tastenEreignis(type, a) { return this.v.cdp(this.tab, 'Input.dispatchKeyEvent', {type, ...a}); }

  // Eine Taste oder ein Zeichen. Eine neue Zeile im Text ist Umschalt+Enter: Enter allein schickt in Chats ab
  async druecken(t) {
    const neueZeile = t === '\n', [vk, text] = TASTEN[neueZeile ? 'Enter' : t] || [/^[a-z0-9]$/i.test(t) ? t.toUpperCase().charCodeAt(0) : 0, t];
    const a = {key: neueZeile ? 'Enter' : t === 'Space' ? ' ' : t, windowsVirtualKeyCode: vk, ...neueZeile ? {modifiers: 8, code: 'Enter'} : TASTEN[t] ? {code: t} : {}};
    await this.tastenEreignis(text ? 'keyDown' : 'rawKeyDown', text ? {...a, text} : a);
    await this.tastenEreignis('keyUp', a);
  }

  async taste({taste}) {
    if (/^\d+$/.test(taste)) return this.klicken({nr: taste});      // „taste 23“ meint den Knopf 23
    const t = TASTENNAMEN.find(k => k.toLowerCase() === String(taste).replaceAll(' ', '').toLowerCase());
    if (!t) throw new Fehler('Diese Taste geht nicht. Möglich: ' + TASTENNAMEN.join(', '));
    const f = await this.aktiv(), imFeld = FELDER.includes(f?.art);
    if (f && (t === 'Enter' || t === 'Space' && !imFeld)) await this.darf(async () => await this.aktiv() || f, t === 'Enter');      // Enter schickt ab, Leertaste drückt den markierten Knopf
    if ((t === 'Delete' || t === 'Backspace') && !imFeld) throw new Fehler('Diese Taste geht nur in einem Feld, sonst löscht sie vielleicht etwas. Benutze den Knopf der Seite.');
    this.sagen('Drückt ' + ({Enter: 'die Eingabetaste', Space: 'die Leertaste'}[t] || t));
    const vorher = await this.alleTabs();
    await this.druecken(t);
    this.wirkt = t === 'Enter' || t === 'Space' ? 1200 : 0;
    await this.warteLaden();
    await this.neueTabs(vorher);
  }

  async scrollen({richtung = 'runter', nr}) {
    const o = angegeben(nr) ? await this.ort(nr) : {rahmen: 0, n: null};
    richtung = richtung.toLowerCase();
    this.sagen('Scrollt ' + ({anfang: 'zum Anfang', ende: 'ans Ende'}[richtung] || richtung));
    const ging = await this.v.seite(this.tab, 'scrollen', [richtung, o.n], o.rahmen);
    this.wirkt = ging ? 700 : 0;                            // lädt vielleicht weitere Treffer nach
    await this.warteLaden();
    if (!ging) return 'Hier geht es nicht weiter, das war alles.';
  }

  // Bis sich auf der Seite etwas ändert, höchstens so lange. Es zählt, was das Modell zuletzt gesehen hat: Während es überlegt, lädt die Seite oft schon fertig
  async warten({sekunden = 10}) {
    const bis = Date.now() + Math.min(Math.max(+sekunden, 1), 60) * 1000, vorher = this.gesehen.get(this.tab);
    try {
      while (vorher && Date.now() < bis && !this.n.rufe.length && gleich(new Set((await this.roh()).zeilen), vorher)) await schlaf(200);
    } catch (e) { if (!(e instanceof Fehler)) throw e; }    // die Seite wechselt gerade
    await this.warteLaden();
  }

  async bild({nr, fuerNutzer}) {
    const o = angegeben(nr) ? await this.ort(nr) : {};
    let clip;
    if ('x' in o) {
      const [bx, by, bw, bh] = await this.v.seite(this.tab, 'lage', [o.n], o.rahmen), [dx, dy] = await this.lage(o.pfad);
      const {pageX, pageY, zoom: z = 1} = (await this.v.cdp(this.tab, 'Page.getLayoutMetrics')).cssVisualViewport;      // der Ausschnitt zählt ab dem Seitenanfang und ohne Zoom
      clip = {x: (bx + dx + pageX) * z, y: (by + dy + pageY) * z, width: Math.max(bw, 20) * z, height: Math.max(bh, 20) * z, scale: 1};
    }
    await this.v.seite(this.tab, 'verstecken', [true]);
    let daten;
    try { ({data: daten} = await this.v.cdp(this.tab, 'Page.captureScreenshot', {format: 'png', ...clip && {clip}})); } finally { await this.v.seite(this.tab, 'verstecken', [false]); }
    daten = 'data:image/png;base64,' + daten;
    if (fuerNutzer) this.n.bild(daten);
    return [`Das Bild${clip ? ` von [${nr}]` : ' vom sichtbaren Teil der Seite'} kommt in der nächsten Nachricht.`, await verkleinern(daten, clip ? 768 : 1024)];
  }

  async tabBefehl({aktion, nummer, url}) {
    let tabs = await this.tabs();
    aktion = aktion.toLowerCase();
    if (aktion === 'neu') {
      if (url) await this.n.zutritt(/^https?:/i.test(url) ? url : 'https://' + url);
      this.tab = (await this.v.api('tabs.create', {url: 'about:blank'})).id;
      await this.v.api('tabs.group', {tabIds: [this.tab], groupId: this.gruppe});
      return url ? this.oeffnen({url}) : 'Neuer leerer Tab.';
    }
    if (aktion === 'wechseln' || aktion === 'schließen') {
      let i = (+nummer || 0) - 1;
      if (!tabs[i]) throw new Fehler('Diesen Tab gibt es nicht.');
      if (aktion === 'schließen') {
        if (tabs.length === 1 || tabs[i].id === this.v.eigen) throw new Fehler('Dieser Tab bleibt offen.');
        await this.v.api('tabs.remove', tabs[i].id);
        tabs = await this.tabs();
        const jetzt = tabs.findIndex(t => t.id === this.tab);
        i = jetzt >= 0 ? jetzt : Math.min(i, tabs.length - 1);
      }
      this.tab = tabs[i].id;
      await this.vor();
      this.gesehen.delete(this.tab);
    }
    return 'Tabs:\n' + (await this.tabs()).map((t, i) => `${i + 1}. ${t.url.startsWith('http') ? `${t.title.slice(0, 80)} · ${t.url.slice(0, 120)}` : 'leer'}${t.id === this.tab ? ' (aktiv)' : ''}`).join('\n');
  }

  async konsole() {
    this.v.konsole = [];
    for (const m of ['Log', 'Runtime']) {                   // beim Einschalten kommt alles seit dem Laden der Seite
      await this.v.cdp(this.tab, m + '.enable');
      await this.v.cdp(this.tab, m + '.disable');
    }
    return this.v.konsole.slice(-30).map(z => z.slice(0, 400)).join('\n') || 'Keine Fehlermeldungen.';
  }

  async notieren({text, nr}) {
    const url = angegeben(nr) && (await this.ort(nr)).link || (await this.v.api('tabs.get', this.tab)).url;
    text = text.trim();
    if (!this.n.notizen.some(n => n.text === text && n.url === url)) this.n.notizen.push({text, url});
    return `Notiert (Nummer ${this.n.notizen.length}): ${url}`;
  }

  // Die Datei wählt immer der Nutzer: Eine Erweiterung kommt an keine Datei heran, die er nicht selbst ausgesucht hat
  async hochladen({nr, was = ''}) {
    const o = await this.ort(nr), t = await this.v.api('tabs.get', this.tab);
    const dateien = await this.n.fragen('Datei hochladen?', `${was ? was + '\n\n' : ''}Auf ${domain(t.url)}, Seite: ${t.title}`, ['Datei wählen', 'Nein'], {datei: true});
    if (dateien === 'Nein') throw new Fehler(NEIN);
    const inhalt = await Promise.all([...dateien].map(async f => ({name: f.name, typ: f.type, daten: (await alsAdresse(f)).split(',')[1] || ''})));
    if (o.art === 'Datei-Feld') await this.v.seite(this.tab, 'dateien', [o.n, inhalt], o.rahmen);
    else {                                                  // Knopf, der die Dateiauswahl öffnet
      this.v.dateiwunsch = null;
      await this.maus(() => this.ort(nr));
      for (const bis = Date.now() + 3000; !this.v.dateiwunsch && Date.now() < bis;) await schlaf(50);
      if (!this.v.dateiwunsch) throw new Fehler('Hier geht keine Dateiauswahl auf.');
      const {object} = await this.v.cdp(this.tab, 'DOM.resolveNode', {backendNodeId: this.v.dateiwunsch});
      this.v.dateiwunsch = null;
      await this.v.cdp(this.tab, 'Runtime.callFunctionOn', {objectId: object.objectId, arguments: [{value: inhalt}], functionDeclaration: `function(l) {
        const d = new DataTransfer();
        for (const {name, typ, daten} of l) d.items.add(new File([Uint8Array.from(atob(daten), c => c.charCodeAt(0))], name, {type: typ}));
        this.files = d.files;
        for (const e of ['input', 'change']) this.dispatchEvent(new Event(e, {bubbles: true}));
      }`});
    }
    this.wirkt = 1200;
    await this.warteLaden();
    return `Hochgeladen: ${inhalt.map(f => f.name).join(', ')}`;
  }

  async bitten({text}) {
    if (await this.n.fragen('Qwen braucht dich im Browser', text, ['Erledigt', 'Abbrechen'], {minuten: 30}) !== 'Erledigt') throw new Fehler('Der Nutzer macht das nicht. Beende den Auftrag mit fertig und sag, was fehlt.');
    await this.warteLaden();
    return 'Der Nutzer sagt: erledigt.';
  }

  // Mit der Suchmaschine, die im Browser eingestellt ist
  async websuche({anfrage}) {
    if (this.tab === this.v.eigen) await this.tabBefehl({aktion: 'neu'});
    const vorher = (await this.v.api('tabs.get', this.tab)).url;
    await this.v.api('search.query', {text: anfrage, tabId: this.tab});
    for (const bis = Date.now() + 5000; Date.now() < bis;) {
      const t = await this.v.api('tabs.get', this.tab), ziel = t.pendingUrl || t.url;
      if (ziel !== vorher && ziel.startsWith('http')) { this.n.erlaubt.add(domain(ziel)); break; }
      await schlaf(50);
    }
    this.neu = true;
    await this.warteLaden();
  }
}

export const alsAdresse = b => new Promise((gut, schlecht) => { const l = new FileReader(); l.onload = () => gut(l.result); l.onerror = () => schlecht(l.error); l.readAsDataURL(b); });
// Weniger Punkte liest das Modell schneller, kleine Schrift bleibt bei 1024 lesbar
export async function verkleinern(bild, seite) {
  const b = await createImageBitmap(typeof bild === 'string' ? await (await fetch(bild)).blob() : bild), f = Math.min(1, seite / Math.max(b.width, b.height));
  const c = new OffscreenCanvas(Math.max(1, Math.round(b.width * f)), Math.max(1, Math.round(b.height * f))), x = c.getContext('2d');
  x.imageSmoothingQuality = 'high';
  x.drawImage(b, 0, 0, c.width, c.height);
  return alsAdresse(await c.convertToBlob({type: 'image/png'}));
}
