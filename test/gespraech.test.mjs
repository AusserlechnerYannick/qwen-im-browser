// Versteht das Programm, was das Modell schreibt? Und bleibt beim Kürzen das Wichtige stehen?
import test from 'node:test';
import assert from 'node:assert/strict';
import {AUFTRAG, BEFEHLE, GERUFEN, REGELN, angaben, kuerzen, nachrechnen, runden, zerlegen} from '../gespraech.js';
import {Browser, ohneSchild, zuViel} from '../browser.js';

const befehle = (t, ende) => zerlegen(t, ende).befehle;

test('Befehle aus der Antwort', () => {
  assert.deepEqual(zerlegen('Die Duke ist da.\n> klick 14\n> schreib 7 KTM 500\n> taste Enter'), {gedanke: 'Die Duke ist da.', befehle: [['klick', '14'], ['schreib', '7 KTM 500'], ['taste', 'Enter']]});
  assert.deepEqual(zerlegen('Geh auf Einstellungen > Bild und klick 5 an.'), {gedanke: 'Geh auf Einstellungen > Bild und klick 5 an.', befehle: []});
  assert.deepEqual(befehle('> fertig Menü:\n> bild\n- eins'), [['fertig', 'Menü:\n> bild\n- eins']]);
  assert.deepEqual(befehle('> fertigstellen 3'), []);
});

test('Während es noch schreibt, gilt nur, was sicher fertig ist', () => {
  assert.deepEqual(befehle('x\n> klick 14', false), []);    // könnte noch 140 werden
  assert.deepEqual(befehle('x\n> klick 14\n', false), [['klick', '14']]);
  assert.deepEqual(befehle('> schreib 7 Servus,\nist sie da?\n', false), []);
  assert.deepEqual(befehle('> schreib 7 Servus,\nist sie da?\n> klick 9', false), [['schreib', '7 Servus,\nist sie da?']]);
  assert.deepEqual(befehle('> fertig a\n> bild\n', false), []);
  assert.deepEqual([befehle('> fertig BERICHT'), befehle('> fertig Bericht: Sie ist blau')], [[['fertig', '']], [['fertig', 'Bericht: Sie ist blau']]]);
});

test('Angaben', () => {
  for (const [wort, rest, soll] of [['klick', '[14] (Merken)', {nr: '14'}], ['klick', 'bei 512, 300', {x: '512', y: '300'}], ['klick', '14 15', null], ['klick', '14, [15]', null], ['klick', 'Merken', null],
    ['doppelklick', '3', {nr: '3', art: 'doppelt'}], ['zieh', '4 nach 10 20', {nr: '4', x: '10', y: '20', art: 'ziehen'}], ['schreib', '7 500', {nr: '7', text: '500', feld: true}], ['schreib', '7', {nr: '7', feld: true}], ['schreib', 'KTM', {text: 'KTM', feld: true}], ['lies', '', {}],
    ['lies', '2', {teil: '2'}], ['prüfe', '[3], [4] 5: mit Auspuff: ja?', {nummern: '[3], [4] 5', frage: 'mit Auspuff: ja?'}], ['prüfe', '3, 4 und 5', {nummern: '3, 4 und 5'}], ['prüfe', '3 und 4: ja?', {nummern: '3 und 4', frage: 'ja?'}], ['prüfe', '3 4 KTM mit 500 ccm', {nummern: '3 4', frage: 'KTM mit 500 ccm'}],
    ['prüfe', '[20] bis [44]: ja?', {nummern: '[20] bis [44]', frage: 'ja?'}], ['prüfe', '3, 20-44 KTM', {nummern: '3, 20-44', frage: 'KTM'}], ['prüfe', '3 4 bis 6000 Euro', {nummern: '3 4', frage: 'bis 6000 Euro'}], ['notiere', '500 Euro', {text: '500 Euro'}],
    ['notiere', '[5] KTM', {nr: '5', text: 'KTM'}], ['bild', '12', {nr: '12'}], ['bild', 'speichern', {fuerNutzer: 'speichern'}], ['tab', 'neu https://a.at/x', {aktion: 'neu', url: 'https://a.at/x'}],
    ['tab', 'schließen 2', {aktion: 'schließen', nummer: '2'}], ['scroll', 'runter 9', {richtung: 'runter', nr: '9'}], ['hochladen', '5 das Foto', {nr: '5', was: 'das Foto'}]]) assert.deepEqual(angaben(wort, rest), soll, wort + ' ' + rest);
});

test('Jeder Befehl steht in der Anleitung und hat einen Handgriff', () => {
  for (const [wort, [name]] of Object.entries(BEFEHLE)) assert.ok((`${REGELN}> doppelklick `).includes(`> ${wort} `) && (name in Browser.prototype || ['pruefen', 'fertig'].includes(name)), wort);
});

