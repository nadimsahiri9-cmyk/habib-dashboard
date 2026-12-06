// Tests headless P2 « La Coupe » — extrait le même bloc LOGIC du index.html livré.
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
function ok(cond, label) { if (cond) { pass++; console.log('PASS', label); } else { fail++; console.error('FAIL', label); } }
function eq(actual, expected, label) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a === e) { pass++; console.log('PASS', label); }
  else { fail++; console.error('FAIL', label, '→ attendu', e, 'obtenu', a); }
}
function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ===== 1. Banque élargie : 120 punchlines, 24 pièges, anciennes conservées =====
ok(RB.PUNCHES.length === 120, `banque : 120 punchlines exactement (${RB.PUNCHES.length})`);
ok(new Set(RB.PUNCHES.map(p => p.t)).size === RB.PUNCHES.length, 'banque : textes uniques');
const cringe = RB.PUNCHES.filter(p => p.cringe);
ok(cringe.length === 24, `pièges cringe : 24 (${cringe.length})`);
// Anciennes punchlines P1 toujours présentes
const anciennes = [
  'Ton bob te va bien… à quelqu’un d’autre.',
  'T’es si fauché que les blattes se prêtent de l’argent entre elles.',
  'Quand tu freestyles, même le silence demande la parole.',
  'Bravo à tous ! L’important, c’est de participer.'
];
ok(anciennes.every(t => RB.PUNCHES.some(p => p.t === t)), 'anciennes punchlines P1 conservées');
// Nouveaux thèmes
ok(RB.PUNCHES.filter(p => p.cat === 'foot' && !p.cringe).length >= 8, 'nouvelle catégorie foot (≥ 8)');
ok(RB.PUNCHES.filter(p => p.cat === 'classe' && !p.cringe).length >= 8, 'nouvelle catégorie classe/collège (≥ 8)');
ok(RB.PUNCHES.filter(p => p.cringe && (p.cat === 'foot' || p.cat === 'classe')).length >= 4, 'nouveaux pièges cringe thématiques');
const allCats = ['look','flow','argent','origine','technique','vie','foot','classe'];
ok(RB.PUNCHES.every(p => allCats.includes(p.cat) && ['n','f','x'].includes(p.lvl)), 'toutes les punchlines ont cat/lvl valides');

// ===== 2. Boss MC Légende + P1 intact =====
ok(RB.OPPONENTS.length === 3, 'P1 intact : toujours 3 adversaires simples');
ok(RB.BOSS.id === 'legende' && RB.BOSS.name === 'MC Légende', 'boss final MC Légende défini');
ok(RB.BOSS.force > RB.OPPONENTS[2].force, 'boss plus dur que Vieux Cobol');
ok(RB.BOSS.zone < RB.OPPONENTS[2].zone && RB.BOSS.speed > RB.OPPONENTS[2].speed, 'boss : zone plus petite, timing plus rapide');
ok(RB.BOSS.rounds.length === 3 && RB.BOSS.rounds.every(r => allCats.includes(r.cat)), 'boss : 3 rounds en catégories valides');

// ===== 3. Combo =====
eq(RB.comboStep(0, 'match'), 1, 'combo : match démarre la série');
eq(RB.comboStep(1, 'match'), 2, 'combo : 2e match → série 2');
eq(RB.comboStep(2, 'match'), 3, 'combo : 3e match → série 3');
eq(RB.comboStep(3, 'cringe'), 0, 'combo : piège cringe raté → reset');
eq(RB.comboStep(3, 'off'), 0, 'combo : hors-sujet → reset');
eq(RB.comboMult(0), 1, 'combo ×0 : multiplicateur 1');
eq(RB.comboMult(1), 1, 'combo ×1 : multiplicateur 1');
eq(RB.comboMult(2), 1.2, 'combo ×2 : multiplicateur 1.2');
eq(RB.comboMult(3), 1.5, 'combo ×3 : multiplicateur 1.5');
eq(RB.comboMult(5), 1.5, 'combo ×5 : plafonné à 1.5');
// Intégration foule : 3 bonnes avec combo > 3 bonnes sans combo
let withCombo = 50, noCombo = 50;
for (let i = 0; i < 3; i++) {
  const st = RB.comboStep(i, 'match');
  withCombo = RB.crowdStep(withCombo, Math.round(10 * RB.comboMult(st)));
  noCombo = RB.crowdStep(noCombo, 10);
}
ok(withCombo > noCombo, `combo augmente la foule (${withCombo}% vs ${noCombo}%)`);

