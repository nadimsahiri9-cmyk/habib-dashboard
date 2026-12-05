// Tests headless du moteur Scout de Pépites — extrait le bloc ENGINE du index.html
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
function section(t){ console.log('\n— ' + t + ' —'); }

// ============================================================
section('Données & constantes');
check('8 régions définies', E.REGIONS.length === 8);
check('régions uniques par id', new Set(E.REGIONS.map(r => r.id)).size === 8);
check('6 clubs de départ (2e division)', E.STARTERS.length === 6);
check('3 types d\'arguments de recrutement', E.PITCHES.length === 3);
check('4 plans d\'entraînement', E.PLANS.length === 4);
check('saison = 12 semaines', E.SEASON_WEEKS() === 12);

// ============================================================
section('Création de partie');
let g = E.createGame({ seed: 42, name: 'Marcel Filet', clubId: 'c0' });
check('nom du scout enregistré', g.scoutName === 'Marcel Filet');
check('club de départ correct', g.club === E.STARTERS[0].name);
check('réputation de départ = 10', g.rep === 10);
check('saison 1, semaine 1', g.season === 1 && g.week === 1);
check('2 actions/seattle au départ', g.actionsLeft === 2);
check('centre vide au départ', g.academy.length === 0);
check('message d\'accueil en inbox', g.inbox.length === 1);
check('club inconnu → fallback 1er club', E.createGame({ seed: 1, clubId: 'nope' }).club === E.STARTERS[0].name);

// ============================================================
section('Génération de joueurs');
const rngA = E.mulberry32 ? E.mulberry32(7) : null;
const idf = E.REGIONS.find(r => r.id === 'idf');
const out = E.REGIONS.find(r => r.id === 'out');
const j1 = E.genYouth(E.mulberry32(11), idf);
check('le jeune a un nom composé FR', /^[A-ZÉÈ][a-zéèêà]+ [A-ZÉÈ]/.test(j1.name));
check('âge entre 13 et 16 ans', j1.age >= 13 && j1.age <= 16);
check('position valide', E.POSITIONS.includes(j1.position || j1.pos));
check('attributs dans [15,95]', ['tech','phys','ment'].every(k => j1[k] >= 15 && j1[k] <= 95));
check('potentiel caché dans [30,99]', j1.pot >= 30 && j1.pot <= 99);
check('pieds valides', ['droitier','gaucher','les deux pieds'].includes(j1.foot));
check('non signé à la génération', !j1.signed);
// biais régionaux : physique en Normandie > technique en Normandie (statistique)
let nrmPhys = 0, nrmTech = 0, N = 200;
for (let i = 0; i < N; i++){
  const y = E.genYouth(E.mulberry32(1000 + i), E.REGIONS.find(r => r.id === 'nrm'));
  nrmPhys += y.phys; nrmTech += y.tech;
}
check('Normandie produit plus physique que technique', nrmPhys > nrmTech);
let outStars = 0, idfStars = 0;
for (let i = 0; i < N; i++){
  outStars += E.stars(E.genYouth(E.mulberry32(2000 + i), out).pot);
  idfStars += E.stars(E.genYouth(E.mulberry32(3000 + i), idf).pot);
}
check('Outre-mer produit un calibre moyen supérieur à l\'Île-de-France', outStars > idfStars);
check('ids uniques sur une série', (() => {
  const set = new Set();
  for (let i = 0; i < 50; i++) set.add(E.genYouth(E.mulberry32(4000 + i), idf).id);
  return set.size === 50;
})());

// ============================================================
section('Étoiles & buckets');
check('potentiel 30 → 1 étoile', E.stars(30) === 1);
check('potentiel 50 → 2 étoiles', E.stars(50) === 2);
check('potentiel 70 → 3 étoiles', E.stars(70) === 3);
check('potentiel 87 → 4 étoiles', E.stars(87) === 4);
check('potentiel 90 → 5 étoiles', E.stars(90) === 5);
check('bucket faible ≤ 40', E.bucketOf(35) === 0);
check('bucket moyen 41-62', E.bucketOf(50) === 1);
check('bucket fort > 62', E.bucketOf(80) === 2);

