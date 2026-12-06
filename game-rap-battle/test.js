// Tests headless de la logique de Rap Battle FR — extrait le bloc LOGIC du index.html livré.
'use strict';
const fs = require('fs');
const vm = require('vm');
const path = require('path');

const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
const m = html.match(/\/\* ===== LOGIC-BEGIN[\s\S]*?LOGIC-END[\s\S]*?\*\//);
if (!m) { console.error('FAIL: bloc LOGIC introuvable'); process.exit(1); }
const sandbox = { module: { exports: {} }, Math, console };
vm.runInNewContext(m[0], sandbox, { filename: 'logic.js' });
const RB = sandbox.module.exports;

let pass = 0, fail = 0;
function eq(actual, expected, label) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a === e) { pass++; console.log('PASS', label); }
  else { fail++; console.error('FAIL', label, '→ attendu', e, 'obtenu', a); }
}
function ok(cond, label) { if (cond) { pass++; console.log('PASS', label); } else { fail++; console.error('FAIL', label); } }

// RNG déterministe (mulberry32)
function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 1. Pool de punchlines
const cats = ['look','flow','argent','origine','technique','vie','foot','classe'];
const lvls = ['n','f','x'];
ok(RB.PUNCHES.length >= 60, `pool ≥ 60 punchlines (${RB.PUNCHES.length})`);
ok(new Set(RB.PUNCHES.map(p => p.t)).size === RB.PUNCHES.length, 'textes de punchlines uniques');
ok(RB.PUNCHES.every(p => lvls.includes(p.lvl) && cats.includes(p.cat)), 'niveaux (n/f/x) et catégories valides');
const cringeCount = RB.PUNCHES.filter(p => p.cringe).length;
ok(cringeCount >= 8, `au moins 8 pièges cringe (${cringeCount})`);
ok(RB.PUNCHES.filter(p => !p.cringe).every(p => p.lvl !== undefined), 'toutes les non-cringe ont un niveau');

// 2. Adversaires
ok(RB.OPPONENTS.length === 3, '3 adversaires');
ok(RB.OPPONENTS[0].force < RB.OPPONENTS[1].force && RB.OPPONENTS[1].force < RB.OPPONENTS[2].force, 'difficulté croissante (force)');
ok(RB.OPPONENTS.every(o => o.rounds.length === 3 && o.rounds.every(r => cats.includes(r.cat))), '3 rounds/catégories valides par adversaire');
ok(new Set(RB.OPPONENTS.map(o => o.id)).size === 3, 'ids adversaires uniques');

// 3. buildRound : garanties structurelles (5 seeds × 3 adversaires × 3 rounds)
let structuralOk = true;
for (let s = 0; s < 5; s++) {
  const rnd = mulberry32(s * 7919 + 3);
  for (const opp of RB.OPPONENTS) {
    for (let r = 0; r < 3; r++) {
      const rd = RB.buildRound(opp, r, rnd);
      if (rd.hand.length !== 4) structuralOk = false;
      if (new Set(rd.hand.map(p => p.t)).size !== 4) structuralOk = false;              // 4 uniques
      if (rd.hand.filter(p => p.t === rd.good).length !== 1) structuralOk = false;      // 1 bonne
      if (rd.hand.filter(p => p.t === rd.trap).length !== 1) structuralOk = false;      // 1 piège
      if (rd.hand.filter(p => p.cringe).length !== 1) structuralOk = false;             // exactement 1 cringe
      if (rd.hand.filter(p => p.cat === rd.ctx && !p.cringe).length !== 1) structuralOk = false; // 1 match contexte
      if (rd.hand.filter(p => p.cat !== rd.ctx && !p.cringe).length !== 2) structuralOk = false; // 2 hors-sujet
      if (!rd.oppLine || !rd.ctx) structuralOk = false;
    }
  }
}
ok(structuralOk, 'buildRound : 4 punchlines uniques, 1 bonne, 1 cringe, 2 hors-sujet (15 builds testés)');

