// test-logic.mjs — validation pure (pas de DOM) du graphe du récit de game-chroniques/index.html
// Usage : node test-logic.mjs   →  affiche "N/N tests OK" et exit 0, ou liste les échecs et exit 1.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const htmlPath = join(here, 'index.html');

const results = [];
function test(name, fn) {
  try {
    fn();
    results.push({ name, ok: true, err: '' });
  } catch (e) {
    results.push({ name, ok: false, err: e.message });
  }
}
function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

// ---------- Chargement ----------
let story = null;
test('graphe extrait du HTML + ids uniques', () => {
  const html = readFileSync(htmlPath, 'utf8');
  const m = html.match(/<script id="story-data" type="application\/json">([\s\S]*?)<\/script>/);
  assert(m, 'bloc <script id="story-data" type="application/json"> introuvable dans index.html');
  story = JSON.parse(m[1]);
  assert(story && Array.isArray(story.nodes) && story.nodes.length > 0, 'story.nodes doit être un tableau non vide');
  assert(story.meta && story.meta.start, 'story.meta.start manquant');
  const ids = story.nodes.map((n) => n.id);
  assert(new Set(ids).size === ids.length, 'ids dupliqués : ' + ids.filter((id, i) => ids.indexOf(id) !== i).join(', '));
});

const nodes = story ? story.nodes : [];
const byId = new Map(nodes.map((n) => [n.id, n]));
const gaugeKeys = story && story.meta.gauges ? story.meta.gauges : ['rep', 'cachet', 'souv'];
const isEnd = (n) => n && n.type === 'end';

test('tous les choix pointent vers un nœud existant', () => {
  for (const n of nodes) {
    for (const c of n.choices || []) {
      assert(c.to && byId.has(c.to), `choix du nœud "${n.id}" pointe vers un nœud inconnu : "${c.to}"`);
      assert(typeof c.label === 'string' && c.label.trim().length > 0, `choix du nœud "${n.id}" sans label`);
    }
  }
});

test('tous les nœuds sont atteignables depuis start', () => {
  const seen = new Set([story.meta.start]);
  assert(byId.has(story.meta.start), `nœud de départ "${story.meta.start}" inexistant`);
  const queue = [story.meta.start];
  while (queue.length) {
    const n = byId.get(queue.shift());
    for (const c of n.choices || []) if (!seen.has(c.to)) { seen.add(c.to); queue.push(c.to); }
  }
  const orphans = nodes.filter((n) => !seen.has(n.id)).map((n) => n.id);
  assert(orphans.length === 0, 'nœuds inatteignables : ' + orphans.join(', '));
});

test('au moins 3 fins distinctes atteignables', () => {
  const seen = new Set([story.meta.start]);
  const queue = [story.meta.start];
  const ends = new Set();
  while (queue.length) {
    const n = byId.get(queue.shift());
    if (isEnd(n)) { ends.add(n.ending || n.id); continue; }
    for (const c of n.choices || []) if (!seen.has(c.to)) { seen.add(c.to); queue.push(c.to); }
  }
  assert(ends.size >= 3, `seulement ${ends.size} fin(s) atteignable(s) (fins : ${[...ends].join(' | ')})`);
});

test('aucune boucle infinie sans fin (chaque nœud mène à une fin)', () => {
  // mémorisation DFS : atteintFin(id) = true/false ; les fins triviales = true
  const memo = new Map();
  const visiting = new Set();
  function reachesEnd(id) {
    if (memo.has(id)) return memo.get(id);
    const n = byId.get(id);
    if (!n) return false;
    if (isEnd(n)) { memo.set(id, true); return true; }
    if (visiting.has(id)) return false; // cycle : tranché par les autres branches
    visiting.add(id);
    let any = (n.choices || []).some((c) => reachesEnd(c.to));
    visiting.delete(id);
    memo.set(id, any);
    return any;
  }
  const doomed = nodes.filter((n) => !reachesEnd(n.id)).map((n) => n.id);
  assert(doomed.length === 0, 'nœuds qui ne mènent jamais à une fin : ' + doomed.join(', '));
});

test('entre 30 et 45 nœuds de choix', () => {
  const n = nodes.filter((x) => !isEnd(x)).length;
  assert(n >= 30 && n <= 45, `${n} nœuds de choix (attendu : 30–45)`);
});

test('effets de jauges bornés (clés valides, entiers dans [-3;+3])', () => {
  for (const nd of nodes) {
    for (const c of nd.choices || []) {
      if (!c.fx) continue;
      for (const [k, v] of Object.entries(c.fx)) {
        assert(gaugeKeys.includes(k), `nœud "${nd.id}" : clé de jauge inconnue "${k}"`);
        assert(Number.isInteger(v) && v >= -3 && v <= 3, `nœud "${nd.id}" : effet "${k}"=${v} hors bornes [-3;+3]`);
      }
    }
  }
});

test('fins bien formées (titre + texte distincts)', () => {
  const ends = nodes.filter(isEnd);
  assert(ends.length >= 3, 'moins de 3 nœuds de type end');
  const names = new Set();
  for (const e of ends) {
    assert(typeof e.ending === 'string' && e.ending.trim().length > 0, `fin "${e.id}" sans titre`);
    assert(typeof e.flavor === 'string' && e.flavor.trim().length > 20, `fin "${e.id}" sans texte d'épilogue`);
    assert(!names.has(e.ending), 'fin dupliquée : ' + e.ending);
    names.add(e.ending);
  }
});

test('chaque nœud de choix propose au moins 1 choix', () => {
  for (const nd of nodes) {
    if (isEnd(nd)) continue;
    assert(Array.isArray(nd.choices) && nd.choices.length >= 1, `nœud "${nd.id}" sans choix (cul-de-sac)`);
    assert(typeof nd.text === 'string' && nd.text.trim().length > 0, `nœud "${nd.id}" sans texte`);
  }
});

// ---------- Rapport ----------
const total = results.length;
const ok = results.filter((r) => r.ok).length;
for (const r of results) {
  console.log((r.ok ? 'OK  ' : 'FAIL') + ' — ' + r.name + (r.ok ? '' : '\n      ↳ ' + r.err));
}
console.log('');
if (ok === total) {
  console.log(`${ok}/${total} tests OK`);
  process.exit(0);
} else {
  console.log(`${ok}/${total} tests OK — ${total - ok} échec(s)`);
  process.exit(1);
}