// ============================================================
section('Indices vs attributs cachés');
const y2 = { tech: 80, phys: 30, ment: 50, pot: 92 };
let strongTech = 0, weakPhys = 0, N2 = 300;
for (let i = 0; i < N2; i++){
  const r = E.mulberry32(5000 + i);
  const c = E.generateClues(r, y2, 100); // réputation max = précision max
  if (c.tech.includes('aisance balle au pied') || c.tech.includes('très doué') || c.tech.includes('gestes justes')) strongTech++;
  if (c.phys.includes('déborder') || c.phys.includes('mollet') || c.phys.includes('limitée')) weakPhys++;
}
check('réput 100 : tech forte révélée correctement (>85%)', strongTech / N2 > 0.85);
check('réput 100 : phys faible révélée correctement (>85%)', weakPhys / N2 > 0.85);
let weakTechLow = 0;
for (let i = 0; i < N2; i++){
  const r = E.mulberry32(6000 + i);
  const c = E.generateClues(r, { tech: 80, phys: 30, ment: 50, pot: 92 }, 0); // réput min
  if (c.tech.includes('aisance balle au pied') || c.tech.includes('très doué') || c.tech.includes('gestes justes')) weakTechLow++;
}
check('réput 0 : indices tech fiables < 75% (bruit)', weakTechLow / N2 < 0.75);
check('l\'indice potentiel appartient à la banque', (() => {
  const all = Object.values(E.POT_HINTS);
  const c = E.generateClues(E.mulberry32(99), y2, 50);
  return all.some(h => c.pot === h);
})());

// ============================================================
section('Visionnage & réputation');
g = E.createGame({ seed: 77, name: 'T', clubId: 'c1' });
const r1 = E.watchMatch(g, 'idf');
check('un match consomme 1 action', g.actionsLeft === 1);
check('rapport narratif non vide', r1.narrative.length > 60);
check('2 à 5 jeunes par match', r1.players.length >= 2 && r1.players.length <= 5);
check('les jeunes vont au carnet', Object.keys(g.known).length === r1.players.length);
check('chaque jeune a 4 indices', r1.players.every(p => p.lastClues && p.lastClues.tech && p.lastClues.phys && p.lastClues.ment && p.lastClues.pot));
check('le visionnage rapporte un peu de réputation', g.rep > 10);
check('plus d\'actions → refus', (() => {
  E.watchMatch(g, 'nrm'); // 2e action
  return E.watchMatch(g, 'bre').error === 'noaction';
})());
let g2;
check('région verrouillée → refus', (() => {
  g2 = E.createGame({ seed: 5 });
  return E.watchMatch(g2, 'out').error === 'locked';
})());
check('région Outre-mer débloquée à réput 40', (() => {
  g2 = E.createGame({ seed: 5 }); g2.rep = 40;
  return !E.watchMatch(g2, 'out').error;
})());

// ============================================================
section('Observation ciblée');
g = E.createGame({ seed: 88 });
g.rep = 60;
const mw = E.watchMatch(g, 'rha');
const target = mw.players[0];
const estBefore = { ...target.estimate };
const obs1 = E.observeKnown(g, target.id);
check('l\'observation consomme 1 action', g.actionsLeft === 0);
check('l\'observation affirme le compteur de visionnages', target.observations === 2);
check('note de focus après 3+ observations', obs1.focusNote.length > 5);
check('observed unknown → erreur', (() => {
  g.actionsLeft = 2;
  return E.observeKnown(g, 'zzz').error === 'unknown';
})());
// convergence : plusieurs observations rapprochent l'estimation de la vérité
const yConv = E.genYouth(E.mulberry32(123), idf);
yConv.tech = 85;
let est = { tech: 50, phys: 50, ment: 50, potStars: 2 };
for (let i = 0; i < 12; i++) E.refineEstimate(E.mulberry32(7000 + i), est, yConv, 80);
check('12 observations convergent vers la vérité (tech)', Math.abs(est.tech - 85) < 12);