// 4. Score d'une punchline
const punchFeu = { cat: 'flow', lvl: 'f' };
const punchNocif = { cat: 'vie', lvl: 'x' };
const punchNeutre = { cat: 'look', lvl: 'n' };
const punchCringe = { cat: 'vie', lvl: 'n', cringe: true };

eq(RB.scoreChoice(punchFeu, 'flow', 1), { verdict:'match', impact:30, crowd:10, label:'BONNE CIBLE 🎯' }, 'feu + match sans timing = 20×1.5=30');
eq(RB.scoreChoice(punchFeu, 'flow', 1.5), { verdict:'match', impact:45, crowd:10, label:'BONNE CIBLE 🎯' }, 'feu + match + timing parfait = 45');
eq(RB.scoreChoice(punchNocif, 'vie', 1.6), { verdict:'match', impact:72, crowd:12, label:'BONNE CIBLE 🎯' }, 'nocif + oldschool (×1.6) = 72');
eq(RB.scoreChoice(punchNeutre, 'flow', 1), { verdict:'off', impact:3, crowd:-8, label:'HORS SUJET 😐' }, 'neutre hors sujet = 10×0.25=3');
eq(RB.scoreChoice(punchCringe, 'vie', 1.6), { verdict:'cringe', impact:-15, crowd:-20, label:'CRINGE TOTAL 💀' }, 'cringe : -15 même avec timing parfait');

// 5. Timing
eq(RB.timingMult(50, 50, 20, 1.5), 1.5, 'timing : dans la zone → ×1.5');
eq(RB.timingMult(50 + 20 * 1.3, 50, 20, 1.5), 1.2, 'timing : proche zone → ×1.2');
eq(RB.timingMult(95, 50, 20, 1.5), 1, 'timing : hors zone → ×1');
eq(RB.timingMult(50, 50, 20, 1.6), 1.6, 'timing oldschool : ×1.6');

// 6. Jauge de foule
eq(RB.crowdStep(50, 10), 60, 'foule monte');
eq(RB.crowdStep(95, 10), 100, 'foule plafonnée à 100');
eq(RB.crowdStep(5, -20), 0, 'foule plancher à 0');
eq(RB.crowdStep(50, -20), 30, 'cringe fait dégringoler la foule');

// 7. Score adversaire borné
const rndB = mulberry32(42);
let oppOk = true;
for (let i = 0; i < 200; i++) {
  for (const o of RB.OPPONENTS) {
    const s = RB.oppRound(o, rndB);
    if (!Number.isInteger(s) || s < o.force - 4 || s > o.force + 4) oppOk = false;
  }
}
ok(oppOk, 'oppRound : entier, force ±4 (600 tirages)');

// 8. Bilan de battle
let sum = RB.summary([45, 45, 45], [12, 12, 12], 80);
ok(sum.win && sum.pTotal === 135 && sum.oTotal === 36 && sum.roundsWon === 3 && sum.bonus === 24 && sum.finalScore === 159, 'summary : victoire nette calculée');
sum = RB.summary([-15, 5, 10], [12, 12, 12], 10);
ok(!sum.win, 'summary : cringe + hors-sujet = défaite');
sum = RB.summary([10, 10, 10], [10, 10, 10], 0);
ok(!sum.win, 'summary : égalité stricte = défaite (il faut gagner)');

// 9. Rangs
eq(RB.rankFor(0), 'Du quartier', 'rang 0 pt');
eq(RB.rankFor(119), 'Du quartier', 'rang 119 pts');
eq(RB.rankFor(120), 'Battle local', 'rang 120 pts');
eq(RB.rankFor(299), 'Battle local', 'rang 299 pts');
eq(RB.rankFor(300), 'Star montante', 'rang 300 pts');
eq(RB.rankFor(9999), 'Star montante', 'rang max');
eq(RB.rankIndex(60), 0, 'rankIndex 60 → 0');

