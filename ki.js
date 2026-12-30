// Verbindung zur KI auf diesem PC: Ollama oder jedes Programm mit OpenAI-Schnittstelle (LM Studio, llama.cpp …).

const BEKANNT = ['http://127.0.0.1:11434', 'http://127.0.0.1:1234/v1', 'http://127.0.0.1:8080/v1'];      // Ollama, LM Studio, llama.cpp
// Ollama bestraft bei Qwen von sich aus jedes Wort, das schon dasteht. Hier muss das Modell aber Nummern und Namen von der Seite wiederholen
const OHNE_STRAFE = {presence_penalty: 0, frequency_penalty: 0, repeat_penalty: 1};
const KONTEXT = 32768;                                      // so viel behält das Modell im Kopf. Ollama nimmt sonst nur 4096
// Zum Herunterladen, wenn Ollama noch leer ist
export const MODELLE = [{name: 'qwen3.5:9b', gb: 6.6, fuer: 'genauer, für Grafikkarten ab 8 GB'}, {name: 'qwen3.5:4b', gb: 3.4, fuer: 'schneller, für schwächere PCs'}];

// Bleibt alles auf diesem PC oder im eigenen Netz? Ollamas „cloud“-Modelle rechnen im Internet
export const lokal = ({adresse, modell = ''}) => !/cloud$/i.test(modell)
  && /^([^.]+|(127|10)(\.\d+){3}|192\.168(\.\d+){2}|172\.(1[6-9]|2\d|3[01])(\.\d+){2}|.+\.(local|lan|home|fritz\.box))$/i.test(new URL(adresse).hostname);
const kopf = k => ({'Content-Type': 'application/json', ...k?.schluessel && {Authorization: 'Bearer ' + k.schluessel}});

async function json(url, k, zeit = 2500) {
  const a = await fetch(url, {headers: kopf(k), signal: AbortSignal.timeout(zeit)});
  if (!a.ok) throw Error(a.status);
  return a.json();
}

// Ollama lehnt Anfragen von Erweiterungen ab (Fehler 403), weil sie sich mit einer chrome-extension://-Adresse melden. Die Kopfzeile fällt darum weg,
// aber nur für unsere eigenen Anfragen an diese Adresse: Webseiten bleiben ausgesperrt
const anmelden = adresse => chrome.declarativeNetRequest.updateSessionRules({removeRuleIds: [1], addRules: [{id: 1,
  action: {type: 'modifyHeaders', requestHeaders: [{header: 'origin', operation: 'remove'}]},
  condition: {urlFilter: '|' + adresse + '/', initiatorDomains: [chrome.runtime.id], resourceTypes: ['xmlhttprequest']}}]});

async function schau(adresse, schluessel) {
  adresse = adresse.trim().replace(/\/+$/, '').replace(/^(?!https?:)/i, 'http://');
  const brauchbar = l => l.filter(m => !/embed|rerank|whisper|\btts\b|\bbge\b/i.test(m));
  try { return {adresse, ollama: true, modelle: brauchbar((await json(adresse + '/api/tags')).models.map(m => m.name))}; } catch { /* kein Ollama */ }
  for (const a of [adresse, adresse + '/v1']) {
    try { return {adresse: a, schluessel, modelle: brauchbar((await json(a + '/models', {schluessel})).data.map(m => m.id))}; } catch { /* auch nicht */ }
  }
}

// Sucht die KI. Liefert {adresse, ollama, modelle, modell, sieht, kontext} oder null; ohne modell läuft das Programm, hat aber noch keines
export async function finden({adresse, modell, schluessel} = {}) {
  const da = (await Promise.all((adresse ? [adresse] : BEKANNT).map(a => schau(a, schluessel)))).filter(Boolean), k = da.find(o => o.modelle.length) || da[0];
  if (!k) return null;
  const hier = k.modelle.filter(m => !/cloud$/i.test(m));   // „cloud“ nur, wenn er es selbst auswählt
  k.modell = k.modelle.includes(modell) ? modell : [/qwen3\.5/i, /qwen[34]/i, /qwen/i, /./].map(r => hier.find(m => r.test(m))).find(Boolean);
  Object.assign(k, {sieht: true, kontext: KONTEXT});
  if (k.ollama) {
    await anmelden(k.adresse);
    const a = k.modell && await fetch(k.adresse + '/api/show', {method: 'POST', body: JSON.stringify({model: k.modell})}).catch(() => null);
    if (a?.ok) {                                            // Programme, die Ollama nur nachahmen, kennen das nicht
      const {capabilities = [], model_info = {}} = await a.json();
      k.sieht = capabilities.includes('vision');
      k.kontext = Math.min(KONTEXT, Object.entries(model_info).find(([n]) => n.endsWith('.context_length'))?.[1] || KONTEXT);
    }
  }
  return k;
}

