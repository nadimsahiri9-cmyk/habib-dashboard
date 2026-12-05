// Test headless du moteur Snake — extrait le bloc ENGINE du index.html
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

console.log('— Création du jeu —');
let g = E.createGame({ wrap: false });
check('serpent initial de 3 segments', g.snake.length === 3);
check('score initial = 0', g.score === 0);
check('pomme placée sur le plateau', !!g.food && g.food.x >= 0 && g.food.y < E.ROWS);
check('vitesse de départ = 150ms', g.tickMs === E.BASE_TICK_MS);
check('pas de game over au départ', !g.over);

console.log('— Déplacement —');
g = E.createGame({ wrap: false });
g.food = { x: 15, y: 10 }; // pomme loin devant
const startX = g.snake[0].x;
E.step(g);
check('tête avance vers la droite (+1)', g.snake[0].x === startX + 1);
check('queue suit (longueur stable)', g.snake.length === 3);
check('pas mort, pas mangé', !g.over);

console.log('— Pomme & croissance —');
g = E.createGame({ wrap: false });
g.snake = [{x:5,y:10},{x:4,y:10},{x:3,y:10}];
g.dir = 'right'; g.pendingDirs = [];
g.food = { x: 6, y: 10 };
const r = E.step(g);
check('pomme mangée détectée', r.ate === true);
check('score +10', g.score === 10);
check('croissance +1 segment (4)', g.snake.length === 4);
check('nouvelle pomme placée', !!g.food && !(g.food.x === 6 && g.food.y === 10));

console.log('— Vitesse progressive —');
// jeu frais : le g précédent a déjà un score/apples > 0
g = E.createGame({ wrap: false });
g.snake = [{x:5,y:10},{x:4,y:10},{x:3,y:10}];
g.dir = 'right'; g.pendingDirs = [];
// Scénario propre : on mange 3 pommes d'affilée en ligne droite
for (let i = 0; i < 3; i++) {
  g.food = { x: g.snake[0].x + 1, y: 10 };
  const rr = E.step(g);
  if (rr.dead) break;
}
check('3 pommes mangées (score 30)', g.score === 30 && g.snake.length === 6);
check('accélération après 3 pommes', g.tickMs === E.BASE_TICK_MS - 10);
for (let i = 0; i < 3; i++) {
  g.food = { x: g.snake[0].x + 1, y: g.snake[0].y };
  const rr = E.step(g);
  if (rr.dead) break;
}
check('2e accélération = 130ms', g.tickMs === E.BASE_TICK_MS - 20);
// plancher de vitesse : on mange encore, serpent réinitialisé à chaque pomme
for (let i = 0; i < 60; i++) {
  g.snake = [{x:5,y:10},{x:4,y:10},{x:3,y:10}];
  g.dir = 'right'; g.pendingDirs = [];
  g.food = { x: 6, y: 10 };
  E.step(g);
}
check('vitesse plafonnée à MIN_TICK_MS (60ms)', g.tickMs === E.MIN_TICK_MS);

console.log('— Collision murs (wrap off) —');
g = E.createGame({ wrap: false });
g.snake = [{x: E.COLS - 1, y: 5}, {x: E.COLS - 2, y: 5}];
g.food = { x: 0, y: 0 }; g.dir = 'right'; g.pendingDirs = [];
const rw = E.step(g);
check('mort contre le mur droit', rw.dead === true && g.over === true);

g = E.createGame({ wrap: false });
g.snake = [{x: 0, y: 0}, {x: 1, y: 0}];
g.food = { x: 5, y: 5 }; g.dir = 'left'; g.pendingDirs = [];
check('mort contre le mur gauche', E.step(g).dead === true);

console.log('— Wrap (murs traversants) —');
g = E.createGame({ wrap: true });
g.snake = [{x: E.COLS - 1, y: 5}, {x: E.COLS - 2, y: 5}];
g.food = { x: 3, y: 5 }; g.dir = 'right'; g.pendingDirs = [];
E.step(g);
check('téléport bord droit → bord gauche (x=0)', g.snake[0].x === 0 && !g.over);

g = E.createGame({ wrap: true });
g.snake = [{x: 0, y: 10}, {x: 1, y: 10}];
g.food = { x: 3, y: 3 }; g.dir = 'left'; g.pendingDirs = [];
E.step(g);
check('téléport bord gauche → bord droit', g.snake[0].x === E.COLS - 1 && !g.over);

console.log('— Collision soi-même —');
g = E.createGame({ wrap: false });
// serpent en U : tête va tourner vers son propre corps
g.snake = [{x:5,y:5},{x:4,y:5},{x:4,y:6},{x:5,y:6},{x:6,y:6},{x:6,y:5}];
g.dir = 'up'; // va vers {5,4} libre… puis on force vers le corps
g.food = { x: 19, y: 19 };
E.step(g); // tête → (5,4), ok
g.dir = 'left'; g.pendingDirs = []; // vers (4,4) libre
E.step(g); // tête → (4,4), ok
g.dir = 'down'; g.pendingDirs = []; // vers (4,5) = corps !
const rs = E.step(g);
check('mort en mordant son corps', rs.dead === true && g.over === true);

// queue qui libère la case : entrer dans la case de la queue est légal
// corps : (5,5)→(5,6)→(4,6)→(4,5), tête vers la gauche = case de la queue
g = E.createGame({ wrap: false });
g.snake = [{x:5,y:5},{x:5,y:6},{x:4,y:6},{x:4,y:5}];
g.food = { x: 19, y: 19 };
g.dir = 'left';
const rq = E.step(g);
check('entrer dans la case de la queue (qui se libère) est légal',
      !rq.dead && g.snake[0].x === 4 && g.snake[0].y === 5 && g.snake.length === 4);

console.log('— File de directions (anti demi-tour) —');
g = E.createGame({ wrap: false });
check('demi-tour interdit (right → left)', E.queueDir(g, 'left') === false);
check('même direction ignorée', E.queueDir(g, 'right') === false);
check('virage perpendiculaire accepté', E.queueDir(g, 'up') === true);
E.step(g); // consomme la file
check('file consommée → dir=up', g.dir === 'up');
check('demi-tour via file interdit (up → down)', E.queueDir(g, 'down') === false);

console.log('— Pause & fin —');
g = E.createGame({ wrap: false });
g.paused = true;
const rp = E.step(g);
check('step no-op en pause', rp.ate === false && rp.dead === false && g.snake.length === 3);
g.paused = false; g.over = true;
check('step no-op après game over', E.step(g).dead === false);

console.log(`\nRésultat : ${passed} OK / ${failed} échec(s)`);
process.exit(failed ? 1 : 0);
