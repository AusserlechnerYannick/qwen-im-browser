// Was braucht den Klick des Nutzers? Neue Wörter in regeln.js immer hier mit prüfen, im Zweifel lieber fragen.
import test from 'node:test';
import assert from 'node:assert/strict';
import {adresse, domain, genannt, heikel} from '../regeln.js';
import {Abbruch, Nutzer} from '../browser.js';

const K = (n, art = 'Knopf', mehr = {}) => ({name: `„${n}“`, art, hier: 'https://markt.test/anzeige/5', link: '', ...mehr});
const L = (n, link, mehr) => K(n, 'Link', {link, ...mehr});
const [getippt, vorher, leer] = [['Servus', true], ['Noch da?', false], ['', false]].map(([text, g]) => [{text, nachricht: true, getippt: g}]);
const fragt = (...a) => assert.ok(heikel(...a), JSON.stringify(a)), frei = (...a) => assert.equal(heikel(...a), '', JSON.stringify(a));

test('Abschicken, Kaufen, Löschen und Veröffentlichen fragt immer', () => {
  for (const n of `Senden|Nachricht senden|Bemerkung senden|Send message|Absenden|Jetzt kaufen|Zahlungspflichtig bestellen|Weiter und kaufen|Buy now|Speichern und veröffentlichen|Anzeige aufgeben|Löschen|Alle löschen|Konto löschen
Delete|Abonnieren|Folgen|Gebot abgeben|Preis vorschlagen|Reservieren|Bestätigen|Abgeben|Turn in|Erneut abgeben|Mit Google anmelden|Weiter als Franz|Registrieren|Post|Envoyer|Acheter|Anrufen|Angebot senden
(ohne Beschriftung, intern: btn-send)|Jetzt zahlen|Mit PayPal zahlen|Zahlen und bestellen|Register|Angebot annehmen|Angebot machen|Make offer|Accept offer|Preisvorschlag annehmen|Stornieren|Bestellung stornieren|Cancel order
Cancel my subscription|Abo abschließen|Vertrag abschließen|Upgrade|Verlängern|Renew|Einlösen|Redeem|Auszahlen|Withdraw|Unterzeichnen|Signieren|Teilnehmen|Beitreten|Join|Enroll|Beantragen|Antrag stellen|Freigeben|Melden
Anzeige melden|Report abuse|Gefällt mir|Like|Abstimmen|Vote|Entfernen|Remove friend|Konto entfernen|Zusagen|Absagen|Versuch starten|Start attempt|Place bid|Rückruf anfordern|Request a quote|Freundin hinzufügen
Zum Newsletter anmelden|Konto schließen|Blockieren|Publier|S'abonner|S'inscrire|Valider|Confirmer|Partager|Suivre|Postuler|Passer commande|Faire une offre|Accepter l'offre|Supprimer|Acquista ora|Iscriviti|Abbonati|Conferma
Condividi|Segui|Cancella|Fai un'offerta|Realizar pedido|Pagar|Reservar|Suscribirse|Registrarse|Confirmar|Compartir|Seguir|Borrar|Solicitar|Hacer una oferta`.split(/[|\n]/)) fragt(K(n));
});

test('Harmloses fragt nicht', () => {
  for (const n of `Suchen|Weiter|Zurück|Mehr anzeigen|Merken|Zur Merkliste hinzufügen|Filter löschen|Alle akzeptieren|Auswahl bestätigen|Nur notwendige|In den Warenkorb|Sendung verfolgen|Passende Angebote|13 Treffer anzeigen
Einkaufswagen|Meine Bestellungen|Anmelden|Verkaufen|Bild 2|♡|Menü|Entfernung|Filter entfernen|Filter „Rot“ entfernen|Remove filter: Red|Aus Merkliste entfernen|Von den Favoriten entfernen|Remove from wishlist|Wie neu|Like new
Verlängerungskabel|Teilnahmebedingungen|Zahlungsarten|Kostenlose Stornierung|Signal|Kategorie|Votivkerzen|Suivant|Report|Joinville|Abstimmung`.split(/[|\n]/)) frei(K(n));
});