// 10. Carrière / déblocages
eq(RB.careerGain(100, true), 100, 'careerGain victoire = score complet');
eq(RB.careerGain(100, false), 50, 'careerGain défaite = moitié');
eq(RB.nextUnlock(1, 0), 2, 'battre l’adv 1 débloque le 2e');
eq(RB.nextUnlock(1, 2), 3, 'battre le dernier débloque tout');
eq(RB.nextUnlock(3, 0), 3, 'unlocked ne régresse jamais');

// 11. Sauvegarde (store mémoire en headless)
const save1 = RB.defaultSave();
save1.name = 'MC Test'; save1.blase = 'Le Simu'; save1.career = 175;
RB.saveGame(save1);
eq(RB.loadGame(), save1, 'save/load roundtrip');
RB.store.setItem(RB.KEY, '{corrompu');
eq(RB.loadGame(), null, 'JSON corrompu → null (pas de crash)');
ok(RB.store.getItem('absent') === null, 'clé absente → null');

// 12. Simulation de battles complètes (joueur bonne punchline + timing parfait vs pièges cringe)
function simulate(oppIdx, strategy, seed) {
  const rnd = mulberry32(seed);
  const opp = RB.OPPONENTS[oppIdx];
  const pI = [], oI = [];
  let crowd = 50;
  for (let r = 0; r < 3; r++) {
    const rd = RB.buildRound(opp, r, rnd);
    let choice;
    if (strategy === 'good') choice = rd.hand.find(p => p.t === rd.good);
    else if (strategy === 'cringe') choice = rd.hand.find(p => p.t === rd.trap);
    else choice = rd.hand.find(p => p.cat !== rd.ctx && !p.cringe); // « au hasard hors-sujet »
    const sc = RB.scoreChoice(choice, rd.ctx, strategy === 'good' ? 1.5 : 1);
    pI.push(sc.impact);
    oI.push(RB.oppRound(opp, rnd));
    crowd = RB.crowdStep(crowd, sc.crowd);
  }
  return RB.summary(pI, oI, crowd);
}
const simGood = [0, 1, 2].map(i => simulate(i, 'good', 1000 + i));
ok(simGood.every(s => s.win), 'simu : joueur qui vise le contexte + timing parfait gagne les 3 adversaires (' + simGood.map(s => s.finalScore + ' vs ' + s.oTotal).join(' ; ') + ')');
const simCringe = [0, 1, 2].map(i => simulate(i, 'cringe', 2000 + i));
ok(simCringe.every(s => !s.win), 'simu : joueur qui tombe dans les pièges cringe perd les 3 battles');
let offWinsWifi = 0, offBeatsHard = false;
for (let s = 0; s < 50; s++) {
  if (simulate(0, 'off', 7000 + s).win) offWinsWifi++;
  if (simulate(1, 'off', 7000 + s).win) offBeatsHard = true;
  if (simulate(2, 'off', 7000 + s).win) offBeatsHard = true;
}
ok(offWinsWifi < 25, `simu : hors-sujet gagne rarement contre MC Wifi (${offWinsWifi}/50)`);
ok(!offBeatsHard, 'simu : hors-sujet systématique ne bat jamais La Fée ni Vieux Cobol (100 seeds)');

// 13. Stabilité multi-seeds : bonne stratégie gagne sur 30 seeds vs chacun
let stable = true;
for (let s = 0; s < 30; s++) {
  for (let i = 0; i < 3; i++) if (!simulate(i, 'good', 5000 + s * 10 + i).win) stable = false;
}
ok(stable, 'robustesse : stratégie « bonne + timing » gagne sur 90 seeds');

// 14. Marqueurs LOGIC présents dans le fichier livré (le test teste bien le vrai code)
ok(html.includes('LOGIC-BEGIN') && html.includes('LOGIC-END'), 'bloc LOGIC balisé dans index.html');

console.log(`\n=== ${pass} PASS / ${fail} FAIL ===`);
process.exit(fail ? 1 : 0);