export const geladen = async k => !k.ollama || await json(k.adresse + '/api/ps').then(d => d.models.some(m => m.name === k.modell), () => true);

async function* zeilen(antwort) {
  let rest = '';
  for await (const t of antwort.body.pipeThrough(new TextDecoderStream())) {
    const z = (rest + t).split('\n');
    rest = z.pop();
    yield* z;
  }
  yield rest;
}
async function fehler(antwort) {
  const t = await antwort.text().catch(() => ''), m = /"(?:error|message)"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(t);
  return Error(`Die KI antwortet nicht (Fehler ${antwort.status}${m ? ': ' + m[1].slice(0, 300) : ''}).`);
}

// Eine Antwort des Modells. neu(Text) läuft bei jedem Stück, bei true ist Schluss. Liefert die Zahl der Tokens samt Unterhaltung
export async function schreiben(k, msgs, {laenge = 2500, temperatur = 0, signal, neu}) {
  const senden = (weg, inhalt) => fetch(k.adresse + weg, {method: 'POST', headers: kopf(k), signal, body: JSON.stringify({model: k.modell, stream: true, ...inhalt})});
  let a;
  if (k.ollama) {
    const messages = msgs.map(({role, content: c}) => typeof c === 'string' ? {role, content: c}
      : {role, content: c.filter(t => t.type === 'text').map(t => t.text).join('\n'), images: c.filter(t => t.type === 'image_url').map(t => t.image_url.url.split(',')[1])});
    a = await senden('/api/chat', {messages, think: false, options: {num_ctx: k.kontext, num_predict: laenge, temperature: temperatur, top_p: 0.9, ...OHNE_STRAFE}});
  } else {
    const grund = {messages: msgs, stream_options: {include_usage: true}, max_tokens: laenge, temperature: temperatur, top_p: 0.9};
    a = await senden('/chat/completions', {...grund, ...OHNE_STRAFE, chat_template_kwargs: {enable_thinking: false}});
    if (a.status === 400 || a.status === 422) a = await senden('/chat/completions', grund);      // fremde Dienste kennen diese Felder nicht
  }
  if (!a.ok) throw await fehler(a);
  let tokens = 0, anfang = '', bereit = false;
  const ohneGedanken = t => {                               // manche Programme schreiben <think>…</think> vor die Antwort
    if (bereit) return t;
    anfang = (anfang + t).trimStart();
    const zu = anfang.indexOf('</think>');
    if (anfang.startsWith('<think>') ? zu < 0 : '<think>'.startsWith(anfang)) return '';
    bereit = true;
    return zu < 0 || !anfang.startsWith('<think>') ? anfang : anfang.slice(zu + 8).trimStart();
  };
  for await (let z of zeilen(a)) {
    z = z.replace(/^data:/, '').trim();
    if (!z.startsWith('{')) continue;
    const d = JSON.parse(z);
    if (d.error) throw Error(`Die KI meldet: ${d.error.message || d.error}`);
    tokens = (d.prompt_eval_count || 0) + (d.eval_count || 0) || d.usage?.total_tokens || tokens;
    const t = ohneGedanken(d.message?.content ?? d.choices?.[0]?.delta?.content ?? '');
    if (t && await neu(t)) return tokens;
  }
  if (!bereit && anfang && !anfang.startsWith('<think>')) await neu(anfang);
  return tokens;
}

// Lädt ein Modell mit Ollama herunter, es kommt in mehreren Teilen. fortschritt(geladen, gesamt, fast fertig).
// Ein abgebrochener Download geht beim nächsten Mal dort weiter
export async function laden({adresse}, model, fortschritt, signal) {
  const a = await fetch(adresse + '/api/pull', {method: 'POST', body: JSON.stringify({model}), signal});
  if (!a.ok) throw await fehler(a);
  const teile = new Map(), summe = was => [...teile.values()].reduce((s, t) => s + (t[was] || 0), 0);
  for await (const z of zeilen(a)) {
    if (!z.trim()) continue;
    const d = JSON.parse(z);
    if (d.error) throw Error(d.error);
    if (d.digest) teile.set(d.digest, d);
    fortschritt(summe('completed'), summe('total'), !d.digest && teile.size > 0);
  }
}