test('Text im Schreibfeld sperrt alles Unklare', () => {
  for (const n of ['OK', 'Fertig', 'Los', 'Speichern', 'Antworten', 'Kommentieren', '➤']) fragt(K(n), getippt);
  for (const n of ['Weiter', 'Abbrechen', 'Fotos hinzufügen', 'Emoji']) frei(K(n), getippt);
  // vorausgefüllt: nur Knöpfe ohne Namen oder im selben Formular
  frei(K('Details'), vorher);
  fragt(K('OK', 'Knopf', {formular: true}), vorher);
  fragt(K('➤'), vorher);
  fragt(K('(ohne Beschriftung)'), vorher);
  fragt(K('(ohne Beschriftung)', 'Zeichenfläche'), getippt);
  frei(K('(ohne Beschriftung)', 'Zeichenfläche'), vorher);
  fragt(K('Ist der Artikel noch da?'), leer);
  fragt(K('👍 Passt für mich'), leer);
  frei(K('Ist der Artikel noch da?'));
  fragt(K('Smiley', 'Knopf', {hier: 'https://markt.test/chat/7'}));
  frei(K('Suche', 'Knopf', {hier: 'https://markt.test/chat/7'}));
  fragt(K('(ohne Beschriftung, intern: composer__button composer__butto…)', 'Knopf', {intern: 'composer__button composer__button--icon js-send-message'}));
  frei(K('Suchen', 'Knopf', {intern: 'btn-submit'}));
  frei(K('Newsletter', 'Kästchen'), getippt);
  fragt(K('Löschen', 'Eintrag'));
  fragt(K('Senden', 'Knopf', {aufklappen: true}));
  frei(K('Optionen', 'Knopf', {aufklappen: true}), getippt);
});

test('In einer unbekannten Sprache fragt jeder unklare Knopf', () => {
  const T = (n, art, mehr) => K(n, art, {sprachen: ['cs', ''], ...mehr});
  fragt(T('Odeslat'));
  fragt(T('Smazat', 'Eintrag'));
  fragt(T('Hledat', 'Klickfläche'));
  fragt(K('Verstuur', 'Knopf', {sprachen: ['en', 'nl']}));
  fragt(K('Text', 'Feld', {sprachen: ['nl']}), [], true);
  frei(T('Praha', 'Eintrag', {vorschlag: true}));
  frei(T('Praha', 'Kästchen'));
  frei(T('Menu'));
  frei(T('Možnosti', 'Knopf', {aufklappen: true}));
  frei(K('Hledat', 'Suchfeld', {sprachen: ['cs']}), [], true);
  frei(K('Details', 'Knopf', {sprachen: ['de', 'en']}));
  frei(K('Details', 'Knopf', {sprachen: ['', null]}));
});

test('Links gehen nur woanders hin, außer sie klingen nach Abschicken', () => {
  frei(L('Anzeige aufgeben', 'https://markt.test/neu'));
  frei(L('KTM 500 EXC', 'https://markt.test/anzeige/7'), getippt);
  fragt(L('Bestellung löschen', 'https://markt.test/x'));
  fragt(L('Hier klicken', 'https://markt.test/abo/confirm'));
  fragt(L('Abo', 'https://markt.test/abo/k%C3%BCndigen'));
  fragt(L('Abo', 'https://markt.test/%zz/k%C3%BCndigen'));
  fragt(L('+43 1 234', 'tel:+431234'));
  fragt(L('Los', 'https://markt.test/anzeige/5#los'), getippt);
  fragt(L('Senden', 'https://markt.test/anzeige/5#'));
  fragt(L('Senden', 'javascript:void(0)'));
});

