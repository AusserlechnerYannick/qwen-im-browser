// Was braucht den Klick des Nutzers? Das entscheidet dieses Programm und nicht das Modell: Abschicken, Kaufen, Löschen und Seiten,
// die er nicht selbst genannt hat, gehen nie ohne ihn. Nach jeder Änderung: node --test

export const FELDER = ['Feld', 'Textfeld', 'Suchfeld', 'Zahlenfeld', 'Datumsfeld', 'Zeitfeld', 'Monatsfeld', 'Wochenfeld', 'Farbfeld', 'Passwortfeld', 'Regler', 'Datei-Feld'];
const RUHIG = ['Kästchen', 'Auswahlpunkt', 'Reiter', 'Eintrag', 'Auswahl', 'Bild', 'Video'];      // schalten nur etwas um
const SPRACHEN = ['de', 'en', 'fr', 'it', 'es'];            // nur hier kennen die Listen unten die Wörter, auf allen anderen Seiten fragt jeder unklare Knopf

// \w und \b kennen in JavaScript keine Umlaute
const Z = '[\\p{L}\\p{N}_]';
const rx = (...teile) => new RegExp(teile.join('|').replaceAll('\\b', `(?:(?<=${Z})(?!${Z})|(?<!${Z})(?=${Z}))`).replaceAll('\\W', '[^\\p{L}\\p{N}_]').replaceAll('\\w', Z), 'iu');
const ganz = (...teile) => rx(`^(?:${teile.join('|')})$`);
const r = String.raw;

const SENDEN = rx(
  // schreiben und veröffentlichen
  r`(?<!ge|au|ei|we)(?<!s)send(?!ung|er\b|ezeit)|abschick|verschick|\bsubmit|\bpost(en)?\b|veröffentlich|publi(sh|er|car)|pubblica|anfrag|anforder|\brequest\b`,
  r`einlad|\binvite|vernetz|\bconnect\b|\bfolgen\b|\bfollow\b|interesse bekunden|vorschlagen|\bteilen\b|freigeben|\bshare\b|\banrufen\b|\bcall\b|envoy|\binvia|\benviar`,
  r`partager|\bsuivre\b|condividi|\bsegui\b|compartir|\bseguir\b|\bappeler\b|\bchiama\b|\bllamar\b|freund\w* hinzufügen|add friend|\bgo live\b|live gehen`,
  r`gefällt mir|^\W*(un)?like\W*$|\blike this\b|\bmag das\b|\b(up|down)?vote\b|abstimmen\b|\bmelden\b|\breport (this|ad|user|abuse|post|listing|comment)|blockieren\b`,
  // bewerben, zusagen, beitreten
  r`\bbewerben|apply now|postuler|candidati\b|solicitar|beantrag|antrag stellen|teilnehmen\b|beitreten\b|\bjoin\b|\benrol|\b(zu|ab)sagen\b|vereinbaren\b`,
  r`versuch (starten|beginnen)|(start|begin) attempt|attempt quiz`,
  // kaufen und bezahlen
  r`(?<!ver)(?<!ein)kauf(en)?\b|\bbuy\b|purchase|bestell(?!ungen|status)|\border\b|bezahl|\bzahlen\W*$|\bzahlen (mit|und)\b|zahlungspflicht|\bpay\b|checkout|zur kasse|\bbuchen\b|\bbook\b`,
  r`reservier|\bgebot\b|\bbieten\b|\bbid\b|überweis|\btransfer|spenden|donate|acheter|\bcompra|\bpayer|\bpaga|commander|passer (la |ma )?commande|\bordina|réserver|prenota|\breservar`,
  r`acquist(a|are)\b|realizar (el )?pedido|enchérir|\bpujar\b|(angebot|vorschlag|auftrag) (annehmen|machen|abgeben|ablehnen)|(make|accept|decline|submit) (an |the |this )?offer`,
  r`(faire|accepter) (une |l.)?offre|(fai|accetta) (un.|l.)?offerta|(hacer|aceptar) (una |la )?oferta|einlösen\b|\bredeem|auszahl|\bwithdraw`,
  // Verträge, Abos, Konten
  r`abschließen\b|abonnier|subscribe|abonner\b|abbonati|suscri|newsletter.*\banmelden|registrier|\bregister\b|sign ?up|inscrire\b|iscriviti|\bregistrar|upgrade|verlängern\b|\brenew\b`,
  r`konto (erstellen|schließen|auflösen|deaktivieren)|(create|close|deactivate) (an |my |your )?account`,
  r`aufgeben\b|\babgeben\b|\b(turn|hand) in\b|inserieren|unterschreib|unterzeichn|\bsignier|\bsign (now|here|document|contract)|^\W*sign\W*$|einreich`,
  // löschen und absagen
  r`lösch|delet|entfernen\b|\bremove\b|kündig|stornier(en)?\b|widerrufen\b|\brevoke\b|\bcancel (my |the |this |your )?(order|sub|book|reserv|plan|member|appoint|trip|flight)|zurückgeben\b`,
  r`supprim|elimina|cancell(a|are)\b|\bborrar\b`,
  // bestätigen
  r`bestätig|\bconfirm|\bconferm|\bvalider\b|(weiter|fortfahren|anmelden|einloggen|continue|sign in|log ?in) (als|as|mit|with|über|via)\b|\bmit (google|apple|facebook|microsoft|github)\b`);