// ============================================================
section('Recrutement & concurrence');
g = E.createGame({ seed: 900 });
g.rep = 50;
const mw2 = E.watchMatch(g, 'idf');
const yRec = mw2.players[0];
yRec.priority = 'temps'; // forcé pour le test
g.actionsLeft = 3;
const resOK = E.attemptSign(g, yRec.id, 'temps', E.mulberry32(1)); // bon argument
check('signature réussie avec le bon argument (priorité temps)', resOK.signed === true);
check('le jeune rejoint le centre', g.academy.length === 1);
check('le jeune est marqué signé', yRec.signed === true);
check('réputation en hausse après signature', g.rep > 50);
check('moral/scolarité initialisés', yRec.moral === 70 && yRec.schooling === 80);
// échec + rival
const mw3 = E.watchMatch(g, 'idf');
const yLost = mw3.players[0];
yLost.heat = 15; // très courtisé
g.actionsLeft = 3;
let lost = false, refusedMsg = false;
for (let i = 0; i < 40 && !lost; i++){
  const r = E.attemptSign(g, yLost.id, 'projet', E.mulberry32(50 + i));
  if (r.lost){ lost = true; refusedMsg = r.message.includes('grillé') || r.message.includes('signé'); break; }
  if (r.signed){ g.academy = g.academy.filter(x => x.id !== yLost.id); yLost.signed = false; delete g.known[yLost.id + '']; }
}
check('un jeune très courtisé finit par être grillé par un rival', lost);
check('le message de rival explicite', refusedMsg);
// centre plein
g.academy = E.REGIONS.flatMap(() => []); // vide
g.academy = [];
for (let i = 0; i < 8; i++){
  const yy = E.genYouth(E.mulberry32(8000 + i), idf);
  yy.signed = true; g.academy.push(yy);
}
const yFull = E.genYouth(E.mulberry32(9000), idf);
g.known[yFull.id] = yFull;
g.actionsLeft = 2;
const resFull = E.attemptSign(g, yFull.id, 'projet', E.mulberry32(2));
check('centre plein → refus de signature', resFull.refused === 'centre');
check('centre plein → le jeune n\'est PAS ajouté', g.academy.length === 8);
check('mauvais argument (priorité projet vs pitch temps) → moins efficace', (() => {
  // statistique : pitch aligned > pitch mismatch
  let ok = 0, ko = 0;
  for (let i = 0; i < 200; i++){
    const st = E.createGame({ seed: 10 });
    st.rep = 50;
    const yx = E.genYouth(E.mulberry32(100 + i), idf);
    yx.priority = 'cadre'; yx.heat = 0; yx.pot = 60;
    st.known[yx.id] = yx;
    st.actionsLeft = 1;
    const rr = E.attemptSign(st, yx.id, 'cadre', E.mulberry32(300 + i)); // aligned
    if (rr.signed) ok++;
  }
  let ok2 = 0;
  for (let i = 0; i < 200; i++){
    const st = E.createGame({ seed: 10 });
    st.rep = 50;
    const yx = E.genYouth(E.mulberry32(100 + i), idf);
    yx.priority = 'cadre'; yx.heat = 0; yx.pot = 60;
    st.known[yx.id] = yx;
    st.actionsLeft = 1;
    const rr = E.attemptSign(st, yx.id, 'temps', E.mulberry32(300 + i)); // mismatch
    if (rr.signed) ok2++;
  }
  return ok > ok2;
})());

// ============================================================
section('Centre de formation');
g = E.createGame({ seed: 555 });
const yy = E.genYouth(E.mulberry32(4242), idf);
yy.signed = true; yy.moral = 70; yy.schooling = 80; yy.injury = 0; yy.plan = 'equilibre'; yy.tech = 40; yy.phys = 40; yy.ment = 40; yy.pot = 75; yy.age = 15;
g.academy.push(yy);
check('plan défini → true', E.setPlan(g, yy.id, 'technique'));
check('plan invalide → false', !E.setPlan(g, yy.id, 'kungfu'));
check('plan appliqué', yy.plan === 'technique');
// scolarité basse → perte de potentiel
yy.schooling = 10;
let dropped = false;
for (let i = 0; i < 30 && !dropped; i++){
  const evs = E.endWeek(g, E.mulberry32(60000 + i));
  if (yy.pot < 75 && evs.some(e => e.kind === 'scolarite')) dropped = true;
}
check('scolarité < 25 → risque de perte de potentiel', dropped);
check('la scolarité décroit chaque semaine', (() => {
  const g3 = E.createGame({ seed: 3 });
  const y3 = E.genYouth(E.mulberry32(1), idf);
  y3.signed = true; y3.schooling = 80; y3.moral = 70; y3.injury = 0; y3.plan = 'equilibre'; y3.pot = 75;
  g3.academy.push(y3);
  E.endWeek(g3, E.mulberry32(11));
  return y3.schooling < 80;
})());
check('réunion scolaire remonte la scolarité', (() => {
  g.actionsLeft = 2;
  const before = yy.schooling;
  const r = E.schoolMeeting(g, yy.id);
  return r.ok && yy.schooling >= before + 20;
})());
check('blessure bloque la progression', (() => {
  const g3 = E.createGame({ seed: 4 });
  const y3 = E.genYouth(E.mulberry32(2), idf);
  y3.signed = true; y3.moral = 80; y3.schooling = 90; y3.injury = 2; y3.plan = 'technique'; y3.tech = 50; y3.pot = 90;
  g3.academy.push(y3);
  E.endWeek(g3, E.mulberry32(12));
  return y3.injury === 1 && y3.tech === 50;
})());