// ===== 4. Tournoi : quart → demi → finale + trophée =====
eq(RB.TOURNEY.length, 3, 'tournoi : 3 battles');
eq(RB.TOURNEY.map(s => s.label), ['Quart de finale','Demi-finale','Finale'], 'tournoi : libellés des tours');
eq(RB.tourOpp(0).id, 'wifi', 'tournoi : quart = MC Wifi');
eq(RB.tourOpp(1).id, 'fee', 'tournoi : demi = La Fée Rap');
eq(RB.tourOpp(2).id, 'legende', 'tournoi : finale = MC Légende (boss)');
let nx = RB.tourNext(0, true);
ok(!nx.done && nx.stage === 1, 'victoire en quart → demi');
nx = RB.tourNext(nx.stage, true);
ok(!nx.done && nx.stage === 2, 'victoire en demi → finale');
nx = RB.tourNext(nx.stage, true);
ok(nx.done && nx.trophy === true, 'victoire en finale → TROPHÉE');
ok(RB.tourNext(0, false).done && !RB.tourNext(0, false).trophy, 'défaite en quart : éliminé, pas de trophée');
ok(RB.tourNext(2, false).done && !RB.tourNext(2, false).trophy, 'défaite en finale : éliminé, pas de trophée');
// Difficulté croissante du tirage
ok(RB.tourOpp(0).force < RB.tourOpp(1).force && RB.tourOpp(1).force < RB.tourOpp(2).force, 'tournoi : difficulté croissante');

// ===== 5. Stats carrière + sauvegarde v2 / migration P1 =====
const d = RB.defaultSave();
ok(d.battlesWon === 0 && d.battlesLost === 0 && d.bestCombo === 0 && d.trophies === 0, 'save v2 : champs carrière initialisés à 0');
ok(RB.KEY !== RB.KEY_V1, 'clé de sauvegarde P2 séparée de la P1');
const s1 = RB.defaultSave();
RB.recordBattle(s1, true); RB.recordBattle(s1, true); RB.recordBattle(s1, false);
eq([s1.battlesWon, s1.battlesLost], [2, 1], 'recordBattle : gagnées/perdues comptées');
RB.recordCombo(s1, 2); RB.recordCombo(s1, 5); RB.recordCombo(s1, 3);
eq(s1.bestCombo, 5, 'recordCombo : meilleure série conservée (max)');
RB.recordTrophy(s1); RB.recordTrophy(s1);
eq(s1.trophies, 2, 'recordTrophy : trophées cumulés');
RB.store.removeItem(RB.KEY);
RB.saveGame(s1);
eq(RB.loadGame(), s1, 'save/load v2 roundtrip (battles, combo, trophées)');
// Migration propre P1 → P2
RB.store.removeItem(RB.KEY);
RB.store.setItem(RB.KEY_V1, JSON.stringify({
  name:'MC Ancien', blase:'Vieux', style:'trappeur', career:250, best:180, battles:7,
  unlocked:3, wins:{wifi:3, fee:2, cobol:1}
}));
const mig = RB.migrateSave();
ok(mig.career === 250 && mig.battles === 7 && mig.wins.cobol === 1, 'migration : progression P1 conservée');
ok(mig.battlesWon === 0 && mig.battlesLost === 0 && mig.bestCombo === 0 && mig.trophies === 0, 'migration : nouveaux champs initialisés');
ok(mig.name === 'MC Ancien' && mig.style === 'trappeur', 'migration : identité du rappeur conservée');
RB.store.removeItem(RB.KEY_V1);
eq(RB.migrateSave(), RB.defaultSave(), 'migration sans save P1 → save neuve');

