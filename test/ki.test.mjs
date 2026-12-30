// Findet die Erweiterung die KI, und versteht sie beide Schnittstellen? Mit einem Platzhalter-Server, ohne echtes Modell.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {finden, geladen, laden, lokal, schreiben} from '../ki.js';

let regel, gefragt;
globalThis.chrome = {runtime: {id: 'x'}, declarativeNetRequest: {updateSessionRules: async r => { [regel] = r.addRules; }}};
const zeilen = (...l) => l.map(x => JSON.stringify(x) + '\n').join('');
async function server(t, wege) {
  const s = createServer((q, a) => {
    let k = '';
    q.on('data', d => { k += d; }).on('end', () => {
      gefragt = k && JSON.parse(k);
      const w = wege[q.url], [code, text] = !w ? [404, ''] : typeof w === 'function' ? w(gefragt, q.headers) : [200, w];
      a.writeHead(code).end(typeof text === 'string' ? text : JSON.stringify(text));
    });
  });
  await new Promise(f => s.listen(0, '127.0.0.1', f));
  t.after(() => s.close());
  return `http://127.0.0.1:${s.address().port}`;
}
const antwort = async (k, msgs = [{role: 'user', content: 'x'}], stopp = () => false) => { let t = ''; const n = await schreiben(k, msgs, {neu: s => { t += s; return stopp(t); }}); return [t, n]; };

test('Ollama: finden, Modell wählen, schreiben', async t => {
  const adresse = await server(t, {
    '/api/tags': {models: ['nomic-embed-text:latest', 'qwen3.5:cloud', 'llama3:8b', 'qwen3.5:4b'].map(name => ({name}))},
    '/api/show': {capabilities: ['completion', 'vision'], model_info: {'qwen35.context_length': 262144}},
    '/api/ps': {models: []},
    '/api/chat': zeilen({message: {content: '<thi'}}, {message: {content: 'nk>grübel</think>\n> kl'}}, {message: {content: 'ick 3'}}, {message: {content: ''}, done: true, prompt_eval_count: 90, eval_count: 10})});
  const k = await finden({adresse: adresse + '/'});
  assert.deepEqual([k.adresse, k.ollama, k.modell, k.sieht, k.kontext], [adresse, true, 'qwen3.5:4b', true, 32768]);
  assert.ok(!k.modelle.includes('nomic-embed-text:latest') && regel.condition.urlFilter === `|${adresse}/` && regel.condition.initiatorDomains[0] === 'x');
  assert.equal((await finden({adresse, modell: 'llama3:8b'})).modell, 'llama3:8b');
  assert.equal(await geladen(k), false);
  assert.deepEqual(await antwort(k, [{role: 'user', content: [{type: 'image_url', image_url: {url: 'data:image/png;base64,QUJD'}}, {type: 'text', text: 'Was ist das?'}]}]), ['> klick 3', 100]);
  assert.deepEqual([gefragt.messages[0], gefragt.think, gefragt.options.num_ctx], [{role: 'user', content: 'Was ist das?', images: ['QUJD']}, false, 32768]);
  assert.deepEqual((await antwort(k, undefined, s => s.includes('kl')))[0], '> kl');      // hört sofort auf, wenn genug da ist
});

test('OpenAI-Schnittstelle: ohne /v1 eingegeben, mit Schlüssel, fremdes Feld abgelehnt', async t => {
  const adresse = await server(t, {
    '/v1/models': (_, h) => h.authorization === 'Bearer geheim' ? [200, {data: [{id: 'irgendwas'}]}] : [401, ''],
    '/v1/chat/completions': k => k.chat_template_kwargs ? [400, ''] : [200, `data: ${JSON.stringify({choices: [{delta: {role: 'assistant'}}]})}\n\ndata: ${JSON.stringify({choices: [{delta: {content: 'Öl <b>'}}]})}\n\ndata: ${JSON.stringify({choices: [], usage: {total_tokens: 7}})}\n\ndata: [DONE]\n`]});
  assert.equal(await finden({adresse}), null);
  const k = await finden({adresse, schluessel: 'geheim'});
  assert.deepEqual([k.adresse, k.modell, k.ollama], [adresse + '/v1', 'irgendwas', undefined]);
  assert.deepEqual(await antwort(k), ['Öl <b>', 7]);
});

test('Fehler kommen verständlich an', async t => {
  const adresse = await server(t, {'/api/chat': () => [404, {error: "model 'x' not found"}], '/api/pull': zeilen({status: 'x'}, {error: 'pull model manifest: file does not exist'})}), k = {adresse, ollama: true, modell: 'x'};
  await assert.rejects(antwort(k), /Fehler 404: model 'x' not found/);
  await assert.rejects(laden(k, 'x', () => {}), /does not exist/);
  assert.equal(await finden({adresse: 'http://127.0.0.1:9'}), null);
  const halb = await finden({adresse: await server(t, {'/api/tags': {models: [{name: 'qwen4'}]}})});      // ahmt Ollama nur nach, /api/show fehlt
  assert.deepEqual([halb.modell, halb.sieht, halb.kontext], ['qwen4', true, 32768]);
});

test('Modell herunterladen meldet den Fortschritt', async t => {
  const adresse = await server(t, {'/api/pull': zeilen({status: 'pulling manifest'}, {status: 'pulling a', digest: 'a', total: 10}, {status: 'pulling a', digest: 'a', total: 10, completed: 10}, {status: 'pulling b', digest: 'b', total: 30, completed: 5}, {status: 'success'})}), da = [];
  await laden({adresse}, 'qwen3.5:4b', (...x) => da.push(x));
  assert.deepEqual([da, gefragt], [[[0, 0, false], [0, 10, false], [10, 10, false], [15, 40, false], [15, 40, true]], {model: 'qwen3.5:4b'}]);
});

test('Läuft die KI auf dem eigenen PC?', () => {
  for (const adresse of ['http://127.0.0.1:11434', 'http://localhost:1234/v1', 'http://192.168.1.5:8080', 'http://pc.local:1', 'http://keller:11434', 'http://[::1]:80']) assert.ok(lokal({adresse}), adresse);
  for (const adresse of ['https://api.openai.com/v1', 'https://127.0.0.1.boese.com', 'https://localhost.boese.com/v1', 'http://8.8.8.8']) assert.ok(!lokal({adresse}), adresse);
  assert.ok(!lokal({adresse: 'http://127.0.0.1:11434', modell: 'qwen3.5:cloud'}));
});