const SENDEN_LINK = rx(r`lösch|delet|kündig|unsubscribe|stornier(en)?\b|widerrufen\b|\b(ab)?senden\b|\bsend\b|zahlungspflicht|\bzahlen\W*$|bestätig|\bconfirm`);
// Beide gelten nur für die GANZE Beschriftung: „Speichern und veröffentlichen“ oder „Weiter und kaufen“ sind nicht harmlos
const AUSNAHME = ganz(
  r`(meine |my )?(auswahl|einstellungen|cookies) (bestätigen|speichern)|confirm (my |your )?(choices|selection|preferences)`,
  r`(alle )?(filter|eingaben?|sucheingabe) (löschen|entfernen)|(clear|delete|reset|remove) (all )?(filters?|search)|filter\b.* entfernen|remove filter\b.*`,
  r`(aus|von) (der |den |dem |meine[mnr] )?(merkliste|wunschliste|wunschzettel|favoriten|vergleich)\w* entfernen`,
  r`remove from (my |your |the )?(watch ?list|wish ?list|favou?rites|comparison)`);
const HARMLOS = ganz(
  r`weiter|next|continue|zurück|back|abbrechen|cancel|schließen|close|dismiss|[×✕x]|nein,? danke|no,? thanks|(mehr|weniger|show|view)( \w+)?`,
  r`((alle|\d+)( \w+)? )?anzeigen|filter\w*( \w+)?|such\w*|search|finden|anwenden|apply|übernehmen|sortier\w*( \w+)?|emojis?|fett|kursiv|bold|italic`,
  r`vorschau|preview|(\w+ )?(fotos?|bild(er)?|photos?|images?|datei(en)?|anhang|files?)( \w+)?|hochladen|upload|entwurf speichern|save draft|menü|menu`);
const MERKEN = rx(r`\b(merken|gemerkt|merkliste|favorit\w*|wunsch(liste|zettel)|watch ?list|wish ?list|bookmark|lesezeichen|beobachten)\b`);
const ANTWORT = rx(r`[?!]$|^\W*(ja|nein|ok|okay|danke|hallo|hi|hey|servus|passt|interesse|yes|no|thanks|hello)\b`);      // Schnellantworten zum Antippen
const CHAT = rx(r`chat|messag|messeng|nachricht|inbox|posteingang|conversation|/direct|/dm\b|whatsapp|telegram|discord|signal\.`);
const BUCHSTABE = rx(r`\w`);

// Warum diese Aktion vorher den Klick des Nutzers braucht, sonst ''. Im Zweifel lieber einmal zu oft fragen.
// info: Element laut seite.js, texte: Schreibfelder der Seite mit Inhalt, enter: Eingabetaste statt Klick
export function heikel(info, texte = [], enter = false) {
  const ohneRand = t => (t || '').replace(/^[„“ ]+|[„“ ]+$/g, '');
  const n = ohneRand(info.name), a = info.art || '', hier = info.hier || '', link = info.link || '';
  const ohneNamen = n.startsWith('(ohne') || !BUCHSTABE.test(n), harmlos = HARMLOS.test(n) || MERKEN.test(n);
  const sprache = (info.sprachen || []).find(s => s && !SPRACHEN.includes(s));
  const fremd = sprache ? `Die Seite ist in einer anderen Sprache (${sprache}), da ist nicht sicher, was dieser Knopf tut.` : '';
  const voll = texte.filter(t => t.text), getippt = voll.some(t => t.getippt && t.nachricht);
  const offen = 'Auf der Seite steht Text, der noch nicht abgeschickt ist. Das könnte ihn abschicken.';
  if (FELDER.includes(a)) {
    const absenden = info.absenden || '';                   // der Knopf, den die Eingabetaste im Formular drückt
    if (enter && (info.nachricht || info.formular || SENDEN.test(absenden) && !AUSNAHME.test(ohneRand(absenden)))) return 'Die Eingabetaste kann das hier abschicken.';
    return enter && a !== 'Suchfeld' ? fremd : '';
  }
  if (link && !/^(https?|javascript|blob):/.test(link)) return 'Dieser Link öffnet ein anderes Programm (z. B. Telefon oder E-Mail).';
  if (link.startsWith('http') && link !== hier && !link.endsWith('#')) {
    if (SENDEN_LINK.test(n + ' ' + pfad(link))) return 'Dieser Link klingt nach Abschicken, Bestätigen oder Löschen.';
    return getippt && (ohneNamen || link.split('#')[0] === hier.split('#')[0]) && !harmlos ? offen : '';
  }
  if (SENDEN.test(n) && !AUSNAHME.test(n) || ohneNamen && SENDEN.test(info.intern || '')) return 'Das schickt etwas ab, kauft, löscht oder veröffentlicht.';
  if (fremd && !harmlos && !info.aufklappen && (!RUHIG.includes(a) || a === 'Eintrag' && !info.vorschlag)) return fremd;
  if (RUHIG.includes(a) || info.aufklappen || harmlos) return '';
  if (getippt || voll.length && (info.formular || ohneNamen && a !== 'Zeichenfläche')) return offen;      // Google Docs und Karten haben nie einen Namen
  if (CHAT.test(hier) || texte.some(t => t.nachricht) && ANTWORT.test(n)) return 'In einem Chat kann jeder Knopf etwas abschicken.';
  return '';
}
// Browser schreiben Umlaute in Adressen als %C3%BC
const klartext = t => { try { return decodeURIComponent(t); } catch { return t; } };
const pfad = url => URL.canParse(url) ? new URL(url).pathname.replace(/(%[\da-f]{2})+/gi, klartext) : url;

