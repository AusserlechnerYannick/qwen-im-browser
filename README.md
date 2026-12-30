# Qwen im Browser

Erweiterung für Chrome und andere Chromium-Browser. In der Seitenleiste schreibst du, was zu tun ist, und eine KI auf deinem eigenen PC erledigt es im Browser: suchen, klicken, Formulare ausfüllen, Angebote vergleichen, zusammenfassen. Kein Konto, kein Abo, und was auf den Seiten steht, bleibt auf deinem PC.

![Links ein Marktplatz, rechts die Seitenleiste mit dem Ergebnis der Suche](bild.png)

So etwas kannst du ihr auftragen:

- „Such hier eine KTM EXC mit 500 ccm und Akrapovic bis 6000 Euro. Zeig mir alle, die passen.“
- „Frag den Verkäufer, ob ich sie am Samstag anschauen kann.“
- „Stell eine Anzeige ein: Kotflügel orange, 25 Euro, gebraucht, Versand möglich.“
- „Fass mir zusammen, was in meinen Nachrichten steht.“
- „Welche Farbe hat das Motorrad auf dem Foto?“

## Installieren

1. [Ollama](https://ollama.com/download) installieren und starten. Das kostenlose Programm lässt die KI auf deinem PC laufen.
2. `qwen-im-browser-….zip` vom [neuesten Release](../../releases/latest) laden und entpacken. Der Ordner muss danach an seinem Platz bleiben.
3. Im Browser `chrome://extensions` öffnen, oben rechts den **Entwicklermodus** einschalten, auf **Entpackte Erweiterung laden** klicken und den entpackten Ordner auswählen.
4. Eine Webseite öffnen und auf das Symbol der Erweiterung klicken (es steckt hinter dem Puzzleteil) oder `Alt+Q` drücken. Beim ersten Mal lädst du dort mit einem Klick das Modell herunter, danach kann es losgehen.

Während Qwen arbeitet, steht oben im Browser: „"Qwen im Browser" hat die Fehlerbehebung für diesen Browser gestartet“. Das ist normal, denn nur so kann eine Erweiterung echte Klicks machen. „Abbrechen“ hält Qwen an.

## Bedienen

- Qwen arbeitet in dem Tab, in dem du die Leiste benutzt. Jeden Schritt siehst du in der Leiste und als Rahmen auf der Seite.
- Du kannst jederzeit etwas dazwischenrufen, einfach schreiben und abschicken. `Esc` oder „Stopp“ hält an.
- Je genauer der Auftrag, desto besser: die Seite nennen, dann die Bedingungen.
- Bilder hängst du mit „Bild“ an oder fügst sie mit `Strg+V` ein.

## Was sie nicht ohne dich tut

Das prüft das Programm selbst. Das Modell kann sich nicht darüber hinwegsetzen.

- **Abschicken, veröffentlichen, kaufen, löschen, bestätigen, Dateien hochladen:** Vorher kommt immer eine Karte mit dem genauen Text, und nur dein Klick gibt es frei. Im Zweifel fragt sie lieber einmal zu oft, einen Modus ohne Nachfragen gibt es nicht.
- **Neue Seiten:** Auf Seiten, die du nicht selbst genannt oder geöffnet hast, fragt sie zuerst. „Immer“ gilt, bis du in den Einstellungen auf „Erlaubte Seiten vergessen“ klickst.
- **Passwörter, Codes, Kartendaten und Captchas** gibt sie nie ein. Dafür bittet sie dich.

Ganz verlassen solltest du dich darauf trotzdem nicht: Die Regeln erkennen Knöpfe an ihrer Beschriftung, und eine Webseite kann einen Knopf falsch beschriften. Eine Seite kann auch Text enthalten, der die KI in die Irre führen soll. Beim Online-Banking hat sie nichts verloren.

## Welches Modell

| Modell | Größe | Grafikspeicher | Eindruck |
| --- | --- | --- | --- |
| `qwen3.5:9b` | 6,6 GB | 8 GB | 1 bis 2,5 Sekunden je Schritt. Löste in den letzten Durchgängen sechs bis sieben von sieben Testaufgaben. |
| `qwen3.5:4b` | 3,4 GB | etwa 4,2 GB | 0,3 bis 1,5 Sekunden je Schritt. Löste vier bis sechs von sieben. Gut für kurze Aufträge, bei längeren verläuft es sich eher. |

Gemessen auf einer RTX 5060 mit 8 GB unter Linux mit Ollama 0.40, auf nachgebauten Seiten. Ohne Grafikkarte brauchte das kleine Modell auf einem schnellen Prozessor (Core Ultra 9 275HX) rund 8 Sekunden je Schritt. Hast du mehr Speicher, lade mit Ollama ein größeres Qwen-Modell und wähle es in den Einstellungen aus: Je größer, desto zuverlässiger.

Lies den Bericht trotzdem kritisch. Kleine Modelle übersehen manchmal ein Angebot, klicken einen Knopf zu viel oder melden Erfolg, obwohl ein Schritt fehlt. Bei jedem Treffer steht darum der Link dabei.

**Ein anderes Programm statt Ollama:** LM Studio (Port 1234) und llama.cpp (Port 8080) findet die Erweiterung von selbst, alles andere mit OpenAI-Schnittstelle über „Adresse der KI“. Stell dort mindestens 32768 Tokens Kontext ein. Trägst du einen Dienst im Internet ein, geht alles dorthin, was Qwen auf den Seiten sieht. Die Einstellungen warnen dann davor.

## Wenn etwas nicht geht

- **„Es fehlt noch die KI“:** Ollama läuft nicht. Starte es, die Leiste merkt es nach ein paar Sekunden.
- **Die erste Antwort dauert lange:** Das Modell wird geladen, je nach Festplatte bis zu einer Minute. Ollama gibt den Speicher fünf Minuten nach der letzten Frage wieder frei.
- **Auf dieser Seite geht nichts:** Einstellungen des Browsers und den Chrome Web Store darf keine Erweiterung bedienen.
- **Eine Seite sperrt Programme aus oder zeigt ein Captcha:** Das umgeht Qwen nicht. Löse das Captcha selbst und klick auf „Erledigt“.
- **Aktualisieren:** das neue ZIP in denselben Ordner entpacken und auf `chrome://extensions` bei der Erweiterung auf den runden Pfeil klicken.

Braucht Chrome, Chromium, Edge oder Brave ab Version 125. Geprüft ist es mit Chromium 159 unter Linux, unter Windows und macOS noch nicht. In Firefox geht es nicht, dort fehlt die nötige Schnittstelle. Die Oberfläche ist auf Deutsch, die Webseiten dürfen auch englisch, französisch, italienisch oder spanisch sein. Auf Seiten in anderen Sprachen fragt Qwen vor jedem unklaren Knopf.

## Für Entwickler

Reines JavaScript ohne Bauschritt und ohne fremde Pakete.

- `leiste.js`: Seitenleiste, Karten, Einstellungen
- `gespraech.js`: Unterhaltung mit dem Modell. Es schreibt kurze Befehle wie `> klick 14`, die laufen, während es noch weiterschreibt
- `browser.js`: Handgriffe im Browser über `chrome.debugger`
- `seite.js`: läuft in der Webseite und macht aus ihr nummerierten Text
- `regeln.js`: was den Klick des Nutzers braucht
- `ki.js`: Verbindung zu Ollama oder einer OpenAI-Schnittstelle

`node --test` prüft Regeln, Befehle und die Verbindung zur KI. Nach jeder Änderung an `regeln.js` laufen lassen.

[MIT-Lizenz](LICENSE). Kein Produkt von Alibaba, Ollama oder Google.