test('Das Programm rechnet Zahlen der Seite gegen die Grenzen im Auftrag', () => {
  const a = 'KTM mit 500ccm, höchstens 6.000 Euro';
  for (const [auftrag, seite, soll] of [[a, '5 900 €', '5 900 € liegt unter 6.000 Euro: erfüllt'], [a, '€ 6.900,-', '€ 6.900,- liegt über 6.000 Euro: nicht erfüllt'], [a, '6000 Euro', '6000 Euro ist genau 6.000 Euro: erfüllt'],
    [a, 'Hubraum | 510 ccm', '510 ccm gilt als 500 ccm: erfüllt'], [a, '449 ccm', '449 ccm ist nicht 500 ccm: nicht erfüllt'], [a, '293 ccm, 500 ccm, 140 h', ''], ['um 6000 Euro', '5 900 €', ''],
    [a, 'Wie neu. Neupreis 12.000 €', 'Neupreis 12.000 € liegt über 6.000 Euro: nicht erfüllt'], ['zwischen 3000 und 6000 €', '6 100 €', '6 100 € liegt über 6000 €: nicht erfüllt'],
    ['bis 6000 Euro. Nein, unter 5000 Euro', '5.000 €', '5.000 € ist genau 5000 Euro: nicht erfüllt'], ['mind. 400 ccm', '390 373 ccm', '390 373 ccm liegt unter 400 ccm: nicht erfüllt'],
    ['bis 150 Betriebsstunden', '165 Std.', '165 Std. liegt über 150 Betriebsstunden: nicht erfüllt'], ['ab 70 m²', '72,5 m²', '72,5 m² liegt über 70 m²: erfüllt'], ['bis 800 €', '1.299,00 €', '1.299,00 € liegt über 800 €: nicht erfüllt'],
    ['bis 20 km', '12 km/h', ''], ['bis 90 PS', 'Baujahr 2017\nPS stark', '']]) assert.equal(nachrechnen(auftrag, 'x\n' + seite), soll && `\n\nSchon nachgerechnet: ${soll}.`, auftrag);
  assert.ok(nachrechnen('KTM', 'x', 'Suche KTM 500').includes('ein Gesuch') && !nachrechnen('KTM', 'x', 'Suchmaschine KTM'));
});

test('Kreise fallen auf, auch im Wechsel', () => {
  for (const [v, soll] of [['', 1], ['a', 1], ['ab', 1], ['xaaa', 3], ['xababab', 3], ['abcabc', 2], ['abacadae', 1], ['bababababa', 5]]) assert.equal(runden([...v]), soll, v);
});

test('Hilfen beim Suchen', () => {
  const feld = {art: 'Feld', name: '„Wonach suchst du?“'};
  for (const [text, o, soll] of [['Wonach suchst du? KTM 500', feld, 'KTM 500'], ['„wonach suchst du?“ = KTM', feld, 'KTM'], ['KTM', feld, 'KTM'], ['Wonach suchst du?', feld, 'Wonach suchst du?'],
    ['Suche nach Marke BMW', {art: 'Suchfeld', name: '„Suche nach Marke“'}, 'BMW'], ['Suche Wohnung', {art: 'Suchfeld', name: '„Suche“'}, 'Suche Wohnung'],
    ['Deine Nachricht kam an', {art: 'Textfeld', name: '„Deine Nachricht“'}, 'Deine Nachricht kam an'], ['x', {art: 'Feld', name: '(ohne Beschriftung)'}, 'x']]) assert.equal(ohneSchild(text, o), soll);
  const seite = (suche, zeile) => zuViel([`[2] Feld „Wonach suchst du?“ = „${suche}“`, zeile]);
  for (const z of ['# 0 Treffer für „KTM“', 'Keine Ergebnisse', 'Es wurden keine passenden Artikel gefunden.', 'No results found', 'Leider nichts gefunden']) assert.ok(seite('KTM EXC 500ccm', z).includes('nur „KTM EXC“'), z);
  for (const z of ['10 Treffer', '1.000 Ergebnisse', 'Keine weiteren Treffer', 'Keine weiteren Ergebnisse gefunden', 'Warenkorb: 0 Artikel']) assert.equal(seite('KTM EXC 500ccm', z), '', z);
  assert.equal(seite('KTM EXC', '0 Treffer'), '');
  assert.ok(zuViel(['[2] Suchfeld „Suche“ = „Motorrad KTM 500 EXC-F“', '0 Treffer'], 'Frag den Verkäufer der KTM 500 EXC-F').includes('nur „KTM 500“'));
});

test('Kürzen lässt Aufträge und Zwischenrufe stehen', () => {
  const m = [{role: 'system', content: 'x'}];
  for (let i = 0; i < 60; i++) m.push({role: 'user', content: i % 20 === 0 ? AUFTRAG + i : i % 20 === 1 ? GERUFEN + i : 'S'.repeat(900)}, {role: 'assistant', content: '> lies'});
  kuerzen(m, 'n');
  const t = JSON.stringify(m);
  for (const i of [0, 20, 40]) assert.ok(t.includes(AUFTRAG + i) && t.includes('ab jetzt:)\\n' + (i + 1)));
  assert.ok(t.length < 9000 && t.split('S'.repeat(900)).length === 4, t.length);
});
