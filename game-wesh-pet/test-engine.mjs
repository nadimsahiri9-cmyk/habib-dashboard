// Tests headless de la logique Wesh Pet — extrait le bloc /*ENGINE-BEGIN*/../*ENGINE-END*/
// de index.html et l'exécute dans Node (zéro DOM, zéro réseau).
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('./index.html', import.meta.url), 'utf8');
const m = html.match(/\/\*ENGINE-BEGIN\*\/([\s\S]*?)\/\*ENGINE-END\*\//);
if (!m) { console.error('Bloc ENGINE introuvable'); process.exit(1); }

const mod = { exports: {} };
new Function('module', 'exports', m[1])(mod, mod.exports);
const E = mod.exports;

let passed = 0, failed = 0;
function check(name, cond) {
  if (cond) { passed++; console.log('  ✔ ' + name); }
  else { failed++; console.error('  ✘ ' + name); }
}
const H = 3600000;               // 1 heure en ms
const T0 = Date.UTC(2026, 11, 8, 14, 0, 0); // 14h UTC → jour
const TN = Date.UTC(2026, 11, 8, 23, 0, 0); // 23h UTC → nuit
function fresh(now = T0) { return E.defaultState(now); }
function rngSeq(vals) { let i = 0; return () => vals[i++ % vals.length]; }

console.log('— Constantes & identité —');
check('clé de sauvegarde = wesh_pet_save_v1', E.SAVE_KEY === 'wesh_pet_save_v1');
check('version de save = 1', E.VERSION === 1);
check('3 stades d\'évolution', E.STAGES.length === 3);
check('stade 0 = Petit Wesh', E.STAGES[0] === 'Petit Wesh');
check('stade 1 = Wesh Confirmé', E.STAGES[1] === 'Wesh Confirmé');
check('stade 2 = Gros de la Zone', E.STAGES[2] === 'Gros de la Zone');
check('3 cosmétiques définis', E.COSMETICS.length === 3);
check('5 événements définis', Object.keys(E.EVENTS).length === 5);

console.log('— clamp / num / str —');
check('clamp dans les bornes', E.clamp(50, 0, 100) === 50);
check('clamp sous le min', E.clamp(-5, 0, 100) === 0);
check('clamp au-dessus du max', E.clamp(150, 0, 100) === 100);
check('num sur NaN → défaut', E.num('abc', 7) === 7);
check('num sur nombre valide', E.num('42', 0) === 42);
check('num sur Infinity → défaut', E.num(Infinity, 3) === 3);
check('str sur chaîne vide → défaut', E.str('', 'x') === 'x');
check('str sur nombre → défaut', E.str(12, 'x') === 'x');

console.log('— defaultState —');
{
  const s = fresh();
  check('stats initiales à 80/80/80/70', s.stats.faim === 80 && s.stats.proprete === 80 && s.stats.energie === 80 && s.stats.humeur === 70);
  check('respect initial = 0', s.respect === 0);
  check('pas endormi au départ', s.sleeping === false);
  check('born/last = now', s.born === T0 && s.last === T0);
  check('pas de banc actif', s.bancUntil === 0);
  check('respect = nombre', typeof s.respect === 'number');
}

console.log('— loadSave : tolérance & défauts —');
{
  const r1 = E.loadSave(null, T0);
  check('null → état frais', r1.fresh === true && r1.state.stats.faim === 80);
  const r2 = E.loadSave(undefined, T0);
  check('undefined → état frais', r2.fresh === true);
  const r3 = E.loadSave('', T0);
  check('chaîne vide → état frais', r3.fresh === true);
  const r4 = E.loadSave('{cassé===', T0);
  check('JSON invalide → état frais', r4.fresh === true && r4.migrated === false);
  const r5 = E.loadSave('42', T0);
  check('JSON non-objet → état frais', r5.fresh === true);
  const r6 = E.loadSave('null', T0);
  check('JSON null → état frais', r6.fresh === true);
}
{
  const good = E.saveState(fresh());
  const r = E.loadSave(good, T0 + 1000);
  check('save valide rechargée', r.fresh === false && r.state.stats.faim === 80);
  check('save valide non marquée migrated', r.migrated === false);
}
{
  const s = fresh();
  s.stats.faim = 200; s.respect = -10; s.name = 12345; s.sleeping = 1;
  const r = E.loadSave(E.saveState(s), T0);
  check('faim 200 bornée à 100', r.state.stats.faim === 100);
  check('respect négatif rejeté → 0', r.state.respect === 0);
  check('name non-string → défaut "Wesh"', r.state.name === 'Wesh');
  check('sleeping vérité-casté', r.state.sleeping === true);
}
{
  const s = fresh();
  s.stats = null; s.cd = 'nawak';
  const r = E.loadSave(E.saveState(s), T0);
  check('stats null → défauts propres', r.state.stats.faim === 80 && r.state.stats.proprete === 80);
  check('cd invalide → objet cd propre', r.state.cd && typeof r.state.cd === 'object');
}
{
  const r = E.loadSave('{"v":0,"faim":99}', T0);
  check('ancienne version → migrated=true', r.migrated === true);
  check('migration → stats par défaut', r.state.stats.faim === 80);
  check('migration → version remontée à 1', r.state.v === 1);
}
{
  const s = fresh();
  s.stats.faim = 'soixante';
  const r = E.loadSave(E.saveState(s), T0);
  check('stat non-numérique → défaut', r.state.stats.faim === 80);
}

console.log('— decay éveillé (horloge mockée) —');
{
  const s = fresh();
  E.applyTime(s, T0 + H);
  check('faim -6/h éveillé', Math.abs(s.stats.faim - 74) < 1e-9);
  check('propreté -2.5/h', Math.abs(s.stats.proprete - 77.5) < 1e-9);
  check('humeur -3.5/h', Math.abs(s.stats.humeur - 66.5) < 1e-9);
  check('énergie -5/h', Math.abs(s.stats.energie - 75) < 1e-9);
}
{
  const s = fresh();
  E.applyTime(s, T0 + 2 * H);
  check('2h : faim -12', Math.abs(s.stats.faim - 68) < 1e-9);
}
{
  const s = fresh();
  const r = E.applyTime(s, T0);
  check('dt=0 → rien ne bouge', r.elapsed === 0 && s.stats.faim === 80);
}
{
  const s = fresh();
  s.stats.faim = 3;
  E.applyTime(s, T0 + H);
  check('faim planchée à 0, jamais négative', s.stats.faim === 0);
}
{
  const s = fresh();
  s.last = T0 - 10 * H; // horsligne 10h
  E.applyTime(s, T0);
  check('decay offline 10h : faim 80→20', Math.abs(s.stats.faim - 20) < 1e-9);
  check('decay offline 10h : humeur 70→35', Math.abs(s.stats.humeur - 35) < 1e-9);
}
{
  const s = fresh();
  s.last = 'corrompu';
  E.applyTime(s, T0);
  check('last corrompu → dt 0, pas de crash', s.stats.faim === 80 && s.last === T0);
}

console.log('— decay endormi & réveil auto —');
{
  const s = fresh();
  s.sleeping = true;
  E.applyTime(s, T0 + H);
  check('endormi : énergie +14/h', Math.abs(s.stats.energie - 94) < 1e-9);
  check('endormi : faim -1.5/h', Math.abs(s.stats.faim - 78.5) < 1e-9);
  check('endormi : propreté -0.5/h', Math.abs(s.stats.proprete - 79.5) < 1e-9);
}
{
  const s = fresh();
  s.sleeping = true;
  s.stats.energie = 90;
  const r = E.applyTime(s, T0 + H);
  check('énergie pleine → réveil auto', r.wokeUp === true && s.sleeping === false);
  check('réveil raison = energie', r.reason === 'energie');
}
{
  const s = fresh();
  s.sleeping = true;
  s.stats.faim = 1;
  const r = E.applyTime(s, T0 + H);
  check('faim 0 pendant dodo → réveil', r.wokeUp === true && r.reason === 'faim');
}

console.log('— tour au banc —');
{
  const s = fresh();
  const r = E.toggleBanc(s, T0);
  check('banc activé', r.ok === true && s.bancUntil === T0 + E.BANC_MS);
  E.applyTime(s, T0 + H); // 1h mais banc = 10 min → expire
  check('banc expiré → retour decay normal', s.bancUntil === 0);
}
{
  const s = fresh();
  E.toggleBanc(s, T0);
  E.applyTime(s, T0 + 5 * 60000); // 5 min, banc encore actif
  check('banc : humeur +10/h', Math.abs(s.stats.humeur - (70 + 10 * (5 / 60))) < 1e-9);
  check('banc : énergie -1/h (quasi stable)', Math.abs(s.stats.energie - (80 - 1 * (5 / 60))) < 1e-9);
}
{
  const s = fresh();
  E.toggleBanc(s, T0);
  const r = E.toggleBanc(s, T0 + 60000);
  check('2e toggle quitte le banc', r.ok === true && s.bancUntil === 0);
}
{
  const s = fresh();
  s.sleeping = true;
  const r = E.toggleBanc(s, T0);
  check('banc refusé pendant dodo', r.ok === false);
}

console.log('— humeurs —');
{
  const s = fresh();
  check('tout va bien → content', E.getMood(s) === 'content');
  s.stats.faim = 24;
  check('faim <25 → crevette', E.getMood(s) === 'crevette');
  s.stats.faim = 30; s.stats.proprete = 20;
  check('propreté <25 → crampté', E.getMood(s) === 'crampte');
  s.stats.proprete = 50; s.stats.energie = 10;
  check('énergie <25 → crampté', E.getMood(s) === 'crampte');
  s.stats.energie = 80; s.stats.humeur = 10;
  check('humeur <25 → énervé', E.getMood(s) === 'enerve');
  s.stats.humeur = 50; s.sleeping = true;
  check('endormi prioritaire', E.getMood(s) === 'endormi');
  s.sleeping = false; s.stats.faim = 10; s.stats.humeur = 5;
  check('crevette prioritaire sur énervé', E.getMood(s) === 'crevette');
}
{
  const s = fresh();
  s.stats.energie = 20; s.stats.humeur = 5;
  check('crampté prioritaire sur énervé', E.getMood(s) === 'crampte');
}
check('libellés humeurs définis pour les 5 états', ['content', 'crevette', 'enerve', 'crampte', 'endormi'].every(k => typeof E.MOOD_LABELS[k] === 'string'));

console.log('— dodo —');
{
  const s = fresh();
  const r = E.toggleDodo(s, T0);
  check('dodo activé', r.ok === true && s.sleeping === true);
  check('dodo annule le banc', r.ok === true && s.bancUntil === 0);
  const r2 = E.toggleDodo(s, T0 + 1000);
  check('re-toggle réveille', r2.ok === true && s.sleeping === false && r2.woke === true);
}

console.log('— bouffer : 3 plats, effets différents —');
{
  const s = fresh();
  const r = E.feed(s, T0, 'kebab');
  check('kebab accepté', r.ok === true);
  check('kebab : faim +30', s.stats.faim === 100); // 80+30 clampé... 80+30=110→100
  check('kebab : propreté -6', s.stats.proprete === 74);
  check('kebab : humeur +8', s.stats.humeur === 78);
  check('kebab : pas de respect', s.respect === 0);
}
{
  const s = fresh();
  E.feed(s, T0, 'croque');
  check('croque : faim +18', s.stats.faim === 98);
  check('croque : énergie +12', s.stats.energie === 92);
  check('croque : propreté intacte', s.stats.proprete === 80);
}
{
  const s = fresh();
  E.feed(s, T0, 'plat');
  check('plat de maman : faim +45', s.stats.faim === 100);
  check('plat de maman : humeur +15', s.stats.humeur === 85);
  check('plat de maman : respect +1', s.respect === 1);
}
{
  const s = fresh();
  E.feed(s, T0, 'kebab');
  const r = E.feed(s, T0 + 30000, 'croque'); // 30s < cd 60s
  check('cooldown bouffer : refus à 30s', r.ok === false);
  const r2 = E.feed(s, T0 + 60000, 'croque');
  check('cooldown bouffer : ok à 60s', r2.ok === true);
}
{
  const s = fresh();
  s.sleeping = true;
  const r = E.feed(s, T0, 'kebab');
  check('bouffer refusé pendant dodo', r.ok === false);
}
{
  const s = fresh();
  const r = E.feed(s, T0, 'sushi');
  check('plat inconnu refusé', r.ok === false);
}
{
  const s = fresh();
  s.stats.faim = 95;
  E.feed(s, T0, 'plat');
  check('faim clampée à 100 après repas', s.stats.faim === 100);
}

console.log('— laver / caresser —');
{
  const s = fresh();
  s.stats.proprete = 30;
  const r = E.wash(s, T0);
  check('laver : propreté à 100', s.stats.proprete === 100);
  check('laver : humeur -5', s.stats.humeur === 65);
  check('laver : compteur incrémenté', s.washCount === 1);
}
{
  const s = fresh();
  s.stats.proprete = 100;
  const r = E.wash(s, T0);
  check('laver un pet déjà propre : ok, message dédié', r.ok === true);
}
{
  const s = fresh();
  const r = E.caresser(s, T0);
  check('caresser : humeur +10', s.stats.humeur === 80);
  check('caresser : énergie +2', s.stats.energie === 82);
  const r2 = E.caresser(s, T0 + 10000);
  check('cooldown caresse : refus à 10s', r2.ok === false);
  const r3 = E.caresser(s, T0 + E.CARE_CD);
  check('cooldown caresse : ok après 30s', r3.ok === true);
}
{
  const s = fresh();
  s.stats.humeur = 95;
  E.caresser(s, T0);
  check('caresse sur humeur >90 : seulement +3', s.stats.humeur === 98);
}
{
  const s = fresh();
  s.sleeping = true;
  check('caresser refusé pendant dodo', E.caresser(s, T0).ok === false);
  check('laver refusé pendant dodo', E.wash(s, T0).ok === false);
}

console.log('— cracher du flow —');
{
  check('flowScore(0) = 0', E.flowScore(0) === 0);
  check('flowScore(5) = 60', E.flowScore(5) === 60);
  check('flowScore(9) = 100', E.flowScore(9) === 100);
  check('flowScore(50) plafonné à 100', E.flowScore(50) === 100);
  check('flowScore(-3) = 0', E.flowScore(-3) === 0);
  check('flowScore("x") = 0', E.flowScore('x') === 0);
}
{
  const s = fresh();
  const r = E.cracherFlow(s, T0, 8);
  check('flow 8 taps → score 96', r.ok === true && r.score === 96);
  check('flow : respect +4.8', Math.abs(s.respect - 4.8) < 1e-9);
  check('bestFlow enregistré', s.bestFlow === 96);
  const r2 = E.cracherFlow(s, T0 + 60000, 8);
  check('cooldown flow : refus avant 5 min', r2.ok === false);
  const r3 = E.cracherFlow(s, T0 + E.FLOW_CD, 4);
  check('cooldown flow : ok après 5 min', r3.ok === true);
  check('bestFlow conserve le max', s.bestFlow === 96);
}
{
  const s = fresh();
  E.cracherFlow(s, T0, 2); // score 24 → gain 1.2
  check('petit flow = petit respect', Math.abs(s.respect - 1.2) < 1e-9);
}
{
  const s = fresh();
  s.sleeping = true;
  check('flow refusé pendant dodo', E.cracherFlow(s, T0, 8).ok === false);
}

console.log('— respect : jamais de baisse —');
{
  const s = fresh();
  s.respect = 42;
  E.feed(s, T0, 'kebab');
  E.wash(s, T0 + E.EAT_CD);
  E.caresser(s, T0 + E.EAT_CD + E.CARE_CD);
  check('aucune action ne baisse le respect', s.respect === 42);
  const loaded = E.loadSave(E.saveState(s), T0);
  check('round-trip save préserve le respect', loaded.state.respect === 42);
}

console.log('— événements aléatoires —');
{
  const s = fresh();
  s.nextEvent = T0 - 1;
  const rng = rngSeq([0.001]); // pool nuit : police en tête
  const res = E.tick(s, T0, rng);
  check('événement déclenché quand nextEvent dépassé', res.events.length >= 1);
  check('nextEvent replanifié dans le futur', s.nextEvent > T0);
  check('fenêtre de planification 20-40 min', s.nextEvent - T0 >= 20 * 60000 && s.nextEvent - T0 <= 40 * 60000);
}
{
  const s = fresh();
  s.nextEvent = 0;
  const res = E.tick(s, T0, rngSeq([0.5]));
  check('premier tick → simple planification, pas d\'event', res.events.length === 0);
}
{
  const s = fresh();
  s.nextEvent = T0 - 1;
  const before = s.stats.faim;
  const res = E.tick(s, T0, rngSeq([0.999])); // pool jour : kebabier en fin de pool → index floor(0.999*5)=4
  check('event jour index 4 = kebabier', res.events[0].id === 'kebabier');
  check('kebabier : faim +25', s.stats.faim === Math.min(100, before + 25));
}
{
  const s = fresh();
  s.nextEvent = T0 - 1;
  const res = E.tick(s, T0, rngSeq([0.0])); // pool jour : pluie
  check('event pluie : propreté +15', res.events[0].id === 'pluie' && s.stats.proprete === 95);
}
{
  const s = fresh();
  s.nextEvent = T0 - 1;
  const res = E.tick(s, T0, rngSeq([0.299])); // index 1 jour = grand-mère
  check('grand-mère : faim +20 et humeur +10', res.events[0].id === 'grandmere' && s.stats.faim === 100 && s.stats.humeur === 80);
}
{
  const s = fresh();
  s.nextEvent = T0 - 1;
  const res = E.tick(s, T0, rngSeq([0.599])); // index 2 jour = rappeur
  check('rappeur : respect +3', res.events[0].id === 'rappeur' && s.respect === 3);
}
{
  const s = fresh();
  s.nextEvent = T0 - 1;
  const res = E.tick(s, T0, rngSeq([0.799])); // index 3 jour = police
  check('police : rien ne bouge (stats ET respect)', res.events[0].id === 'police' && s.respect === 0 && s.stats.faim === 80 && s.stats.humeur === 70 && s.stats.proprete === 80 && s.stats.energie === 80);
}
{
  const s = fresh();
  s.nextEvent = T0 - 1;
  const res = E.tick(s, TN, rngSeq([0.1])); // pool nuit index 0 = police
  check('pool nuit : police en premier', res.events[0].id === 'police');
}
{
  const s = fresh();
  s.nextEvent = T0 - 1;
  const res = E.tick(s, TN, rngSeq([0.3])); // pool nuit index 1 = kebabier
  check('pool nuit : kebabier plus fréquent la nuit', res.events[0].id === 'kebabier');
}
{
  const s = fresh();
  s.nextEvent = T0 - 1;
  s.sleeping = true;
  const res = E.tick(s, T0, rngSeq([0.5]));
  check('pas d\'event pendant le dodo', res.events.length === 0);
  check('nextEvent préservé pendant dodo', s.nextEvent === T0 - 1);
}
{
  const s = fresh();
  s.nextEvent = T0 - 1;
  E.fireEvent(s, T0, 'rappeur');
  E.fireEvent(s, T0, 'rappeur');
  check('eventCount comptabilisé', s.eventCount === 2);
}
check('fireEvent id inconnu → event "rien" sans crash', E.fireEvent(fresh(), T0, 'manifestation').id === 'rien');

console.log('— évolutions —');
{
  const s = fresh();
  check('stade 0 au départ', E.getStage(s, T0) === 0);
  s.born = T0 - 2 * 24 * H;
  check('2 jours mais respect <20 → stade 0', E.getStage(s, T0) === 0);
  s.respect = 20;
  check('2 jours + respect 20 → stade 1', E.getStage(s, T0) === 1);
  s.respect = 19.9;
  check('respect 19.9 → stade 0 (seuil strict)', E.getStage(s, T0) === 0);
  s.respect = 60; s.born = T0 - 5 * 24 * H;
  check('5 jours + respect 60 → stade 2', E.getStage(s, T0) === 2);
  s.respect = 59; s.born = T0 - 5 * 24 * H;
  check('5 jours mais respect 59 → stade 1', E.getStage(s, T0) === 1);
  s.respect = 60; s.born = T0 - 4.9 * 24 * H;
  check('respect 60 mais <5 jours → stade 1', E.getStage(s, T0) === 1);
}
{
  const s = fresh();
  s.born = T0 - 6 * 24 * H;
  s.respect = 80;
  const res = E.tick(s, T0, rngSeq([0.5]));
  check('tick émet l\'event évolution', res.events.some(e => e.id === 'evolution'));
  check('stageSeen mis à jour', s.stageSeen === 2);
  const res2 = E.tick(s, T0 + 1000, rngSeq([0.5]));
  check('pas d\'event évolution en double', !res2.events.some(e => e.id === 'evolution'));
}

console.log('— cosmétiques —');
{
  const s = fresh();
  let cos = E.getCosmetics(s);
  check('rien débloqué à respect 0', !cos.bonnet && !cos.casquette && !cos.chaine);
  s.respect = 10;
  cos = E.getCosmetics(s);
  check('bonnet à respect 10', cos.bonnet === true && !cos.casquette && !cos.chaine);
  s.respect = 30;
  cos = E.getCosmetics(s);
  check('casquette à respect 30', cos.bonnet && cos.casquette && !cos.chaine);
  s.respect = 60;
  cos = E.getCosmetics(s);
  check('chaîne dorée à respect 60', cos.bonnet && cos.casquette && cos.chaine);
  s.respect = 59.5;
  check('chaîne verrouillée à 59.5', E.getCosmetics(s).chaine === false);
}

console.log('— nuit / jour —');
{
  check('6h UTC = nuit', E.isNightTs(Date.UTC(2026, 11, 8, 6)) === true);
  check('22h UTC = nuit', E.isNightTs(Date.UTC(2026, 11, 8, 22)) === true);
  check('23h59 UTC = nuit', E.isNightTs(Date.UTC(2026, 11, 8, 23, 59)) === true);
  check('8h UTC = jour', E.isNightTs(Date.UTC(2026, 11, 8, 8)) === false);
  check('12h UTC = jour', E.isNightTs(Date.UTC(2026, 11, 8, 12)) === false);
  check('21h59 UTC = jour', E.isNightTs(Date.UTC(2026, 11, 8, 21, 59)) === false);
}

console.log('— dialogues —');
{
  const s = fresh();
  const seen = new Set();
  for (let i = 0; i < 200; i++) seen.add(E.getDialogue(s, T0, rngSeq([i / 200])));
  check('dialogues varient (plusieurs lignes tirées)', seen.size > 3);
  const hung = fresh(); hung.stats.faim = 10;
  const d = E.getDialogue(hung, T0, rngSeq([0.1]));
  check('dialogue cohérent avec l\'humeur (crevette → pool faim)', E.DIALOGUES.crevette.includes(d) || E.STAGE_LINES.includes(d));
  const zz = fresh(); zz.sleeping = true;
  const dz = E.getDialogue(zz, T0, rngSeq([0.1]));
  check('endormi → bulle Zzz', E.DIALOGUES.endormi.includes(dz) || E.STAGE_LINES.includes(dz));
  check('chaque humeur a son pool de dialogues', ['content', 'crevette', 'enerve', 'crampte', 'endormi'].every(k => Array.isArray(E.DIALOGUES[k]) && E.DIALOGUES[k].length >= 2));
  check('aucune ligne de dialogue vide', Object.values(E.DIALOGUES).flat().every(l => l.length >= 3));
}
{
  const s = fresh(); s.born = T0 - 6 * 24 * H; s.respect = 80;
  const seen = new Set();
  for (let i = 0; i < 400; i++) seen.add(E.getDialogue(s, T0, rngSeq([i / 400])));
  check('ligne du stade 2 atteignable via rng > 0.875', [...seen].some(l => l === E.STAGE_LINES[2]));
}

console.log('— tick : intégration —');
{
  const s = fresh();
  const res = E.tick(s, T0 + H, rngSeq([0.5]));
  check('tick applique le decay', s.stats.faim === 74);
  check('tick renvoie l\'état', res.state === s);
  check('tick planifie un premier event', s.nextEvent > T0);
}
{
  const s = fresh();
  s.last = T0 - 3 * H; // horsligne : énergie 80-15=65, faim 62, etc.
  const res = E.tick(s, T0, rngSeq([0.5]));
  check('tick gère le retour offline sans crash', typeof s.stats.faim === 'number' && s.stats.faim >= 0);
}
{
  const s = fresh();
  s.stats.faim = 2; s.sleeping = true; s.stats.energie = 50;
  s.last = T0 - 2 * H;
  const res = E.tick(s, T0, rngSeq([0.5]));
  check('réveil faim pendant offline → event déclenché', res.wokeUp === true && res.events.some(e => e.id === 'reveil'));
}

console.log('— saveState round-trip —');
{
  const s = fresh();
  s.respect = 12.5; s.stats.humeur = 33; s.bestFlow = 88; s.stageSeen = 1; s.eatCount = 7;
  const loaded = E.loadSave(E.saveState(s), T0);
  check('respect round-trip', loaded.state.respect === 12.5);
  check('humeur round-trip', loaded.state.stats.humeur === 33);
  check('bestFlow round-trip', loaded.state.bestFlow === 88);
  check('stageSeen round-trip', loaded.state.stageSeen === 1);
  check('compteurs round-trip', loaded.state.eatCount === 7);
}

console.log('— hooks UI (inspection du HTML) —');
{
  for (const id of ['petCanvas', 'bubble', 'btnKebab', 'btnCroque', 'btnPlat', 'btnLaver', 'btnCare', 'btnDodo', 'btnBanc', 'btnFlow', 'log', 'respectVal', 'stageLabel', 'barFaim', 'barProp', 'barEner', 'barHum', 'eventBanner', 'toast', 'cosBonnet', 'cosCasquette', 'cosChaine', 'moodLabel']) {
    check('élément #' + id + ' présent', html.includes('id="' + id + '"'));
  }
  check(' GoatCounter présent (seul externe autorisé)', html.includes('data-goatcounter="https://pepitearcade.goatcounter.com/count"'));
  const externalSrcs = [...html.matchAll(/(?:src|href)="(https?:\/\/[^"]+)"/g)].map(x => x[1]);
  check('zéro ressource externe hors GoatCounter', externalSrcs.every(u => u.includes('goatcounter') || u.includes('gc.zgo.at')));
  const emojiRe = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{2190}-\u{21FF}\u{2B00}-\u{2BFF}]/u;
  check('aucun emoji/caractère décoratif rendu', !emojiRe.test(html));
  check('viewport mobile (9:16 friendly)', html.includes('maximum-scale=1.0'));
  check('pas de font externe (@import/Google Fonts)', !html.includes('@import') && !html.includes('fonts.google'));
  check('canvas pixelated', html.includes('image-rendering:pixelated') || html.includes('image-rendering: pixelated'));
  check('pas de compte/backend (pas de fetch/XHR)', !/fetch\(|XMLHttpRequest/.test(html));
  check('clé de sauvegarde utilisée dans le code UI', html.includes("localStorage.setItem(SAVE_KEY"));
  check('rafraîchissement 1s (setInterval tick)', html.includes('setInterval'));
}

console.log('');
console.log('================================');
console.log(passed + ' tests verts, ' + failed + ' rouges');
console.log('================================');
process.exit(failed > 0 ? 1 : 0);
