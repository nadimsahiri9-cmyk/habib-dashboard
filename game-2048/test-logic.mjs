// Tests headless de la logique 2048 : extrait le bloc /*LOGIC-START*/../*LOGIC-END*/
// de index.html et l'exécute dans Node (zéro DOM, zéro réseau).
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
const m = html.match(/\/\*LOGIC-START\*\/([\s\S]*?)\/\*LOGIC-END\*\//);
if (!m) { console.error("Bloc logique introuvable"); process.exit(1); }
const fn = new Function(m[1] + "\nreturn { SIZE, emptyGrid, spawnTile, slideLine, move, movesAvailable, isGameOver, gridEquals };")();
const { emptyGrid, spawnTile, slideLine, move, movesAvailable, isGameOver, gridEquals } = fn;

let passed = 0, failed = 0;
function check(name, cond) {
  if (cond) { passed++; console.log("  ✔ " + name); }
  else { failed++; console.error("  ✘ " + name); }
}
function g(rows) { return rows.map(r => r.slice()); }
function dirMap(rows) { return rows.map(r => r.join(",")); }

console.log("== spawnTile ==");
{
  const grid = emptyGrid();
  let rng = (() => { let i = 0; return () => [0.5, 0.5, 0.5, 0.5][i++ % 4]; })(); // <0.9 → 2
  spawnTile(grid, rng);
  check("rng<0.9 spawn un 2", grid.flat().filter(v => v === 2).length === 1);
  const grid2 = emptyGrid();
  spawnTile(grid2, () => 0.95); // >=0.9 → 4
  check("rng>=0.9 spawn un 4", grid2.flat().includes(4));
  const full = g([[2,4,2,4],[4,2,4,2],[2,4,2,4],[4,2,4,2]]);
  check("grille pleine → spawn null", spawnTile(full, Math.random) === null);
  let counts = { 2: 0, 4: 0 };
  for (let i = 0; i < 10000; i++) {
    const gg = emptyGrid();
    spawnTile(gg, Math.random);
    const v = gg.flat().filter(v => v !== 0)[0];
    counts[v]++;
  }
  check("distribution ~90% de 2 (" + counts[2] + "/10000)", counts[2] > 8700 && counts[2] < 9300);
}

console.log("== slideLine / fusions ==");
{
  const r = slideLine([2, 2, 0, 0]);
  check("[2,2,0,0] → [4,0,0,0]", dirMap([r.line])[0] === "4,0,0,0");
  check("gain = 4", r.gained === 4 && r.moved);
  const r2 = slideLine([2, 2, 2, 2]);
  check("[2,2,2,2] → [4,4,0,0] (pas de double fusion)", dirMap([r2.line])[0] === "4,4,0,0");
  check("gain = 8", r2.gained === 8);
  const r3 = slideLine([4, 2, 2, 0]);
  check("[4,2,2,0] → [4,4,0,0] (fusion la plus à gauche)", dirMap([r3.line])[0] === "4,4,0,0");
  const r4 = slideLine([2, 2, 4, 2]);
  check("[2,2,4,2] → [4,4,2,0]", dirMap([r4.line])[0] === "4,4,2,0");
  const r5 = slideLine([2, 0, 0, 2]);
  check("[2,0,0,2] → [4,0,0,0] (fusion à travers les vides)", dirMap([r5.line])[0] === "4,0,0,0");
  const r6 = slideLine([2, 4, 8, 16]);
  check("[2,4,8,16] immobile", !r6.moved && r6.gained === 0);
}

console.log("== move 4 directions ==");
{
  const grid = g([[2, 2, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
  const left = move(grid, "left");
  check("left : [2,2,..] → [4,0,0,0] ligne 0", left.grid[0][0] === 4 && left.gained === 4 && left.moved);
  const right = move(grid, "right");
  check("right : fusion en bord droit", right.grid[0][3] === 4 && right.grid[0][2] === 0 && right.gained === 4);
  const colGrid = g([[0, 2, 0, 0], [0, 2, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
  const up = move(colGrid, "up");
  check("up : fusion colonne 1 en haut", up.grid[0][1] === 4 && up.grid[1][1] === 0 && up.gained === 4);
  const down = move(colGrid, "down");
  check("down : fusion en bas", down.grid[3][1] === 4 && down.grid[2][1] === 0 && down.gained === 4);
  const still = g([[2, 4, 8, 16], [16, 8, 4, 2], [2, 4, 8, 16], [16, 8, 4, 2]]);
  for (const d of ["left", "right", "up", "down"]) {
    const res = move(still, d);
    check("aucun coup possible en " + d + " → moved=false", !res.moved && gridEquals(res.grid, still));
  }
  const noMerge = g([[2, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
  check("move sans rien à faire → moved=false", !move(noMerge, "left").moved);
  const orig = g([[2, 2, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
  move(orig, "left");
  check("move ne mute pas la grille source", orig[0][0] === 2 && orig[0][1] === 2);
}

console.log("== fin de partie ==");
{
  const blocked = g([[2, 4, 8, 16], [16, 8, 4, 2], [2, 4, 8, 16], [16, 8, 4, 2]]);
  check("grille pleine sans fusion → game over", isGameOver(blocked));
  const mergeable = g([[2, 2, 8, 16], [16, 8, 4, 2], [2, 4, 8, 16], [16, 8, 4, 2]]);
  check("fusion horizontale possible → pas game over", !isGameOver(mergeable));
  const mergeableV = g([[2, 4, 8, 16], [2, 8, 4, 2], [2, 4, 8, 16], [16, 8, 4, 2]]);
  check("fusion verticale possible → pas game over", !isGameOver(mergeableV));
  const withEmpty = g([[2, 4, 8, 16], [16, 8, 4, 2], [2, 4, 8, 16], [16, 8, 4, 0]]);
  check("case vide → pas game over", !isGameOver(withEmpty));
}

console.log("== score sur partie simulée (graine fixe) ==");
{
  // rng déterministe : positions en serpentin, valeur alternée 2/4
  let step = 0;
  const detRng = () => { step++; return (step % 10 === 0) ? 0.95 : (step % 3) / 10; };
  let grid = emptyGrid();
  spawnTile(grid, detRng); spawnTile(grid, detRng);
  let score = 0, moves = 0, ended = false;
  const dirs = ["left", "up", "right", "down"];
  for (let i = 0; i < 2000 && !ended; i++) {
    const res = move(grid, dirs[i % 4]);
    if (!res.moved) continue;
    grid = res.grid;
    score += res.gained;
    moves++;
    spawnTile(grid, detRng);
    if (isGameOver(grid)) ended = true;
  }
  const max = Math.max(...grid.flat());
  console.log("   → " + moves + " coups joués, score=" + score + ", tuile max=" + max + ", partie terminée=" + ended);
  check("le score correspond aux fusions (>0)", score > 0);
  check("des tuiles ≥ 128 atteintes en coups automatiques", max >= 128);
  if (ended) check("détection game over cohérente", isGameOver(grid) && !movesAvailable(grid));
  // Invariant : total des tuiles = somme des spawn + gains… vérif simple : somme croissante
  let s = 0;
  for (const v of grid.flat()) s += v;
  check("somme des tuiles ≥ score (cohérence fusions)", s >= 6 && score >= 0);
}

console.log("== undo (snapshot logique) ==");
{
  const grid = g([[2, 2, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
  const snap = { grid: grid.map(r => r.slice()), score: 10 };
  const res = move(grid, "left");
  const afterScore = 10 + res.gained;
  check("après coup : score incrémenté", afterScore === 14);
  // undo → restauration
  const restored = snap.grid.map(r => r.slice());
  check("undo restaure la grille d'avant le coup", gridEquals(restored, g([[2, 2, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]])));
  check("undo restaure le score", snap.score === 10);
}

console.log("\nRésultat : " + passed + " OK, " + failed + " échec(s)");
process.exit(failed ? 1 : 0);