// Hier gehört jede Unteradresse jemand anderem
const GETEILT = new Set(('github.io gitlab.io vercel.app netlify.app web.app firebaseapp.com pages.dev workers.dev herokuapp.com onrender.com fly.dev blogspot.com wordpress.com myshopify.com '
  + 'appspot.com azurewebsites.net ngrok.io ngrok-free.app trycloudflare.com lovable.app replit.app glitch.me surge.sh sharepoint.com r2.dev webflow.io wixsite.com weebly.com carrd.co hf.space '
  + 'streamlit.app deno.dev csb.app').split(' '));
// Wer „such auf Google“ schreibt, meint nicht sein Postfach: Diese Teile einer Seite zählen für sich
const PRIVAT = /^(mail|webmail|outlook|drive|docs|photos|calendar|contacts|chat|messages|meet|classroom|keep|passwords|myaccount|myactivity|pay|payments|wallet|teams|onedrive|admin|console|banking)\./;

// https://www.willhaben.at/iad -> willhaben.at; bei localhost und IP-Adressen mit Port
export function domain(url) {
  let u;
  try { u = new URL(url); } catch { return ''; }
  const t = u.hostname.split('.');
  if (t.length < 2 || /^[\d.]+$/.test(u.hostname)) return u.host;
  if (t.length > 2 && PRIVAT.test(u.hostname)) return u.hostname;
  const lang = GETEILT.has(t.slice(-2).join('.')) || t.at(-1).length === 2 && ['co', 'com', 'gv', 'ac', 'or', 'org', 'net', 'gov', 'edu'].includes(t.at(-2));
  return t.slice(lang ? -3 : -2).join('.');
}

// Die erste Adresse im Auftrag („schau auf willhaben.at/iad nach …“), sonst ''
export function adresse(text) {
  const m = /(?<![\p{L}\p{N}_@./-])(https?:\/\/[^\s<>"„“)]+|(localhost|\d{1,3}(\.\d{1,3}){3}|([a-z0-9-]+\.)+(at|de|ch|com|org|net|eu|io|info|dev|app|uk|fr|it|es|nl|pl|tv|shop|edu|gov))(:\d+)?(\/[^\s<>"„“)]*)?)(?![\p{L}\p{N}_@-])/iu.exec(text);
  return m ? m[0].replace(/[.,;:!?]+$/, '') : '';
}

// Hat der Nutzer diese Seite selbst genannt („auf willhaben“, „youtube.com“)? Ein Wort irgendwo im Text reicht nicht:
// Bei „KTM EXC“ dürfte sonst jede Seite mit dem Namen exc.xyz hinein.
export function genannt(dom, text) {
  const wort = dom.split(':')[0].split('.')[0], fest = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return rx(r`(?<![\p{L}\p{N}_-])` + fest(dom) + r`(?![\p{L}\p{N}_-]|\.\w)`).test(text)
    || wort.length > 2 && rx(r`\b(auf|bei|von|über|in|im|öffne|öffnen|durchsuche|seite|website|webseite|app)\s+(der\s+|die\s+|den\s+|meine\w*\s+)?((web)?seite\s+|website\s+)?[„"']?` + fest(wort) + r`\b`).test(text);
}