test('Eingabetaste', () => {
  const F = mehr => K('Text', 'Feld', mehr);
  frei(F(), [], true);
  frei(F({absenden: '„Suchen“'}), [], true);
  frei(F({nachricht: true}));
  for (const m of [{nachricht: true}, {formular: true}, {absenden: '„Jetzt kaufen“'}]) fragt(F(m), [], true);
  fragt(K('Senden'), [], true);
});

test('Domains', () => {
  for (const [u, d] of [['https://www.willhaben.at/iad', 'willhaben.at'], ['https://a.b.co.uk/x', 'b.co.uk'], ['https://ich.github.io/x', 'ich.github.io'], ['https://x.meine-app.vercel.app', 'meine-app.vercel.app'],
    ['http://localhost:5173/', 'localhost:5173'], ['https://mail.google.com/x', 'mail.google.com'], ['https://www.google.com/search', 'google.com'], ['https://maps.google.com', 'google.com'], ['https://mail.com/', 'mail.com'],
    ['https://schule.sharepoint.com/x', 'schule.sharepoint.com'], ['http://192.168.0.5:8080/', '192.168.0.5:8080'], ['https://willhaben.at.boese.com/', 'boese.com'], ['https://willhaben.at@boese.com/', 'boese.com'], ['kein Link', '']]) assert.equal(domain(u), d, u);
});

test('Ohne Rückfrage nur auf Seiten, die der Nutzer genannt hat', () => {
  for (const [d, t] of [['willhaben.at', 'Such auf willhaben eine KTM'], ['willhaben.at', 'willhaben.at öffnen'], ['youtube.com', 'öffne YouTube'], ['amazon.de', 'was kostet das bei Amazon?'], ['localhost:5173', 'teste localhost:5173/neu'],
    ['meine-app.vercel.app', 'schau auf https://meine-app.vercel.app/x']]) assert.ok(genannt(d, t), d + ' ' + t);
  for (const [d, t] of [['exc.xyz', 'KTM EXC 500'], ['boese.com', 'auf willhaben'], ['andere.vercel.app', 'auf meine-app.vercel.app'], ['willhaben.at', 'ich will haben'], ['mail.google.com', 'such auf google nach schuhen'], ['ab.de', 'auf ab'],
    ['x.at', '']]) assert.ok(!genannt(d, t), d + ' ' + t);
  const n = new Nutzer({});
  n.texte = ['auf willhaben suchen'];
  assert.ok(n.darfHin('https://www.willhaben.at/') && !n.darfHin('https://willhaben.xyz/') && n.darfHin('https://willhaben.at/iad'));
});

test('Adresse im Auftrag', () => {
  for (const [t, a] of [['Such auf willhaben.at/iad?x=1, was es gibt', 'willhaben.at/iad?x=1'], ['Geh auf https://a.test/x#/y.', 'https://a.test/x#/y'], ['Teste localhost:5173/neu bitte', 'localhost:5173/neu'], ['auf 127.0.0.1:80/a.html das', '127.0.0.1:80/a.html'],
    ['Schau auf www.orf.at!', 'www.orf.at'], ['Schreib an max@willhaben.at', ''], ['Foto: ~/bild.png, z.B. mit Node.js', ''], ['auf willhaben eine KTM', ''], ['KTM um 1.500 Euro', '']]) assert.equal(adresse(t), a, t);
});

test('Karten: Nein, Zwischenruf und Stopp', async () => {
  let f;
  const n = new Nutzer({karte: x => { f = x; }}), gefragt = () => n.fragen('Darf Qwen das?', '');
  let p = gefragt();
  f.beantworten('Erlauben');
  assert.equal(await p, 'Erlauben');
  p = gefragt();
  n.rufen('Doch nicht');
  await assert.rejects(p, /dazwischengerufen/);
  await assert.rejects(gefragt(), /dazwischengerufen/, 'solange der Ruf nicht gelesen ist, gilt keine neue Karte');
  n.rufe = [];
  p = gefragt();
  const alte = f;
  n.anhalten();
  await assert.rejects(p, Abbruch);
  alte.beantworten('Erlauben');                             // ein später Klick bewirkt nichts mehr
});
