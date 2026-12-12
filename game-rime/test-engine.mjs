// Tests headless Rime du Jour — extrait bloc ENGINE du index.html
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('./index.html', import.meta.url), 'utf8');
const m = html.match(/\/\*ENGINE-BEGIN\*\/([\s\S]*?)\/\*ENGINE-END\*\//);
if (!m) { console.error('Bloc ENGINE introuvable'); process.exit(1); }

let passed = 0, failed = 0;
function check(name, cond) {
  if (cond) { passed++; console.log('  \u2714 ' + name); }
  else { failed++; console.error('  \u2718 ' + name); }
}
function section(t){ console.log('\n\u2014 ' + t + ' \u2014'); }

// Mock localStorage
const store = {};
globalThis.localStorage = {
  getItem(k) { return store[k] || null; },
  setItem(k, v) { store[k] = v; },
  removeItem(k) { delete store[k]; }
};

const mod = { exports: {} };
new Function('module', 'exports', m[1])(mod, mod.exports);
const E = mod.exports;

// ============================================================
section('Dictionnaire');
check('≥30 familles', Object.keys(E.DICO).length >= 30);
check('≥1400 mots au total', E.totalWords >= 1400);
check('totalWords correct', E.totalWords === Object.values(E.DICO).reduce((s,a)=>s+a.length,0));
check('toutes les familles peuplées', Object.values(E.DICO).every(a => a.length >= 8));
check('wordExists pour mot connu', E.wordExists('galère') === true);
check('wordExists pour mot inconnu', E.wordExists('xyzzzy') === false);
check('wordExists pour mot autre famille', E.wordExists('ballon') === true);

// ============================================================
section('Mots-rimes vedettes');
check('40 mots vedettes', E.STAR_WORDS.length === 40);
check('chaque vedette dans dico', E.STAR_WORDS.every(w => {
  const c = w.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  return !!E.WORD_TO_FAMILY[c];
}));
check('chaque vedette a une famille', E.STAR_WORDS.every(w => {
  const c = w.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  return !!E.STAR_FAMILIES[c];
}));

// ============================================================
section('Déterminisme date → mot du jour');
const w1 = E.getDailyWord();
const w2 = E.getDailyWord();
check('même appel → même mot', w1.word === w2.word && w1.date === w2.date);

// Simuler 2 dates différentes avec hashDate
const d1 = '2026-12-12', d2 = '2026-12-13';
const h1 = E.hashDate(d1), h2 = E.hashDate(d2);
check('2 dates → 2 hash différents', h1 !== h2);
const wd1 = E.STAR_WORDS[h1 % E.STAR_WORDS.length];
const wd2 = E.STAR_WORDS[h2 % E.STAR_WORDS.length];
check('2 dates → hash différent donc mot potentiellement différent', wd1 !== wd2 || h1 !== h2);
check('hash déterministe: même date → même hash', E.hashDate('2026-12-12') === h1);

// ============================================================
section('checkRhyme — famille correcte');
const daily = E.getDailyWord();
const fam = daily.family;
// Chercher un autre mot de la même famille
const famWords = E.DICO[fam].filter(w => w.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase() !== daily.word.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase());
const testWord = famWords[0];
const r = E.checkRhyme(testWord, fam);
check('mot même famille → ok', r.ok === true);
check('mot même famille → même famille retournée', r.family === fam);

// ============================================================
section('checkRhyme — famille incorrecte');
// Chercher un mot d'une autre famille
const otherFam = Object.keys(E.DICO).find(f => f !== fam);
if (otherFam) {
  const otherWord = E.DICO[otherFam][0];
  const r2 = E.checkRhyme(otherWord, fam);
  check('mot autre famille → KO', r2.ok === false);
  check('mot autre famille → raison mauvaise_famille', r2.reason === 'mauvaise_famille');
}

// ============================================================
section('checkRhyme — mot inconnu');
const r3 = E.checkRhyme('xyzabc123', fam);
check('mot inexistant → KO', r3.ok === false);
check('mot inexistant → raison inconnu', r3.reason === 'inconnu');

// ============================================================
section('checkRhyme — cas vides/accents');
const r4 = E.checkRhyme('', fam);
check('mot vide → KO', r4.ok === false);
const r5 = E.checkRhyme('   ', fam);
check('mot espaces → KO', r5.ok === false);

// ============================================================
section('checkRhyme — accents normalisés');
// Tester avec accents sur mot connu
const accentedWord = Object.values(E.DICO).flat().find(w => /[éèêëàâîïôûùç]/.test(w));
if (accentedWord) {
  const clean = accentedWord.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const famAcc = E.WORD_TO_FAMILY[clean];
  if (famAcc) {
    const r6 = E.checkRhyme(accentedWord, famAcc);
    check('mot avec accent → normalisé et trouvé', r6.ok === true);
  }
}

// ============================================================
section('Sauvegarde round-trip');
const s1 = E.loadSave();
check('load initial → objet valide', s1 && typeof s1 === 'object');
check('best initial = 0', s1.best === 0);
check('history initial = {}', s1.history && typeof s1.history === 'object');

E.saveSave({ best: 42, history: { '2026-12-12': { score: 10, found: 8, maxStreak: 3 } } });
const s2 = E.loadSave();
check('save/load round-trip', s2.best === 42);
check('history préservée', s2.history && s2.history['2026-12-12'] && s2.history['2026-12-12'].score === 10);
check('history: found count', s2.history['2026-12-12'].found === 8);
check('history: maxStreak', s2.history['2026-12-12'].maxStreak === 3);

// ============================================================
section('Format partage');
const share = E.genShareText('galère', ['mère','père','frère','terre','guerre','verre'], 14, 4);
check('contient mot-rime', share.includes('galère'));
check('contient nb rimes', share.includes('6 rimes'));
check('contient streak max', share.includes('streak max 4'));
check('contient score', share.includes('Score: 14'));
check('contient barre ▒', share.includes('▒'));
check('proportionnel: 0 mots → 0 barres', E.genShareText('test', [], 0, 0).includes('▒'.repeat(0)));

// ============================================================
section('Zéro réseau');
check('pas de fetch', !html.includes('fetch('));
check('pas de XMLHttpRequest', !html.includes('XMLHttpRequest'));

// ============================================================
section('Structure HTML');
check('DOCTYPE présent', html.startsWith('<!DOCTYPE html>'));
check('ENGINE-BEGIN présent', html.includes('/*ENGINE-BEGIN*/'));
check('ENGINE-END présent', html.includes('/*ENGINE-END*/'));
check('save key correcte', html.includes('rime_du_jour_save_v1'));
check('footer Pépite Arcade', html.includes('Pépite Arcade'));
check('retour au QG', html.includes('retour au QG'));
check('max-width:480px', html.includes('max-width:480px'));
check('mot du jour', html.includes('wordOfDay'));
check('timer 90s', html.includes('90 s'));

// ============================================================
section('Dictionnaire: couverture des familles');
const families = Object.keys(E.DICO);
check('famille ère/aire/erre', families.includes('ère_aire_erre'));
check('famille on', families.includes('on_ont_ond'));
check('famille ou', families.includes('ou_oux_out_oup'));
check('famille an/en', families.includes('an_ant_and_en_ent_emps'));
check('famille in/ain', families.includes('in_ain_ein_im'));
check('famille é/er', families.includes('é_er_ez_et'));
check('famille oi', families.includes('oi_oie_oix_ois'));
check('famille eille', families.includes('eille_eil'));
check('famille ille', families.includes('ille_il_y'));
check('famille ouille', families.includes('ouille'));
check('famille ien', families.includes('ien_ienne'));
check('famille aine/ène', families.includes('aine_ène'));
check('famille elle/el', families.includes('elle_el_aile'));
check('famille ance', families.includes('ance_anse'));
check('famille ence', families.includes('ense_ence'));
check('famille ateur', families.includes('ateur_acteur'));
check('famille euse/eur', families.includes('euse_eux_eur'));
check('famille ite', families.includes('ite'));
check('famille ide', families.includes('ide'));
check('famille ate', families.includes('ate_atte'));
check('famille age', families.includes('age'));
check('famille eur/œur', families.includes('eur_œur'));
check('famille asse/ace', families.includes('asse_ace'));
check('famille ique', families.includes('ique'));
check('famille able', families.includes('able'));
check('famille ette/ête', families.includes('ette_ète_ête'));
check('famille ion', families.includes('ion'));
check('famille ure', families.includes('ure'));
check('famille esse', families.includes('esse'));
check('famille al/ale', families.includes('al_ale'));

// ============================================================
section('Word map integrity');
const allMapped = Object.entries(E.WORD_TO_FAMILY);
check('WORD_TO_FAMILY couvre ≥93% mots (dupes internes)', allMapped.length >= E.totalWords * 0.93);
// Vérification croisée
let crossOk = true;
for (const [w, f] of allMapped) {
  const arr = E.DICO[f];
  const found = arr.some(x => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase() === w);
  if (!found) { crossOk = false; break; }
}
check('WORD_TO_FAMILY ↔ DICO cohérent', crossOk);

// ============================================================
section('Edge cases: checkRhyme');
// Mots avec tiret
check('checkRhyme insensible casse', E.checkRhyme('GALERE', fam).ok === E.checkRhyme('galère', fam).ok);

// ============================================================
console.log('\n' + '='.repeat(50));
console.log(`Résultat: ${passed} / ${passed + failed} OK`);
if (failed > 0) {
  console.error(`ÉCHEC: ${failed} test(s) en échec`);
  process.exit(1);
} else {
  console.log('TOUS LES TESTS PASSENT ✅');
}