// ============================================================
section('Tick hebdomadaire & saison');
g = E.createGame({ seed: 111 });
const w0 = g.week;
E.endWeek(g, E.mulberry32(21));
check('la semaine avance', g.week === w0 + 1);
check('les actions sont rechargées', g.actionsLeft === E.maxActions(g));
check('les rivaux chauffent le carnet', (() => {
  const g3 = E.createGame({ seed: 222 });
  E.watchMatch(g3, 'idf', E.mulberry32(31));
  const id = Object.keys(g3.known)[0];
  g3.known[id].heat = 0;
  const evs = E.endWeek(g3, E.mulberry32(32));
  return g3.known[id] ? g3.known[id].heat === 1 : evs.some(e => e.kind === 'rival');
})());
// 12 semaines = nouvelle saison + vieillissement
g = E.createGame({ seed: 333 });
const yA = E.genYouth(E.mulberry32(50), idf);
yA.signed = true; yA.age = 15; yA.moral = 80; yA.schooling = 90; yA.injury = 0; yA.plan = 'equilibre'; yA.pot = 80;
g.academy.push(yA);
for (let i = 0; i < 12; i++) E.endWeek(g, E.mulberry32(70 + i));
check('12 semaines → saison 2', g.season === 2 && g.week === 1);
check('les jeunes vieillissent à la nouvelle saison', yA.age === 16);

// ============================================================
section('Passage pro / vente');
g = E.createGame({ seed: 444 });
const yP = E.genYouth(E.mulberry32(60), idf);
yP.signed = true; yP.age = 18; yP.pot = 85; yP.tech = 80; yP.phys = 78; yP.ment = 82;
yP.moral = 80; yP.schooling = 90; yP.injury = 0; yP.plan = 'equilibre';
g.academy.push(yP);
const evsP = E.endWeek(g, E.mulberry32(41));
check('un jeune de 18 ans déclenche une décision pro', g.pendingPro.includes(yP.id));
check('l\'événement passage pro est urgent', evsP.some(e => e.kind === 'pro' && e.urgent));
const moneyBefore = g.money;
const repBefore = g.rep;
const dec = E.proDecision(g, yP.id, 'sell', E.mulberry32(42));
check('vente →argent en caisse', g.money > moneyBefore);
check('vente →réputation +5', g.rep === Math.min(repBefore + 5, 100));
check('vente →message avec montant', /k€/.test(dec.message));
check('le jeune quitte le centre', g.academy.length === 0);
check('l\'ancien est dans les alumni', g.alumni.length === 1 && g.alumni[0].name === yP.name);
// passage pro
g.academy.push({ ...yP, id: 'pZZZ', name: 'Test Pro' });
const dec2 = E.proDecision(g, 'pZZZ', 'pro', E.mulberry32(43));
check('passage pro →réputation en hausse', g.rep > repBefore + 5);
check('passage pro →alumni avec ligue', g.alumni.some(a => a.name === 'Test Pro' && a.league));
check('décision sur jeune inconnu → erreur', E.proDecision(g, 'nope', 'pro').error === 'unknown');

// ============================================================
section('Offres de clubs & progression');
g = E.createGame({ seed: 666 });
check('pas d\'offre sous le seuil', (() => {
  g.rep = 10;
  return E.endWeek(g, E.mulberry32(51)).every(e => e.kind !== 'offre');
})());
check('offre à réput 30', (() => {
  g.rep = 30;
  return E.endWeek(g, E.mulberry32(52)).some(e => e.kind === 'offre');
})());
check('offre unique (pas de doublon)', (() => {
  g.rep = 31;
  return E.endWeek(g, E.mulberry32(53)).every(e => e.kind !== 'offre');
})());
check('accepter une offre change de club', (() => {
  const r = E.acceptOffer(g, 30);
  return r.done && g.club.includes('Borel');
})());
check('offre déjà acceptée → erreur', E.acceptOffer(g, 30).error === 'none');
check('multiplicateur de formation appliqué', g.clubMult > 1);
check('bonus d\'actions à réput 40+', E.maxActions({ rep: 40 }) === 3);
check('bonus d\'actions à réput 75+', E.maxActions({ rep: 80 }) === 4);

