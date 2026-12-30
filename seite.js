// Läuft in jeder Seite und jedem Rahmen, aber in einer eigenen Welt: Die Seite kommt an nichts davon heran.
// lesen() macht aus der Seite Text mit Nummern für alles Bedienbare, stelle() sagt, wo geklickt werden muss.
(() => {
  if (globalThis.qwen) return;
  const nummern = new WeakMap(), elemente = new Map();      // bleiben gleich, solange das Element lebt
  const steckbriefe = new Map();                            // Nummer -> Art, Name und Ziel, falls die Seite das Element neu baut
  const getipptes = new WeakSet(), geschrieben = new Set();   // was Qwen getippt hat: Felder, und der Text, falls die Seite ihr Feld neu baut
  const geburt = Math.random();                             // jede neue Seite hat eine andere und zählt ihre Nummern wieder ab 1
  let letzte = 0, huelle, pfeil, erkannt;

  const kurz = (t, n = 220) => { t = (t || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t; };
  const ROLLEN = {button: 'Knopf', link: 'Link', checkbox: 'Kästchen', switch: 'Kästchen', menuitemcheckbox: 'Kästchen', radio: 'Auswahlpunkt', menuitemradio: 'Auswahlpunkt',
    tab: 'Reiter', option: 'Eintrag', menuitem: 'Eintrag', treeitem: 'Eintrag', combobox: 'Auswahl', textbox: 'Textfeld', searchbox: 'Suchfeld', slider: 'Regler', spinbutton: 'Zahlenfeld'};
  const TYPEN = {checkbox: 'Kästchen', radio: 'Auswahlpunkt', submit: 'Knopf', button: 'Knopf', image: 'Knopf', reset: 'Knopf', file: 'Datei-Feld', range: 'Regler', search: 'Suchfeld',
    password: 'Passwortfeld', number: 'Zahlenfeld', date: 'Datumsfeld', time: 'Zeitfeld', 'datetime-local': 'Datumsfeld', month: 'Monatsfeld', week: 'Wochenfeld', color: 'Farbfeld'};

  // Bausteine (Web Components): Der Schatten zählt auch, wenn er geschlossen ist. Text und Knöpfe stecken oft über <slot> ineinander, darum hier immer
  // der Weg, den man sieht, und nicht der im Quelltext.
  const wurzel = e => e.shadowRoot || (e instanceof HTMLElement ? chrome.dom.openOrClosedShadowRoot(e) : null);
  const steckplatz = new WeakMap();                         // assignedSlot verschweigt geschlossene Schatten
  const eltern = e => e.assignedSlot || steckplatz.get(e) || e.parentElement || e.getRootNode().host;
  function* alle(w = document) { for (const e of w.querySelectorAll('*')) if (e !== huelle) { yield e; const s = wurzel(e); if (s) yield* alle(s); } }
  const text = e => (e.innerText ?? e.textContent) + (e.getRootNode() === document ? '' : [...e.querySelectorAll('slot')].flatMap(s => s.assignedNodes({flatten: true})).map(n => ' ' + (n.innerText ?? n.data ?? '')).join(''));
  const index = e => [...Array(window.length).keys()].find(i => window[i] === e.contentWindow) ?? -1;        // Rahmen in einem Schatten stehen nicht in window

  const schreibbar = e => e.isContentEditable && !e.parentElement?.isContentEditable;
  const feld = e => /^(INPUT|TEXTAREA|SELECT)$/.test(e.tagName) || schreibbar(e);

  const NUR_TEXT = /^(P|H\d|UL|OL|SECTION|ARTICLE|MAIN|BODY|FORM|TABLE)$/;       // Vorlesehilfen machen auch Text mit der Tabulatortaste erreichbar
  // Schön gestaltete Kästchen: Das echte <input> ist oft ganz versteckt, bedient wird die Beschriftung
  const vertritt = e => e.tagName === 'LABEL' && /^(checkbox|radio)$/.test(e.control?.type) && !e.control.checkVisibility({visibilityProperty: true}) ? e.control : null;
  const ganzeSeite = e => e === document.body || e.offsetHeight > innerHeight * 1.5 && e.offsetWidth > innerWidth * .9 && e.querySelectorAll('a[href],button,input').length > 4;

  function art(e) {
    const t = e.tagName, r = e.getAttribute('role');
    if (t === 'INPUT') return r === 'combobox' ? 'Suchfeld' : TYPEN[e.type] || 'Feld';
    if (t === 'SELECT') return 'Auswahl';
    if (t === 'TEXTAREA' || schreibbar(e)) return 'Textfeld';
    if (ROLLEN[r]) return ROLLEN[r];
    if (t === 'A' && e.hasAttribute('href')) return 'Link';
    if (t === 'BUTTON' || t === 'SUMMARY') return 'Knopf';
    if (vertritt(e)) return TYPEN[e.control.type];
    if (t === 'IMG' || t === 'VIDEO' || t === 'CANVAS') { const b = e.getBoundingClientRect(); if (b.width >= 120 && b.height >= 80) return t === 'IMG' ? 'Bild' : t === 'VIDEO' ? 'Video' : 'Zeichenfläche'; return ''; }
    const zeiger = getComputedStyle(e).cursor === 'pointer';
    if (e.hasAttribute('onclick') || (e.tabIndex >= 0 && e.hasAttribute('tabindex') && (zeiger || !NUR_TEXT.test(t)))
      || zeiger && eltern(e) && getComputedStyle(eltern(e)).cursor !== 'pointer' && t !== 'LABEL') return ganzeSeite(e) ? '' : 'Klickfläche';
    return '';
  }

  function name(e) {
    const mitText = t => /[\p{L}\d]/u.test(t || '') ? t : '';              // „♡“ allein sagt nichts
    const baum = e.getRootNode(), dran = (e.getAttribute('aria-labelledby') || '').split(/\s+/).map(i => i && baum.getElementById?.(i)?.innerText).filter(Boolean).join(' ');
    const n = kurz(dran || e.getAttribute('aria-label') || [...(e.labels || [])].map(l => l.innerText).join(' ') || (feld(e) ? '' : mitText(text(e)))
      || e.placeholder || e.getAttribute('data-placeholder') || e.getAttribute('aria-placeholder') || e.title || e.alt
      || (/^(submit|button|reset)$/.test(e.type) && e.value) || [...e.querySelectorAll('[aria-label],[title],img[alt],svg title')].map(x => x.getAttribute('aria-label') || x.title || x.alt || x.textContent).find(Boolean)
      || baum.host?.getAttribute('aria-label') || baum.host?.getAttribute('label') || (feld(e) ? '' : text(e)));
    if (n) return '„' + n + '“';
    // Lupe ohne Beschriftung neben einem Suchfeld
    const f = e.closest('form,[role=search]');
    if (/^(submit|image)$/.test(e.type) && (f?.matches('[role=search],[action*="search" i],[action*="such" i]') || f?.querySelector('input[type=search],[role=searchbox]')) && f.querySelectorAll('button,[type=submit],[type=image]').length === 1) return '„Suchen“';
    const hinweis = kurz(intern(e, true), 40);
    return hinweis ? '(ohne Beschriftung, intern: ' + hinweis + ')' : '(ohne Beschriftung)';
  }
  // Wie der Programmierer das Element genannt hat. knapp: nur, was dem Modell etwas sagt. „css-1x2y3z“, „btn“ und „flex items-center“ tun das nicht
  const intern = (e, knapp) => [e.dataset?.testid, e.name, e.id, e.querySelector('use')?.getAttribute('href')?.split('#')[1], ...(e.getAttribute('class') || '').split(/\s+/).filter(k => !knapp
    || /^-*[a-z]{2,}([-_]+[a-z]{2,})*$/.test(k) && !/^(css|sc|flex|grid|inline|block|relative|absolute|items|justify|cursor|rounded|bg|text|border|shadow|transition|duration|overflow|font|outline|group|size)(-|$)|^(btn|button|icon)(-(primary|secondary|outline|default|light|dark|link|icon|button|small|large|sm|lg|md))*$/.test(k))].filter(Boolean).join(' ');

  // Was in einem Feld steht. Passwörter nie herausgeben.
  function wert(e) {
    if (e.type === 'password') return e.value ? '(ausgefüllt)' : '';
    if (e.tagName === 'SELECT') return [...e.selectedOptions].map(o => o.text.trim()).join(', ');
    if (e.type === 'file') return [...e.files].map(f => f.name).join(', ');
    return schreibbar(e) ? e.innerText.trim() : e.value ?? '';
  }

  function beschreibe(e, a) {
    let s = a + ' ' + name(e);
    if (/^(checkbox|radio)$/.test(e.type) || /^(Kästchen|Auswahlpunkt)$/.test(a)) s += (e.checked ?? vertritt(e)?.checked ?? e.getAttribute('aria-checked') === 'true') ? ' ☑' : ' ☐';
    else if (feld(e) && a !== 'Knopf') { const w = kurz(wert(e), 400); s += w ? ' = „' + w + '“' : ' (leer)'; }
    if (e.tagName === 'SELECT') s += ' Möglich: ' + [...e.options].slice(0, 40).map(o => kurz(o.text, 40)).join(' | ');
    if (e.type === 'range') s += ` (${e.min || 0} bis ${e.max || 100})`;
    if (e.getAttribute('aria-expanded') === 'true') s += ' (offen)';
    if (e.getAttribute('aria-pressed') === 'true' || e.getAttribute('aria-selected') === 'true' || (e.getAttribute('aria-current') || 'false') !== 'false') s += ' (aktiv)';
    if ((vertritt(e) || e).disabled || e.getAttribute('aria-disabled') === 'true') s += ' (gesperrt)';
    if (e.required && !wert(e)) s += ' (Pflicht)';
    return s;
  }

  function nummer(e) {
    if (!nummern.has(e)) { nummern.set(e, ++letzte); elemente.set(letzte, new WeakRef(e)); }
    steckbriefe.set(nummern.get(e), steckbrief(e));
    return nummern.get(e);
  }
  const steckbrief = e => [art(e), name(e), e.href || ''].join('\n');

  function sichtbar(e, st) {
    if (e.type === 'file') return true;             // steckt fast immer unsichtbar hinter einem schönen Knopf
    if (st.display === 'contents') return true;
    if (!e.checkVisibility()) return false;
    if (e === document.body) return true;
    const r = e.getBoundingClientRect();
    if (r.width && r.height && (r.right + scrollX <= 0 || r.bottom + scrollY <= 0)) return false;      // aus dem Bild geschoben
    if (r.width && r.height && st.position === 'fixed' && (r.left >= document.documentElement.clientWidth || r.top >= innerHeight || r.right <= 0 || r.bottom <= 0 || st.opacity === '0' && st.pointerEvents === 'none')) return false;      // eingefahrene Lade, ausgeblendetes Fenster
    return st.overflow === 'visible' || (r.width > 1 && r.height > 1);         // zusammengeklappt
  }

  const WEG = /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|HEAD|LINK|META|OBJECT|EMBED)$/, UEBERSCHRIFT = /^H([1-6])$/;

  const inhalt = k => {
    const n = k.tagName === 'SLOT' ? k.assignedNodes() : [];
    for (const x of n) steckplatz.set(x, k);
    return wurzel(k)?.childNodes || (n.length ? n : k.childNodes);
  };
  // Karte, in der schon der eigentliche Link steht: Die Karte selbst wäre nur doppelt
  const gleicherKnopf = k => { const i = k.querySelectorAll('a[href],button,[role=button]'); return i.length === 1 && name(i[0]) === name(k); };
  const hatHauptlink = k => [...k.querySelectorAll('a[href]')].some(l => l.querySelector('h1,h2,h3,h4') || l.closest('h1,h2,h3,h4') || text(l).trim().length > text(k).trim().length / 2);
  // Ein Fenster zählt nur, wenn man es sieht: Shops lassen Warenkorb-Laden mit aria-modal unsichtbar neben dem Bild stehen
  const imBild = e => { const r = e.getBoundingClientRect(), d = document.documentElement; return Math.min(r.right, d.clientWidth) - Math.max(r.left, 0) > 40 && Math.min(r.bottom, innerHeight) - Math.max(r.top, 0) > 40 && e.checkVisibility({visibilityProperty: true, opacityProperty: true}); };

  // Zeilen der Seite. Rahmen darin kommen als {rahmen: index} heraus, das Programm setzt deren Zeilen dort ein. stumm: Dieser Text steht schon da.
  function lesen(alles) {
    const aus = [], benannt = new Set();
    let zeile = '', menue = null;
    const ende = () => { const t = zeile.replace(/\s+/g, ' ').trim(); if (/[^\s#.,;:·•|()/–—-]/.test(t)) aus.push(t); zeile = ''; };      // nur Satzzeichen: weg damit
    const gehe = (k, stumm) => {
      if (k.nodeType === 3) { if (!stumm && k.data.trim() && getComputedStyle(k.parentElement || k.getRootNode().host).visibility === 'visible') zeile += k.data; else if (!stumm && zeile) zeile += ' '; return; }
      if (k.nodeType !== 1 || k === huelle || WEG.test(k.tagName)) return;
      const st = getComputedStyle(k);
      if (st.display === 'none' && k.type !== 'file') return;
      if (!sichtbar(k, st)) return;
      if (/^I?FRAME$/.test(k.tagName)) {
        if (st.visibility !== 'visible') return;
        const i = index(k), r = k.getBoundingClientRect();
        if (r.width > 30 && r.height > 30 && (i >= 0 || [...alle()].filter(e => /^I?FRAME$/.test(e.tagName) && index(e) < 0).length === 1)) { ende(); aus.push({rahmen: i}); }
        return;
      }
      let a = st.visibility === 'visible' ? art(k) : '';
      if (a === 'Bild' && stumm) return;
      const ohne = /^(Link|Klickfläche)$/.test(a) && name(k).startsWith('(ohne');
      if (a === 'Klickfläche' && (gleicherKnopf(k) || ohne && k.querySelector('a[href],button,input,[role=button],[tabindex]') || hatHauptlink(k))) a = '';       // nur eine Hülle um etwas Bedienbares
      if (a === 'Link' && ohne) { ende(); aus.push({doppelt: k.href, zeile: '[' + nummer(k) + '] ' + beschreibe(k, a)}); return; }
      if (a === 'Link') {
        benannt.add(k.href);
        if (menue && text(k).length < 60) { menue.push([nummer(k), beschreibe(k, a)]); return; }
      }
      if (a) {
        ende();
        const lang = !feld(k) && text(k).replace(/\s+/g, ' ').length > 220;           // ganze Karte oder halbe Seite als Link: Text nicht abschneiden
        aus.push('[' + nummer(k) + '] ' + (lang ? a + ' ' + kurz(name(k), 90) + '“ mit:' : beschreibe(k, a)));
        if (!feld(k)) for (const c of inhalt(k)) gehe(c, !lang);     // Knöpfe IN einer Karte (z. B. das Herz) nicht verlieren
        ende();
        return;
      }
      const raffen = !menue && (/^(NAV|FOOTER|HEADER)$/.test(k.tagName) || /^(navigation|contentinfo|banner)$/.test(k.getAttribute('role'))) && !k.closest('article,main,dialog,[role=dialog]');
      if (raffen) menue = [];
      const h = UEBERSCHRIFT.exec(k.tagName), zelle = /^table-cell$/.test(st.display), block = !zelle && !/^(inline|contents)/.test(st.display);
      if (block || k.tagName === 'BR') ende();
      if (h && !stumm) zeile = '#'.repeat(+h[1]) + ' ';
      // Die Beschriftung steht schon beim Feld selbst: Filterlisten waren sonst doppelt so lang
      const c = k.tagName === 'LABEL' && k.control, st2 = c && getComputedStyle(c);
      if (c && text(k).length <= 220 && st2.display !== 'none' && st2.visibility === 'visible' && sichtbar(c, st2) && name(c) === '„' + kurz(text(k)) + '“') stumm = true;
      for (const c of inhalt(k)) try { gehe(c, stumm); } catch (e) { console.debug('Qwen:', e); }       // ein kaputtes Element darf nicht die ganze Seite verstecken
      if (zelle && zeile.trim()) zeile += ' | ';
      if (block) ende();
      if (raffen) {                            // Menüs und Seitenfuß: viele Links in einer Zeile, sonst liest das Modell davon mehr als vom Inhalt
        ende();
        if (menue.length < 4) aus.push(...menue.map(([n, t]) => `[${n}] ${t}`));
        else for (let i = 0; i < menue.length; i += 12) aus.push('Menü: ' + menue.slice(i, i + 12).map(([n, t]) => `[${n}] ` + t.replace(/^Link „(.*)“/, '$1')).join(' · '));
        menue = null;
      }
    };
    // Liegt ein Fenster über der Seite, zählt nur das: Alles dahinter ist ohnehin gesperrt. Oft ist die Hülle selbst 0 hoch und erst etwas darin sichtbar
    const fenster = [...alle()].filter(e => e.matches('dialog:modal,[aria-modal="true"]') && [e, ...e.querySelectorAll(':scope > *, :scope > * > *, :scope > * > * > *')].some(imBild)).pop();
    gehe(!alles && fenster || document.body || document.documentElement);
    ende();
    const s = document.scrollingElement || document.documentElement;
    const zeilen = aus.flatMap(z => !z.zeile ? [z] : benannt.has(z.doppelt) ? [] : [z.zeile]);        // Bild und Titel führen oft zum selben Treffer: der mit Namen reicht
    // lang="…" stimmt oft nicht. Knöpfe in Sprachen, die das Programm nicht kennt, klickt Qwen nur mit Erlaubnis
    const probe = erkannt ? '' : zeilen.filter(z => typeof z === 'string' && !/^(\[|Menü: )/.test(z)).join(' ').slice(0, 3000);
    if (probe.length > 150) chrome.i18n.detectLanguage(probe).then(r => { if (r.isReliable && r.languages[0]?.percentage > 60) erkannt = r.languages[0].language; });
    return {geburt, pfad: pfad(), zeilen, fenster: !!fenster, titel: document.title, url: location.href,
      hoehe: innerHeight, bild: Math.round(s.scrollTop / innerHeight) + 1, bilder: Math.max(1, Math.ceil(s.scrollHeight / innerHeight))};
  }

  // Weg vom obersten Rahmen hierher, z. B. [2, 0]. Geht auch bei fremden Rahmen, weil window[i] erlaubt ist.
  function pfad() {
    const p = [];
    for (let w = window; w !== w.parent; w = w.parent) p.unshift([...Array(w.parent.length).keys()].find(i => w.parent[i] === w) ?? -1);
    return p;
  }

  // Lage des Unterrahmens i in diesem Rahmen; holt ihn auf den Bildschirm
  function rahmenlage(i) {
    const e = [...alle()].find(e => /^I?FRAME$/.test(e.tagName) && index(e) === i);
    if (!e) return null;
    let r = e.getBoundingClientRect();
    if (r.bottom < 60 || r.top > innerHeight - 60) { e.scrollIntoView({block: 'center', behavior: 'instant'}); r = e.getBoundingClientRect(); }
    return [r.x + e.clientLeft, r.y + e.clientTop];
  }

  function holen(nr) {
    const e = elemente.get(nr)?.deref(), war = steckbriefe.get(nr);
    if (e?.isConnected) {
      const [, n, ziel] = war.split('\n');                  // Listen verwenden ihre Kästen wieder: Unter derselben Nummer steht dann ein anderer Treffer
      if (ziel && e.href !== ziel && name(e) !== n) throw Error('Dort steht inzwischen etwas anderes: ' + name(e) + '. Lies die Seite neu.');
      return e;
    }
    const gleich = war ? [...alle()].filter(x => x.checkVisibility() && art(x) && steckbrief(x) === war) : [];       // z. B. Wikipedia tauscht das Suchfeld aus, sobald man es berührt
    if (gleich.length !== 1) throw Error('Dieses Element gibt es hier nicht mehr. Lies die Seite neu. War es auf der vorigen Seite: öffne zurück');
    nummern.set(gleich[0], nr);
    elemente.set(nr, new WeakRef(gleich[0]));
    return gleich[0];
  }

  const enthaelt = (a, b) => { for (; b; b = eltern(b)) if (a === b) return true; return false; };
  // Text, der direkt in einem Baustein steckt, gehört für elementFromPoint zur Hülle. Darum darunter weitersuchen
  function oberstes(x, y) { let e = document.elementFromPoint(x, y); for (let w; w = e && wurzel(e);) { const t = w.elementsFromPoint(x, y).find(k => k.getRootNode() === w); if (!t) break; e = t; } return e; }
  const bedienbar = e => { for (let k = e; k; k = eltern(k)) if (art(k)) return k; };

  // Wo man auf Element nr klickt. verdeckt: was davor liegt.
  function stelle(nr) {
    const e = holen(nr);
    let z = e;
    const winzig = r => r.width < 4 || r.height < 4;
    if (winzig(e.getBoundingClientRect()) || getComputedStyle(e).opacity === '0') z = e.labels?.[0] || e;       // schön gestaltete Kästchen: das echte ist unsichtbar
    const r = z.getBoundingClientRect(), mitte = () => z.scrollIntoView({block: 'center', inline: 'center', behavior: 'instant'});
    if (winzig(r)) return {ohneOrt: true, ...info(e)};
    if (r.top < 0 || r.left < 0 || r.bottom > innerHeight || r.right > innerWidth) mitte();
    const ort = () => {
      const r = [...z.getClientRects()].find(r => !winzig(r)) || z.getBoundingClientRect();       // Links über zwei Zeilen haben mehrere Rechtecke
      const l = Math.max(r.left, 0), o = Math.max(r.top, 0), b = Math.min(r.right, innerWidth) - l, h = Math.min(r.bottom, innerHeight) - o;
      let vorne;
      for (const [fx, fy] of [[.5, .5], [.2, .5], [.8, .5], [.5, .2], [.5, .8]]) {
        const x = l + b * fx, y = o + h * fy, t = oberstes(x, y);
        // Eigene Knöpfe in einer Karte (Herz) sind nicht das Ziel
        const b2 = t && bedienbar(t);
        if (t && enthaelt(z, t) && (!b2 || b2 === z || b2 === e || !enthaelt(z, b2))) return {x, y};
        vorne ||= b2 || t;
      }
      return {verdeckt: vorne ? beschreibe(vorne, art(vorne) || 'Fläche') : 'etwas', x: l + b / 2, y: o + h / 2};
    };
    let o = ort();
    if (o.verdeckt) { mitte(); o = ort(); }                 // steckte unter einer klebenden Kopfleiste oder in einer Liste mit eigenem Rollbalken
    return {...o, ...info(e)};
  }

  // Der Knopf, der ein Cookie-Fenster ablehnt: Nummer oder null. Nur, wenn ringsum wirklich von Cookies die Rede ist und der Text schwebt oder in einem Fenster steht.
  const ABLEHNEN = new RegExp(String.raw`^\W*((alle[sn]?|optionale|cookies?|einwilligung|zustimmung)\s+){0,2}(ablehnen|reject|decline|refuse|deny)\b|^\W*(nur|only)\b.{0,25}(notwendig|erforderlich|essen[zt]iell|necessary|essential|required)|
    ^\W*(notwendige|necessary|essential)( cookies?)?( only| akzeptieren| zulassen| erlauben)|\b(ohne|without)\s+(einwilligung|zustimmung|annehmen|akzeptieren|accepting|agreeing)|^\W*(necessary|essential) (cookies )?only|
    ^\W*(tout |tous )?(refuser|rejeter)|sans accepter|^\W*(uniquement|seulement) .{0,20}(nécessaires|essentiels)|^\W*rifiuta|senza accettare|^\W*(solo|accetta solo) .{0,20}(necessari|essenziali|tecnici|necesarias|esenciales)|
    ^\W*rechazar|sin aceptar|^\W*(rejeitar|recusar)|^\W*apenas .{0,20}(necessários|essenciais)|^\W*(alles )?(weigeren|afwijzen)|^\W*alleen .{0,20}(noodzakelijk|functione)|^\W*odrzuć|^\W*tylko .{0,20}(niezbędn|konieczn)|
    ^\W*(odmítnout|odmietnuť)|^\W*(pouze|iba|len) .{0,20}(nezbytn|nutn|nevyhnutn)|^\W*(összes )?elutasít|^\W*csak .{0,25}szükséges|^\W*(odbij|zavrni)|^\W*samo .{0,20}(nužn|nujn|neophodn)|^\W*(respinge|refuz)|
    ^\W*(avvisa|afvis|avvis|neka|avslå)|^\W*(endast|kun|bare) .{0,20}(nödvändig|nødvendig)|^\W*hylkää|^\W*vain .{0,20}välttämättöm|^\W*(tümünü )?reddet|^\W*απόρριψη|^\W*(отклонить|відхилити|отхвърл)`.replace(/\n\s*/g, ''), 'i');
  const COOKIE = /cookie|consent|einwilligung|zustimm|datenverarbeitung|ciasteczk|evästee|sütik|kolačić|piškot|çerez|куки/i, CMP = /cookie|consent|didomi|onetrust|usercentrics|cybot|qc-cmp|sp_message|cmpbox|klaro|borlabs|truste|gdpr|dsgvo/i;
  // „notwendige Cookies“ als Link im Text führt nur zur Cookie-Richtlinie
  const fuehrtWeg = e => e.tagName === 'A' && e.getAttribute('role') !== 'button' && !/^(#|javascript:.*)?$/.test(e.getAttribute('href') || '');
  function cookies() {
    let spaeter = null;                                     // außerhalb des Bildes: fährt gerade erst herein, oder es ist eine Lade, die zu bleibt
    for (const e of alle()) {
      if (e.childElementCount > 5) continue;
      const t = kurz(text(e) || e.value || e.getAttribute('aria-label'), 91);
      if (t.length > 90 || !(ABLEHNEN.test(t) || ABLEHNEN.test(e.getAttribute('aria-label') || '')) || /\babo|\bpur\b|€/i.test(t)) continue;
      if (!/^(Knopf|Link|Klickfläche)$/.test(art(e)) || fuehrtWeg(e) || !e.checkVisibility({visibilityProperty: true, opacityProperty: true})) continue;
      let spricht = false, schwebt = window !== top && COOKIE.test(location.href + document.title);
      for (let k = e; k && !(spricht && schwebt); k = eltern(k)) {
        spricht ||= k !== e && k !== document.body && COOKIE.test(k.innerText || '');
        schwebt ||= k !== document.body && (/^(fixed|sticky)$/.test(getComputedStyle(k).position) || k.matches('dialog,[role=dialog],[role=alertdialog],[aria-modal=true]') || CMP.test(k.id + ' ' + (k.getAttribute('class') || '')));
      }
      if (!spricht || !schwebt) continue;
      const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
      if (x > 0 && y > 0 && x < innerWidth && y < innerHeight) return nummer(e);
      spaeter ||= e;
    }
    return spaeter && nummer(spaeter);
  }

  // Listen, die ihre Treffer erst beim Hinscrollen füllen: So viele leere Kästen liegen unter dem Bildschirm
  function leere() {
    const je = new Map();
    for (const e of document.querySelectorAll('div,li,article,section,a')) {
      const r = e.getBoundingClientRect();
      if (r.top < innerHeight || r.height < 60 || r.height > innerHeight || r.width < 200 || e.textContent.trim() || e.querySelector('img[src],video,canvas,iframe,input')) continue;
      je.set(e.parentElement, (je.get(e.parentElement) || 0) + 1);
    }
    return Math.max(0, ...je.values());
  }

  // Einmal hinunter, bis alles gefüllt ist, und wieder zurück
  async function durchrollen() {
    const s = document.scrollingElement || document.documentElement, war = s.scrollTop, pause = ms => new Promise(f => setTimeout(f, ms));
    for (let i = 0; i < 40 && s.scrollTop + innerHeight < s.scrollHeight - 5 && leere() > 2; i++) { s.scrollTo({top: s.scrollTop + innerHeight * .8, behavior: 'instant'}); await pause(70); }
    await pause(200);
    s.scrollTo({top: war, behavior: 'instant'});
  }

  // Was an dieser Stelle (Koordinaten im Rahmen) liegt; ist es ein Unterrahmen, dessen Index
  function punkt(x, y) {
    const t = oberstes(x, y);
    if (!t) return {geburt};
    if (/^I?FRAME$/.test(t.tagName)) return {geburt, rahmen: index(t), lage: rahmenlage(index(t))};
    return info(bedienbar(t) || t);
  }

  // Suchfelder, Filter usw.: Darin steht keine Nachricht an jemanden
  const NACHRICHT = /nachricht|message|kommentar|comment|\bantwort|\breply|\bschreib|\bchat|\bbeitrag|\bpost\b|bewertung|\breview|anfrage|\bfrage/i;
  const suchend = e => e.type === 'search' || /^(searchbox|combobox)$/.test(e.getAttribute('role')) || e.name === 'q' || !!e.closest('[role=search]') || /such|search|filter/i.test(name(e) + ' ' + (e.name || '') + ' ' + (e.id || ''));
  const nachrichtenfeld = e => (e.tagName === 'TEXTAREA' || schreibbar(e) || (e.tagName === 'INPUT' && /^(text|email|)$/.test(e.type) && NACHRICHT.test(name(e) + ' ' + e.name))) && !suchend(e);

  // Alle Schreibfelder der Seite mit ihrem Inhalt: Den könnte ein Klick abschicken
  function texte() {
    const aus = [];
    for (const e of alle()) {
      const nachricht = nachrichtenfeld(e);
      if ((nachricht || (e.tagName === 'INPUT' && /^(text|email|tel|url)$/.test(e.type) && !suchend(e) && wert(e))) && e.checkVisibility() && !e.readOnly && !e.disabled) aus.push({nr: nummer(e), feld: name(e), text: wert(e).trim().slice(0, 3000), nachricht, getippt: getipptes.has(e) || geschrieben.has(wert(e).trim())});
    }
    return aus;
  }

  function getippt(nr, text) { getipptes.add(holen(nr)); if (text.trim()) geschrieben.add(text.trim()); }

  // Alles, was das Programm für die Entscheidung "darf er das ohne zu fragen?" braucht
  function info(e) {
    const a = art(e) || 'Fläche';
    let link = e;
    while (link && !link.matches('a[href]')) link = eltern(link);
    return {geburt, art: a, name: name(e), intern: intern(e), typ: e.type || '', vorschlag: e.getAttribute('role') === 'option', sprachen: [/^[a-z]{2}(?=$|[-_])/i.exec(document.documentElement.lang)?.[0].toLowerCase(), erkannt], link: link && !e.closest('button') ? link.href : '', hier: location.href,
      aufklappen: e.hasAttribute('aria-haspopup') || e.hasAttribute('aria-expanded') || e.tagName === 'SUMMARY',
      heimlich: e.type === 'password' || /^(cc-|one-time-code|current-password|new-password)/.test(e.autocomplete || '') || /passwor|kennwort|\bcvv?c?\b|\bcvc\b|\bpin\b|\btan\b|kartennummer|card number/i.test(name(e) + ' ' + (e.name || '')),
      absenden: feld(e) && e.form ? [...e.form.querySelectorAll('button:not([type=button]):not([type=reset]),input[type=submit],input[type=image]')].slice(0, 1).map(name)[0] || '' : '',
      formular: !!e.form && [...e.form.elements].some(x => nachrichtenfeld(x) && wert(x).trim()), nachricht: feld(e) && nachrichtenfeld(e)};
  }
  const imFokus = () => { let e = document.activeElement; for (let t; e && (t = wurzel(e)?.activeElement);) e = t; return e; };
  // Den alten Inhalt des Felds markieren, damit der neue ihn ersetzt. Strg+A allein markiert in Chromium 159 nichts
  const alles = () => { const e = imFokus(); e.select ? e.select() : getSelection().selectAllChildren(e); };
  const aktiv = () => { const e = imFokus(); return e && e !== document.body && !/^I?FRAME$/.test(e.tagName) && document.hasFocus() ? {...info(e), n: nummer(e)} : null; };

  // Felder, in die man nicht einfach tippen kann (Auswahl, Datum, Regler ...). Gibt null zurück, wenn normales Tippen geht.
  function setzen(nr, text) {
    const e = holen(nr);
    if (e.disabled) throw Error('Dieses Feld ist gesperrt.');
    if (e.readOnly) throw Error('In dieses Feld kann man nicht tippen. Klick es an, dann geht eine Auswahl oder ein Kalender auf.');
    if (e.tagName === 'SELECT') {
      const t = text.trim().toLowerCase(), o = [...e.options], ziel = o.find(x => x.text.trim().toLowerCase() === t) || o.find(x => x.value.toLowerCase() === t) || o.find(x => x.text.toLowerCase().includes(t));
      if (!ziel) throw Error('Diese Auswahl gibt es nicht. Möglich: ' + o.map(x => kurz(x.text, 40)).join(' | '));
      if (e.multiple) ziel.selected = true; else e.value = ziel.value;
    } else if (/^(date|time|datetime-local|month|week|range|color)$/.test(e.type)) {
      const d = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(text.trim());
      e.value = d && e.type === 'date' ? `${d[3]}-${d[2].padStart(2, '0')}-${d[1].padStart(2, '0')}` : text.trim();
      if (!e.value) throw Error('Falsches Format für dieses Feld (' + e.type + '), z. B. ' + {date: '2027-03-31', time: '14:30', 'datetime-local': '2027-03-31T14:30', month: '2027-03', week: '2027-W05', color: '#ff0000'}[e.type]);
    } else return null;
    for (const x of ['input', 'change']) e.dispatchEvent(new Event(x, {bubbles: true}));
    return wert(e);
  }

  function scrollen(wohin, nr) {
    let e = nr ? holen(nr) : oberstes(innerWidth / 2, innerHeight / 2);
    const rollt = k => k.scrollHeight > k.clientHeight + 10 && /auto|scroll|overlay/.test(getComputedStyle(k).overflowY);
    while (e && !rollt(e)) e = eltern(e);
    e ||= document.scrollingElement || document.documentElement;
    const vorher = e.scrollTop, h = e.clientHeight * .85;
    e.scrollTo({top: {runter: vorher + h, hoch: vorher - h, anfang: 0, ende: e.scrollHeight}[wohin] ?? vorher + h, behavior: 'instant'});
    return Math.abs(e.scrollTop - vorher) > 2;
  }

  // Kurze Bewegung, die gerade läuft: Menü klappt auf, Fenster fährt herein. Endloses (Ladekreis) zählt nicht, im Hintergrund stehen Animationen still
  const faehrt = () => !document.hidden && document.getAnimations().some(a => a.playState === 'running' && a.effect?.getComputedTiming().endTime < 3000);
  // Wartet, bis sich 150 ms lang nichts mehr ändert, höchstens ms. Was ständig zappelt (Laufband, Uhr, Werbung), zählt nach ein paar Änderungen nicht mehr
  const zappler = new WeakSet();
  const ruhe = ms => new Promise(fertig => {
    const start = performance.now(), oft = new Map();
    let uhr;
    const zaehlt = x => {
      if (x.target === huelle || zappler.has(x.target) && x.type !== 'childList') return false;
      const n = (oft.get(x.target) || 0) + 1, liste = x.type === 'childList';
      oft.set(x.target, n);
      if (n > 12 && !liste) zappler.add(x.target);
      return n <= (liste ? 40 : 12);
    };
    const o = new MutationObserver(l => { if (l.filter(zaehlt).length) { clearTimeout(uhr); uhr = setTimeout(still, 150); } });
    const ende = () => { o.disconnect(); clearTimeout(uhr); fertig(true); };
    const still = () => { if (performance.now() - start < 800 && faehrt()) uhr = setTimeout(still, 60); else ende(); };
    o.observe(document, {childList: true, subtree: true, characterData: true, attributes: true});
    uhr = setTimeout(still, 150);
    setTimeout(ende, ms);
  });
  const bereit = () => document.readyState !== 'loading' && geburt;

  // Dateien, die der Nutzer in der Seitenleiste ausgesucht hat, in ein Datei-Feld legen (nur, wenn die Erweiterung allein läuft)
  function dateien(nr, liste) {
    const e = holen(nr), d = new DataTransfer();
    for (const {name, typ, daten} of liste) d.items.add(new File([Uint8Array.from(atob(daten), c => c.charCodeAt(0))], name, {type: typ}));
    e.files = d.files;
    for (const x of ['input', 'change']) e.dispatchEvent(new Event(x, {bubbles: true}));
  }
  // Datei-Feld für DOM.setFileInputFiles markieren (das CDP kennt unsere Nummern nicht)
  function markieren(nr, marke) {
    const e = holen(nr);
    marke ? e.setAttribute('data-qwen', marke) : e.removeAttribute('data-qwen');
  }

  const lage = nr => { const e = holen(nr); e.scrollIntoView({block: 'center', behavior: 'instant'}); const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; };

  // Sichtbar machen, dass hier die KI arbeitet: Rahmen und Mauszeiger. Nur im obersten Rahmen.
  function zeigen(x, y) {
    if (window !== top) return;
    if (!huelle?.isConnected) {
      huelle = document.createElement('div');
      huelle.style.cssText = 'all:initial;position:fixed;inset:0;width:100vw;height:100vh;margin:0;padding:0;border:0;background:none;pointer-events:none;z-index:2147483647';
      huelle.setAttribute('aria-hidden', 'true');
      const w = huelle.attachShadow({mode: 'closed'}), rand = document.createElement('div'), schild = document.createElement('div');
      rand.style.cssText = 'position:absolute;inset:0;box-shadow:inset 0 0 0 3px #5b8cff,inset 0 0 36px #5b8cffaa';
      schild.style.cssText = 'position:absolute;bottom:14px;left:50%;transform:translateX(-50%);background:#1c2440ee;color:#fff;font:13px system-ui;padding:7px 14px;border-radius:16px;white-space:nowrap';
      schild.textContent = 'Qwen arbeitet in diesem Tab. Anhalten: Stopp bei Qwen oder „Abbrechen“ oben';
      pfeil = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      pfeil.setAttribute('viewBox', '0 0 24 24');
      pfeil.style.cssText = 'position:absolute;left:0;top:0;width:26px;height:26px;transform:translate(50vw,50vh);transition:transform .14s ease-out;filter:drop-shadow(0 1px 3px #0009)';
      const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      for (const [k, v] of Object.entries({d: 'M3 2l7 19 3-8 8-3z', fill: '#5b8cff', stroke: '#fff', 'stroke-width': '1.6'})) p.setAttribute(k, v);
      pfeil.append(p); w.append(rand, schild, pfeil);
      document.documentElement.append(huelle);
    }
    if (huelle.showPopover) try { huelle.popover = 'manual'; huelle.matches(':popover-open') && huelle.hidePopover(); huelle.showPopover(); } catch { /* ohne oberste Ebene geht es auch */ }
    if (x !== undefined) pfeil.style.transform = `translate(${x}px,${y}px)`;
  }
  const verstecken = an => { if (huelle) huelle.style.visibility = an ? 'hidden' : 'visible'; };
  const weg = () => { huelle?.remove(); };
  const mass = () => [innerWidth, innerHeight];

  globalThis.qwen = {lesen, cookies, leere, durchrollen, stelle, punkt, rahmenlage, texte, getippt, aktiv, alles, setzen, scrollen, ruhe, bereit, dateien, markieren, lage, zeigen, verstecken, weg, mass, klick: nr => { holen(nr).click(); }};
})();
