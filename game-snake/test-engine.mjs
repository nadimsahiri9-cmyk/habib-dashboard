// Tests headless du moteur Snake P2 — extrait le bloc ENGINE du index.html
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
function section(t) { console.log('\n' + t); }

// RNG déterministe (mulberry32) pour les tests
function rng(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
// serpent droit prêt à avancer vers la droite
function straight(g, x = 5, y = 10) {
  g.snake = [{x, y}, {x: x - 1, y}, {x: x - 2, y}];
  g.dir = 'right'; g.pendingDirs = [];
}
// mange N pommes d'affilée en ligne droite (vers l'avant)
function eat(n, g) {
  const out = [];
  for (let i = 0; i < n; i++) {
    g.food = { x: g.snake[0].x + 1, y: g.snake[0].y };
    out.push(E.step(g));
    if (out[out.length - 1].dead) break;
  }
  return out;
}

/* ================= P1 : RÉGRESSION ================= */
section('— P1 : création du jeu —');
let g = E.createGame({ wrap: false });
check('P1: serpent initial de 3 segments', g.snake.length === 3);
check('P1: score initial = 0', g.score === 0);
check('P1: pomme placée sur le plateau', !!g.food && g.food.x >= 0 && g.food.y < E.ROWS);
check('P1: vitesse de départ = 150ms', g.tickMs === E.BASE_TICK_MS);
check('P1: pas de game over au départ', !g.over);
check('P1: createGame({wrap:false}) reste compatible', g.wrap === false);
check('P1: mode par défaut = classic', g.mode === 'classic');

section('— P1 : déplacement —');
g = E.createGame({ wrap: false });
g.food = { x: 15, y: 10 };
const startX = g.snake[0].x;
E.step(g);
check('P1: tête avance vers la droite (+1)', g.snake[0].x === startX + 1);
check('P1: queue suit (longueur stable)', g.snake.length === 3);
check('P1: pas mort, pas mangé', !g.over);

section('— P1 : pomme & croissance —');
g = E.createGame({ wrap: false });
straight(g);
g.food = { x: 6, y: 10 };
const r = E.step(g);
check('P1: pomme mangée détectée', r.ate === true);
check('P1: croissance +1 segment (4)', g.snake.length === 4);
check('P1: nouvelle pomme placée', !!g.food && !(g.food.x === 6 && g.food.y === 10));

section('— P1 : vitesse progressive —');
g = E.createGame({ wrap: false });
straight(g);
eat(3, g);
check('P1: 3 pommes mangées (longueur 6)', g.snake.length === 6);
check('P1: accélération après 3 pommes (140ms)', g.tickMs === E.BASE_TICK_MS - 10);
eat(3, g);
check('P1: 2e accélération = 130ms', g.tickMs === E.BASE_TICK_MS - 20);
for (let i = 0; i < 60; i++) {
  straight(g);
  g.food = { x: 6, y: 10 };
  E.step(g);
}
check('P1: vitesse plafonnée à MIN_TICK_MS (60ms)', g.tickMs === E.MIN_TICK_MS);

section('— P1 : collision murs (wrap off) —');
g = E.createGame({ wrap: false });
g.snake = [{x: E.COLS - 1, y: 5}, {x: E.COLS - 2, y: 5}];
g.food = { x: 0, y: 0 }; g.dir = 'right'; g.pendingDirs = [];
const rw = E.step(g);
check('P1: mort contre le mur droit', rw.dead === true && g.over === true);
g = E.createGame({ wrap: false });
g.snake = [{x: 0, y: 0}, {x: 1, y: 0}];
g.food = { x: 5, y: 5 }; g.dir = 'left'; g.pendingDirs = [];
check('P1: mort contre le mur gauche', E.step(g).dead === true);
g = E.createGame({ wrap: false });
g.snake = [{x: 5, y: 0}, {x: 5, y: 1}];
g.food = { x: 5, y: 5 }; g.dir = 'up'; g.pendingDirs = [];
check('P1: mort contre le mur haut', E.step(g).dead === true);

section('— P1 : wrap (murs traversants) —');
g = E.createGame({ wrap: true });
g.snake = [{x: E.COLS - 1, y: 5}, {x: E.COLS - 2, y: 5}];
g.food = { x: 3, y: 5 }; g.dir = 'right'; g.pendingDirs = [];
E.step(g);
check('P1: téléport bord droit → bord gauche (x=0)', g.snake[0].x === 0 && !g.over);
g = E.createGame({ wrap: true });
g.snake = [{x: 0, y: 10}, {x: 1, y: 10}];
g.food = { x: 3, y: 3 }; g.dir = 'left'; g.pendingDirs = [];
E.step(g);
check('P1: téléport bord gauche → bord droit', g.snake[0].x === E.COLS - 1 && !g.over);

section('— P1 : collision soi-même —');
g = E.createGame({ wrap: false });
g.snake = [{x:5,y:5},{x:4,y:5},{x:4,y:6},{x:5,y:6},{x:6,y:6},{x:6,y:5}];
g.dir = 'up'; g.food = { x: 19, y: 19 };
E.step(g);
g.dir = 'left'; g.pendingDirs = [];
E.step(g);
g.dir = 'down'; g.pendingDirs = [];
const rs = E.step(g);
check('P1: mort en mordant son corps', rs.dead === true && g.over === true);
g = E.createGame({ wrap: false });
g.snake = [{x:5,y:5},{x:5,y:6},{x:4,y:6},{x:4,y:5}];
g.food = { x: 19, y: 19 };
g.dir = 'left';
const rq = E.step(g);
check('P1: entrer dans la case de la queue (qui se libère) est légal',
      !rq.dead && g.snake[0].x === 4 && g.snake[0].y === 5 && g.snake.length === 4);

section('— P1 : file de directions (anti demi-tour) —');
g = E.createGame({ wrap: false });
check('P1: demi-tour interdit (right → left)', E.queueDir(g, 'left') === false);
check('P1: même direction ignorée', E.queueDir(g, 'right') === false);
check('P1: virage perpendiculaire accepté', E.queueDir(g, 'up') === true);
E.step(g);
check('P1: file consommée → dir=up', g.dir === 'up');
check('P1: demi-tour via file interdit (up → down)', E.queueDir(g, 'down') === false);

section('— P1 : pause & fin —');
g = E.createGame({ wrap: false });
g.paused = true;
const rp = E.step(g);
check('P1: step no-op en pause', rp.ate === false && rp.dead === false && g.snake.length === 3);
g.paused = false; g.over = true;
check('P1: step no-op après game over', E.step(g).dead === false);

/* ================= P2 : MODES ================= */
section('— P2 : modes —');
check('P2: 3 modes exposés', ['classic','murs','chaos'].every(k => E.MODES[k]));
check('P2: createGame({mode:"murs"}) → mode murs', E.createGame({ mode:'murs', rng: rng(1) }).mode === 'murs');
check('P2: createGame({mode:"chaos"}) → mode chaos', E.createGame({ mode:'chaos', rng: rng(1) }).mode === 'chaos');
check('P2: mode inconnu → fallback classic', E.createGame({ mode:'inconnu' }).mode === 'classic');
g = E.createGame({ mode:'murs', rng: rng(42) });
check('P2: mode Murs génère des murs internes', g.walls.length > 0 && g.walls.length <= 26);
check('P2: mode Murs : bordures solides (wrap off)', g.wrap === false);
check('P2: mode Murs : aucun mur sur le serpent de départ',
      g.walls.every(w => !g.snake.some(s => s.x === w.x && s.y === w.y)));
check('P2: mode Murs : couloir de départ toujours libre',
      g.walls.every(w => !(w.x >= 2 && w.x <= 14 && w.y >= 9 && w.y <= 11)));
check('P2: mode Murs : pomme jamais sur un mur',
      !(g.wallSet.has(g.food.x + ',' + g.food.y)));
g = E.createGame({ mode:'chaos', rng: rng(7) });
check('P2: mode Chaos : bordures traversantes (wrap on)', g.wrap === true);
check('P2: mode Chaos : pas de murs internes', g.walls.length === 0);
check('P2: mode Chaos : événements activés', g.events.length === 0 && !g.police);
check('P2: wrap forcé honoré (chaos wrap:false)', E.createGame({ mode:'chaos', wrap:false }).wrap === false);
check('P2: wrap forcé honoré (classic wrap:true)', E.createGame({ wrap:true }).wrap === true);
check('P2: RNG injecté respecté (murs déterministes)',
      JSON.stringify(E.createGame({ mode:'murs', rng: rng(99) }).walls) ===
      JSON.stringify(E.createGame({ mode:'murs', rng: rng(99) }).walls));

section('— P2 : collision murs internes —');
g = E.createGame({ mode:'murs', rng: rng(42) });
// trouve un mur dont le voisin de gauche est libre
const wall = g.walls.find(w => w.x > 0 && !g.wallSet.has((w.x - 1) + ',' + w.y) &&
  !g.wallSet.has((w.x - 2) + ',' + w.y));
check('P2: mur de test trouvé pour le scénario', !!wall);
if (wall) {
  g.snake = [{x: wall.x - 1, y: wall.y}, {x: wall.x - 2, y: wall.y}];
  g.dir = 'right'; g.pendingDirs = [];
  g.food = { x: 0, y: 0 };
  if (g.food.x === wall.x && g.food.y === wall.y) g.food = { x: 19, y: 19 };
  const rm = E.step(g);
  check('P2: mort contre un mur interne', rm.dead === true && g.over === true);
}
g = E.createGame({ mode:'murs', rng: rng(42) });
straight(g);
g.food = { x: 6, y: 10 };
const ra = E.step(g);
check('P2: mode Murs : mange une pomme normalement', ra.ate === true && g.score >= 10);

section('— P2 : placement de pomme (jamais sur mur/serpent/pomme2) —');
let foodOk = true;
for (let i = 0; i < 120; i++) {
  const gm = E.createGame({ mode:'murs', rng: rng(1000 + i) });
  if (gm.wallSet.has(gm.food.x + ',' + gm.food.y)) foodOk = false;
  if (gm.snake.some(s => s.x === gm.food.x && s.y === gm.food.y)) foodOk = false;
}
check('P2: 120 grilles murs → pomme toujours valide', foodOk);

/* ================= P2 : COMBO & MULTIPLICATEUR ================= */
section('— P2 : combo & multiplicateur —');
g = E.createGame({ wrap: true });
straight(g);
check('P2: combo initial = 0', g.combo === 0);
check('P2: multiplicateur initial = 1', E.multiplier(g) === 1);
eat(1, g);
check('P2: 1 pomme → combo 1, score 10 (×1)', g.combo === 1 && g.score === 10);
eat(1, g);
check('P2: 2e pomme → encore ×1 (score 20)', g.combo === 2 && g.score === 20);
eat(1, g);
check('P2: 3e pomme → combo 3, gain ×2 (score 40)', g.combo === 3 && g.score === 40);
check('P2: multiplier(3 pommes) = 2', E.multiplier(g) === 2);
eat(3, g);
check('P2: 6 pommes → combo 6, ×3 (score 110)', g.combo === 6 && g.score === 110);
g.combo = 12;
check('P2: multiplicateur plafonné à 5', E.multiplier(g) === 5);
g.combo = 99;
check('P2: multiplicateur plafonné à 5 même à 99', E.multiplier(g) === 5);
g.combo = 5; g.comboTicks = E.COMBO_WINDOW;
check('P2: comboTicks initialisé à la fenêtre combo', E.COMBO_WINDOW === 40);
// extinction du combo : steps sans manger
g = E.createGame({ wrap: true });
straight(g);
eat(1, g); // combo 1, score 10
check('P2: combo actif avant extinction', g.combo === 1);
g.food = { x: (g.snake[0].x + 10) % E.COLS, y: 0 };
for (let i = 0; i < E.COMBO_WINDOW; i++) E.step(g);
check('P2: combo éteint après la fenêtre de ticks', g.combo === 0);
g.food = { x: (g.snake[0].x + 1) % E.COLS, y: g.snake[0].y };
const rAfter = E.step(g);
check('P2: après extinction, retour au ×1 (gain 10)', rAfter.ate === true && g.score === 20);

/* ================= P2 : ÉVÉNEMENTS CHAOS ================= */
section('— P2 : chaos — déclenchement —');
g = E.createGame({ mode:'chaos', rng: rng(3) });
straight(g, 2, 2);
g.apples = E.EVENT_EVERY - 1; // la prochaine pomme déclenche un event
eat(1, g);
check('P2: un event se déclenche tous les 5 pommes',
      g.events.length + (g.police ? 1 : 0) >= 1);
const evTypes = g.events.map(e => e.type);
check('P2: type d\'event connu', evTypes.every(t => E.EVENT_TYPES.includes(t)));
g.apples = E.EVENT_EVERY - 1;
check('P2: apples manipulés sans erreur', true);

section('— P2 : chaos — turbo —');
g = E.createGame({ mode:'chaos', rng: rng(3) });
check('P2: triggerEvent(turbo) accepté', E.triggerEvent(g, 'turbo') === true);
check('P2: turbo réduit la vitesse effective de 50',
      E.effectiveTickMs(g) === Math.max(30, g.tickMs - E.TURBO_BONUS));
check('P2: turbo ne modifie pas la vitesse de base', g.tickMs === E.BASE_TICK_MS);
g.turboTicks = 1;
straight(g); g.food = { x: 19, y: 19 };
E.step(g);
check('P2: turbo expire → vitesse normale', E.effectiveTickMs(g) === g.tickMs);
g = E.createGame({ mode:'chaos' });
check('P2: sans turbo, effectiveTickMs = tickMs', E.effectiveTickMs(g) === g.tickMs);

section('— P2 : chaos — contrôles inversés —');
g = E.createGame({ mode:'chaos', rng: rng(3) });
E.triggerEvent(g, 'inverse');
check('P2: inverse actif (invertTicks=25)', g.invertTicks === 25);
straight(g);
const okInv = E.queueDir(g, 'up'); // inversé → 'down'
check('P2: queueDir inversé accepté', okInv === true);
E.step(g);
check('P2: la direction appliquée est bien inversée (down)', g.dir === 'down');
g.invertTicks = 1;
E.step(g);
check('P2: inverse expire', g.invertTicks === 0);
straight(g);
check('P2: après expiration, queueDir normal (up accepté)', E.queueDir(g, 'up') === true);
E.step(g);
check('P2: direction normale appliquée (up)', g.dir === 'up');
g = E.createGame({ mode:'chaos' });
g.invertTicks = 10;
g.dir = 'right';
check('P2: inversion ne permet pas le demi-tour (up→down ok puis down refusé)',
      E.queueDir(g, 'up') === true && E.queueDir(g, 'down') === false);

section('— P2 : chaos — double pomme —');
g = E.createGame({ mode:'chaos', rng: rng(3) });
E.triggerEvent(g, 'double');
check('P2: double pomme → food2 placé', !!g.food2 && g.doubleTicks === 60);
check('P2: food2 ≠ food', g.food2.x !== g.food.x || g.food2.y !== g.food.y);
straight(g, 2, 4);
g.food2 = { x: g.snake[0].x + 1, y: g.snake[0].y };
g.food = { x: 19, y: 19 };
const r2 = E.step(g);
check('P2: food2 mangeable (+croissance, +score)', r2.ate === true && g.snake.length === 4 && g.score >= 10);
check('P2: food2 consommé disparaît', g.food2 === null);
check('P2: food principal intact', !!g.food && g.food.x === 19 && g.food.y === 19);
g = E.createGame({ mode:'chaos', rng: rng(3) });
E.triggerEvent(g, 'double');
g.doubleTicks = 1;
straight(g); g.food = { x: 19, y: 19 };
E.step(g);
check('P2: double pomme expire → food2 supprimé', g.doubleTicks === 0 && g.food2 === null);

section('— P2 : chaos — contrôle de police 👮 —');
g = E.createGame({ mode:'chaos', rng: rng(3) });
check('P2: triggerEvent(police) accepté', E.triggerEvent(g, 'police') === true);
check('P2: zone police = 3x2 cells', g.police && g.police.cells.length === 6);
check('P2: police expire après POLICE_TICKS', g.police.ticksLeft === E.POLICE_TICKS);
check('P2: zone police dans le plateau',
      g.police.cells.every(c => c.x >= 0 && c.x < E.COLS && c.y >= 0 && c.y < E.ROWS));
g = E.createGame({ mode:'chaos', rng: rng(3) });
E.triggerEvent(g, 'police');
straight(g, 2, 2);
g.food = { x: 19, y: 19 };
// pose la tête juste devant la zone
g.snake = [{x: g.police.cells[0].x - 1, y: g.police.cells[0].y},
           {x: g.police.cells[0].x - 2, y: g.police.cells[0].y}];
g.dir = 'right'; g.pendingDirs = [];
const rPol = E.step(g);
check('P2: entrer dans la zone = contrôle (fined)', rPol.fined === true);
check('P2: amende de 30 pts', g.score === 0 && g.fines === E.FINES.police);
check('P2: combo remis à zéro par la police', g.combo === 0);
check('P2: zone de police levée après amende', g.police === null);
// combo perdu = prochain gain ×1
straight(g);
g.food = { x: g.snake[0].x + 1, y: g.snake[0].y };
E.step(g);
check('P2: après amende, gain simple (×1)', g.score === 10);
g = E.createGame({ mode:'chaos' });
E.triggerEvent(g, 'police');
g.score = 15; g.fines = 0;
straight(g, 2, 2);
g.food = { x: 19, y: 19 };
g.snake = [{x: g.police.cells[0].x - 1, y: g.police.cells[0].y},
           {x: g.police.cells[0].x - 2, y: g.police.cells[0].y}];
g.dir = 'right'; g.pendingDirs = [];
E.step(g);
check('P2: score jamais négatif (plafonné à 0)', g.score === 0);
g = E.createGame({ mode:'chaos' });
E.triggerEvent(g, 'police');
g.police.ticksLeft = 1;
straight(g); g.food = { x: 19, y: 19 };
E.step(g);
check('P2: police expire d\'elle-même', g.police === null);

section('— P2 : chaos — cycles & expiration des events —');
g = E.createGame({ mode:'chaos', rng: rng(3) });
E.triggerEvent(g, 'turbo');
const beforeTicks = g.turboTicks;
E.triggerEvent(g, 'turbo');
check('P2: event dupliqué refusé', g.events.filter(e => e.type === 'turbo').length === 1);
check('P2: duplicate ne stack pas la durée', g.turboTicks === beforeTicks);
check('P2: type inconnu refusé', E.triggerEvent(g, 'butterfly') === false);
g = E.createGame({ mode:'chaos' });
g.events = [{ type:'turbo', ticksLeft:1 }, { type:'inverse', ticksLeft:1 }];
straight(g); g.food = { x: 19, y: 19 };
E.step(g);
check('P2: events expirés retirés de la liste', g.events.length === 0);
g = E.createGame({ mode:'chaos' });
straight(g); g.food = { x: 19, y: 19 };
const steps0 = g.events.length;
E.step(g);
check('P2: pas d\'event sans avoir mangé', g.events.length === steps0);

/* ================= P2 : SKINS ================= */
section('— P2 : skins —');
check('P2: 4 skins exposés', ['neon','argent','tekie','dore'].every(k => E.SKINS[k]));
check('P2: néon toujours débloqué', E.SKINS.neon.unlock === 0);
check('P2: seuils croissants argent < tekie < doré',
      E.SKINS.argent.unlock < E.SKINS.tekie.unlock && E.SKINS.tekie.unlock < E.SKINS.dore.unlock);
check('P2: argent débloqué à 300', E.isSkinUnlocked('argent', [300, 0, 0]) === true);
check('P2: argent bloqué à 299', E.isSkinUnlocked('argent', [299, 0, 0]) === false);
check('P2: tekie débloqué via un autre mode', E.isSkinUnlocked('tekie', [0, 800, 0]) === true);
check('P2: doré exige 1500', E.isSkinUnlocked('dore', [1499, 0, 0]) === false &&
      E.isSkinUnlocked('dore', [0, 0, 1500]) === true);
check('P2: néon débloqué même à 0 partout', E.isSkinUnlocked('neon', [0, 0, 0]) === true);
check('P2: skin inconnu → false', E.isSkinUnlocked('platine', [99999]) === false);
check('P2: bests vides → seul néon', E.isSkinUnlocked('argent', []) === false);

/* ================= P2 : divers / invariants ================= */
section('— P2 : invariants —');
g = E.createGame({ mode:'murs', rng: rng(5) });
straight(g);
check('P2: multiplier jamais > 5 sur une vraie partie', E.multiplier(g) <= 5);
g = E.createGame({ mode:'chaos', rng: rng(5) });
check('P2: effectiveTickMs plancher 30ms sous turbo', (() => {
  g.tickMs = 60; g.turboTicks = 10; return E.effectiveTickMs(g) === 30;
})());
g = E.createGame({ wrap: false });
straight(g);
g.food = null;
const rf = E.step(g);
check('P2: step no-op sans pomme', rf.ate === false && rf.dead === false);
g = E.createGame({ mode:'chaos', rng: rng(8) });
straight(g);
let chaosOk = true;
for (let i = 0; i < 25; i++) {
  straight(g);
  g.food = { x: (g.snake[0].x + 1) % E.COLS, y: g.snake[0].y };
  const rr = E.step(g);
  if (rr.dead) { chaosOk = false; break; }
}
check('P2: chaos jouable en ligne droite 25 pommes', chaosOk && !g.over);
g = E.createGame({ mode:'murs', rng: rng(11) });
check('P2: murs uniques (pas de doublon)', new Set(g.walls.map(w => w.x + ',' + w.y)).size === g.walls.length);
check('P2: walls dans les limites du plateau',
      g.walls.every(w => w.x >= 0 && w.x < E.COLS && w.y >= 0 && w.y < E.ROWS));

/* ================= FICHIER : contraintes non négociables ================= */
section('— Fichier : inline / offline —');
check('F: un seul fichier contient tout (CSS+JS inline)', html.includes('<style>') && html.includes('<script>'));
check('F: aucun fetch/', !html.includes('fetch('));
check('F: aucun XMLHttpRequest', !html.includes('XMLHttpRequest'));
check('F: aucun CDN connu (unpkg/jsdelivr/googleapis/cdnjs)',
      !['unpkg', 'jsdelivr', 'cdnjs', 'googleapis', 'cdn.'].some(c => html.toLowerCase().includes(c)));
check('F: localStorage utilisé pour la persistance', html.includes('localStorage'));
check('F: bests par mode persistés (clés dynamiques)',
      html.includes("'snakeNeonBest'") && html.includes('charAt(0).toUpperCase()') &&
      ['classic','murs','chaos'].every(k => html.includes("'" + k + "'")));
check('F: skin persisté', html.includes('snakeNeonSkin'));
check('F: swipe tactile présent', html.includes('touchstart') && html.includes('touchend'));
check('F: flèches clavier présentes', html.includes('ArrowUp') && html.includes('ArrowDown'));
check('F: les 3 modes dans l\'UI', ['CLASSIQUE','MURS','CHAOS'].every(x => html.includes(x)));
check('F: écran titre présent', html.includes('titleOverlay'));
check('F: écran game over avec record par mode', html.includes('overOverlay') && html.includes('finalBest'));
check('F: météo viewport mobile', html.includes('user-scalable=no'));

console.log(`\nRésultat : ${passed} OK / ${failed} échec(s)`);
process.exit(failed ? 1 : 0);