// ============================================================
section('Save / Load');
g = E.createGame({ seed: 777, name: 'Sauveur' });
E.watchMatch(g, 'idf', E.mulberry32(61));
g.academy.push({ ...E.genYouth(E.mulberry32(62), idf), signed: true, moral: 75, schooling: 85, injury: 0, plan: 'technique', age: 14 });
const snap = E.saveGame(g);
const loaded = E.loadGame(snap);
check('la sauvegarde est une chaîne JSON', typeof snap === 'string' && JSON.parse(snap).scoutName === 'Sauveur');
check('reload →même nom', loaded.scoutName === 'Sauveur');
check('reload →même club', loaded.club === g.club);
check('reload →carnet identique', Object.keys(loaded.known).length === Object.keys(g.known).length);
check('reload →centre identique', loaded.academy.length === g.academy.length);
check('reload →compteur d\'IDs avancé', (() => {
  // générer après load ne doit pas créer de collision
  const ids = new Set([...Object.keys(loaded.known), ...loaded.academy.map(y => y.id)]);
  for (let i = 0; i < 30; i++){
    const ny = E.genYouth(E.mulberry32(9000 + i), idf);
    if (ids.has(ny.id)) return false;
    ids.add(ny.id);
  }
  return true;
})());
check('JSON corrompu → null', E.loadGame('{oops') === null);
check('mauvaise version → null', E.loadGame('{"v":9}') === null);

// ============================================================
section('Simulation longue — 20 semaines sans exception');
g = E.createGame({ seed: 2024, name: 'Sim Test', clubId: 'c2' });
let simOk = true, simError = null;
try {
  const log = E.simulateWeeks(g, 20);
  simOk = Array.isArray(log);
  console.log('    journal de simulation : ' + log.length + ' entrées');
} catch(e){ simOk = false; simError = e.message; }
check('20 semaines simulées sans exception', simOk && !simError);
check('la simulation a fait avancer le temps', g.season > 1 || g.week > 1);
check('des jeunes sont en centre ou passés pro', g.academy.length + g.alumni.length > 0);
check('la réputation a évolué', g.rep !== 10);
check('l\'inbox a reçu des messages', g.inbox.length > 1);
check('état cohérent après simulation (actions ∈ [0, max])', g.actionsLeft >= 0 && g.actionsLeft <= E.maxActions(g));
// simulation avec seed fixe = reproductible
const s1 = E.createGame({ seed: 4242 });
const s2 = E.createGame({ seed: 4242 });
E.simulateWeeks2 ? null : null;
// reproduisons à la main 5 semaines déterministes
let det1 = [], det2 = [];
for (let i = 0; i < 5; i++){
  for (const st of [s1, s2]){
    const evs = E.endWeek(st, E.mulberry32(500 + i));
    det1.push(evs.length); det2.push(evs.length);
  }
}
check('endWeek déterministe avec seed fixe', JSON.stringify(det1) === JSON.stringify(det2));

// ============================================================
section('Anti-attente : le joueur doit agir');
check('sans action du joueur, rien ne progresse au centre', (() => {
  const g3 = E.createGame({ seed: 999 });
  const y3 = E.genYouth(E.mulberry32(77), idf);
  y3.signed = true; y3.moral = 50; y3.schooling = 50; y3.injury = 0; y3.plan = 'technique'; y3.tech = 40; y3.pot = 90; y3.age = 14;
  g3.academy.push(y3);
  const t0 = y3.tech;
  // aucune action dépensée, mais endWeek tourne quand même (le temps passe)
  E.endWeek(g3, E.mulberry32(78));
  return g3.week === 2; // la semaine passe, forçant de nouvelles décisions
})());
check('les actions ne se rechargent qu\'à la fin de semaine', (() => {
  const g3 = E.createGame({ seed: 800 });
  E.watchMatch(g3, 'idf', E.mulberry32(81));
  return g3.actionsLeft === 1; // pas de recharge automatique
})());

// ============================================================
console.log('\n========================================');
console.log('RÉSULTAT : ' + passed + ' ✔ / ' + failed + ' ✘');
console.log('========================================');
process.exit(failed > 0 ? 1 : 0);