// ===== 6. Simulations : tournoi complet gagnable, combos actifs =====
function playBattle(opp, strategy, seed) {
  const rnd = mulberry32(seed);
  const pI = [], oI = [];
  let crowd = 50, streak = 0, maxStreak = 0;
  for (let r = 0; r < 3; r++) {
    const rd = RB.buildRound(opp, r, rnd);
    let choice, verdict;
    if (strategy === 'good') { choice = rd.hand.find(p => p.t === rd.good); verdict = 'match'; }
    else if (strategy === 'cringe') { choice = rd.hand.find(p => p.t === rd.trap); verdict = 'cringe'; }
    else { choice = rd.hand.find(p => p.cat !== rd.ctx && !p.cringe); verdict = 'off'; }
    streak = RB.comboStep(streak, verdict);
    maxStreak = Math.max(maxStreak, streak);
    const sc = RB.scoreChoice(choice, rd.ctx, strategy === 'good' ? 1.5 : 1);
    pI.push(sc.impact);
    oI.push(RB.oppRound(opp, rnd));
    const delta = sc.crowd > 0 ? Math.round(sc.crowd * RB.comboMult(streak)) : sc.crowd;
    crowd = RB.crowdStep(crowd, delta);
  }
  return { sum: RB.summary(pI, oI, crowd), maxStreak };
}
// Le bon joueur remporte la Coupe entière sur 20 seeds
let coupeGagnees = 0;
for (let s = 0; s < 20; s++) {
  let stage = 0, win = true;
  while (win && !RB.tourNext(stage, true).done) {
    const r = playBattle(RB.tourOpp(stage), 'good', 31000 + s * 10 + stage);
    stage = RB.tourNext(stage, r.sum.win).stage;
    if (!r.sum.win) win = false;
  }
  if (win && RB.tourNext(stage, true).trophy) coupeGagnees++;
}
ok(coupeGagnees === 20, `simu : le bon joueur gagne la Coupe sur 20 seeds (${coupeGagnees}/20)`);
// Le joueur qui tombe dans les pièges cringe est éliminé avant le trophée
let cringeTrophee = 0;
for (let s = 0; s < 20; s++) {
  const r = playBattle(RB.tourOpp(0), 'cringe', 41000 + s);
  if (r.sum.win) cringeTrophee++;
}
ok(cringeTrophee === 0, 'simu : tout miser sur les pièges cringe = élimination en quarts (20/20 seeds)');
// Combos actifs en conditions réelles
const cb = playBattle(RB.OPPONENTS[0], 'good', 42000);
ok(cb.maxStreak === 3, 'simu : bonne stratégie = série de combo ×3 atteinte');
ok(cb.sum.crowdEnd > 70, `simu : combo fait monter la Hype (${Math.round(cb.sum.crowdEnd)}%)`);
// Le boss est battable mais exigeant
let bossWins = 0;
for (let s = 0; s < 20; s++) if (playBattle(RB.BOSS, 'good', 51000 + s).sum.win) bossWins++;
ok(bossWins >= 18, `simu : finale gagnable mais serrée contre MC Légende (${bossWins}/20)`);

// ===== 7. Marqueurs P2 dans le fichier livré =====
ok(html.includes('scr-trophee') && html.includes('scr-carriere') && html.includes('tour-band') && html.includes('combo-badge'), 'UI P2 : écrans trophée/carrière + bandeaux présents dans index.html');
ok(html.includes('LOGIC-BEGIN') && html.includes('LOGIC-END'), 'bloc LOGIC balisé dans index.html');

console.log(`\n=== P2 : ${pass} PASS / ${fail} FAIL ===`);
process.exit(fail ? 1 : 0);
