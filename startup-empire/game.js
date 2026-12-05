'use strict';
/* =========================================================
 * Startup Empire — Phase 1 (prototype jouable)
 * Carte isométrique canvas, 3 ressources (cash / devs / café),
 * 5 bâtiments upgradables à coûts croissants, tick 1s,
 * save/load localStorage automatique, HUD mobile.
 *
 * La logique est indépendante du DOM : testable en node
 * (voir test-logic.js). Le rendu ne démarre que dans un navigateur.
 * ========================================================= */

// ---------------- Constantes ----------------
const GRID = 8;                 // carte 8x8 tuiles
const TILE_W = 64;              // largeur d'une tuile iso (px logiques)
const TILE_H = 32;              // hauteur d'une tuile iso
const TICK_MS = 1000;           // un tick = 1 seconde
const SAVE_KEY = 'startup-empire-save-v1';
const MAX_CATCHUP_TICKS = 300;  // rattrapage hors-ligne plafonné à 5 min

const BUILD_DEFS = {
  garage: {
    label: 'Garage de démarrage',
    glyph: '🚗',
    color: '#e74c3c', dark: '#943126', light: '#f5b7b1',
    blurb: "Là où tout commence. Ça sent l'essence et le potentiel.",
    baseCost: { cash: 50 }, costMult: 1.8,
    fx: '+$2/s par niveau',
  },
  bureau: {
    label: 'Open space',
    glyph: '🏢',
    color: '#3498db', dark: '#1f618d', light: '#aed6f1',
    blurb: 'Recrute des devs. Le cliquetis des claviers, quelle symphonie.',
    baseCost: { cash: 120 }, costMult: 1.9,
    fx: '+0.05 dev/s par niveau',
  },
  machinecafe: {
    label: 'Machine à café',
    glyph: '☕',
    color: '#a04000', dark: '#6e2c00', light: '#f0b27a',
    blurb: 'Carburant officiel de la startup. Ne jamais la laisser vide.',
    baseCost: { cash: 30 }, costMult: 1.6,
    fx: '+0.5 café/s par niveau',
  },
  serveur: {
    label: 'Ferme de serveurs',
    glyph: '🖥️',
    color: '#27ae60', dark: '#1e8449', light: '#a9dfbf',
    blurb: 'Scale up ! (et prie pour que ça ne reboote pas en prod)',
    baseCost: { cash: 300 }, costMult: 2.2,
    fx: '+10% revenu des devs par niveau',
  },
  foodtruck: {
    label: 'Food-truck',
    glyph: '🌮',
    color: '#f39c12', dark: '#b9770e', light: '#fad7a0',
    blurb: 'Tacos + latte = team happy. ROI discutable, moral prouvé.',
    baseCost: { cash: 80 }, costMult: 1.8,
    fx: '+$3/s et +0.2 café/s par niveau',
  },
};

const BUBBLES = [
  'Il faut du café. Toujours du café.',
  "Ce meeting aurait pu être un mail.",
  'On pivote vers l’IA ?',
  'Le serveur a reboot. Encore.',
  'MVP en 48h, promis.',
  'Le term sheet arrive, juré.',
  'Qui a touché à ma config ?',
  'Sprint de 2 semaines… ça fait 6.',
  'Bug ou feature ? Feature.',
  'Le client : “juste un petit changement”.',
  'On recrute ! (payé en café)',
  'Pitch : Uber, mais pour du café.',
];

// ---------------- Logique de jeu (pure, testable node) ----------------
function emptyGrid() {
  return Array(GRID * GRID).fill(null);
}

function createState() {
  return {
    v: 1,
    res: { cash: 60, devs: 0, cafe: 5 },
    grid: emptyGrid(),
    tickCount: 0,
    savedAt: 0,
  };
}

function levelsOf(state, type) {
  let n = 0;
  for (const cell of state.grid) {
    if (cell && cell.type === type) n += cell.level;
  }
  return n;
}

// Coût du niveau `level` (0 = construction, puis 1, 2…) — croissant.
function costOf(type, level) {
  const def = BUILD_DEFS[type];
  if (!def) return null;
  const out = {};
  for (const k of Object.keys(def.baseCost)) {
    out[k] = Math.round(def.baseCost[k] * Math.pow(def.costMult, level));
  }
  return out;
}

function canAfford(state, cost) {
  return !!cost && state.res.cash >= (cost.cash || 0);
}

// Vitesses de production à l'instant t (par seconde).
function rates(state) {
  const garageL = levelsOf(state, 'garage');
  const bureauL = levelsOf(state, 'bureau');
  const cafeL = levelsOf(state, 'machinecafe');
  const serverL = levelsOf(state, 'serveur');
  const truckL = levelsOf(state, 'foodtruck');

  const serverMult = 1 + 0.1 * serverL;
  // Sans café, les devs tournent au ralenti (burnout assumé).
  const burnout = state.res.cafe <= 0 && state.res.devs > 0;
  const devEff = burnout ? 0.3 : 1;

  const cashRate = 2 * garageL
    + 0.5 * state.res.devs * serverMult * devEff
    + 3 * truckL;
  const cafeRate = 0.5 * cafeL + 0.2 * truckL - 0.1 * state.res.devs;
  const devRate = 0.05 * bureauL;

  return { cashRate, cafeRate, devRate, burnout, serverMult };
}

function tick(state) {
  const r = rates(state);
  state.res.cash = Math.max(0, state.res.cash + r.cashRate);
  state.res.cafe = Math.max(0, state.res.cafe + r.cafeRate);
  state.res.devs = Math.max(0, state.res.devs + r.devRate);
  state.tickCount += 1;
  return r;
}

function buildBuilding(state, tileIndex, type) {
  if (tileIndex < 0 || tileIndex >= state.grid.length) return { ok: false, reason: 'invalid' };
  if (state.grid[tileIndex] || !BUILD_DEFS[type]) return { ok: false, reason: 'invalid' };
  const cost = costOf(type, 0);
  if (!canAfford(state, cost)) return { ok: false, reason: 'poor', cost };
  state.res.cash -= cost.cash;
  state.grid[tileIndex] = { type, level: 1 };
  return { ok: true, cost };
}

function upgradeBuilding(state, tileIndex) {
  const cell = state.grid[tileIndex];
  if (!cell) return { ok: false, reason: 'invalid' };
  const cost = costOf(cell.type, cell.level);
  if (!canAfford(state, cost)) return { ok: false, reason: 'poor', cost };
  state.res.cash -= cost.cash;
  cell.level += 1;
  return { ok: true, cost };
}

// ---------------- Save / Load ----------------
function getStore() {
  try {
    return (typeof localStorage !== 'undefined') ? localStorage : null;
  } catch (e) {
    return null; // origine opaque (ex. test hors origine) : pas de stockage, jeu quand même
  }
}

function saveGame(state) {
  const store = getStore();
  if (!store) return false;
  state.savedAt = Date.now();
  try {
    store.setItem(SAVE_KEY, JSON.stringify(state));
    return true;
  } catch (e) {
    return false;
  }
}

function loadGame() {
  const store = getStore();
  if (!store) return null;
  try {
    const raw = store.getItem(SAVE_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw);
    if (!s || !s.res || !Array.isArray(s.grid) || s.grid.length !== GRID * GRID) return null;
    return s;
  } catch (e) {
    return null;
  }
}

// Rattrapage hors-ligne : applique les ticks manqués (plafonnés).
function catchUp(state) {
  if (!state.savedAt) return 0;
  const elapsed = Math.floor((Date.now() - state.savedAt) / TICK_MS);
  const n = Math.min(Math.max(elapsed, 0), MAX_CATCHUP_TICKS);
  for (let i = 0; i < n; i++) tick(state);
  return n;
}

// ---------------- Projection isométrique (pures) ----------------
function tileToScreen(col, row, ox, oy) {
  return {
    x: ox + (col - row) * (TILE_W / 2),
    y: oy + (col + row) * (TILE_H / 2),
  };
}

function screenToTile(px, py, ox, oy) {
  const a = (px - ox) / (TILE_W / 2);
  const b = (py - oy) / (TILE_H / 2);
  return { col: Math.round((a + b) / 2), row: Math.round((b - a) / 2) };
}

// ---------------- Rendu navigateur ----------------
function initBrowser() {
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const hudEls = {
    cash: document.getElementById('res-cash'),
    devs: document.getElementById('res-devs'),
    cafe: document.getElementById('res-cafe'),
  };
  const buildbar = document.getElementById('buildbar');
  const infoPanel = document.getElementById('info-panel');
  const toasts = document.getElementById('toasts');

  // --- état ---
  let state = loadGame();
  if (state) {
    const n = catchUp(state);
    toast(n > 0
      ? `De retour ! Pendant ton absence : +$${Math.round(n * rates(state).cashRate)} (rattrapage ${n}s)`
      : 'Partie restaurée. L’empire t’attendait.');
  } else {
    state = createState();
    toast('Bienvenue dans ton garage. L’empire commence par une seule tuile. 🚗');
  }

  let selectedType = null;   // type de bâtiment choisi dans la barre
  let selectedTile = -1;     // tuile sélectionnée (bâtiment existant)
  const bubbles = [];        // {text, x, y, t0}
  let lastBubbleAt = 0;

  // --- canvas responsive ---
  let viewW = 0, viewH = 0, dpr = 1, origin = { x: 0, y: 0 };
  function resize() {
    dpr = window.devicePixelRatio || 1;
    viewW = canvas.parentElement.clientWidth;
    viewH = canvas.parentElement.clientHeight;
    canvas.width = Math.round(viewW * dpr);
    canvas.height = Math.round(viewH * dpr);
    canvas.style.width = viewW + 'px';
    canvas.style.height = viewH + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    origin.x = viewW / 2;
    origin.y = viewH / 2 - ((GRID - 1) / 2) * TILE_H;
  }
  window.addEventListener('resize', resize);
  resize();

  // --- helpers dessin ---
  function diamondPath(cx, cy, w, h) {
    ctx.beginPath();
    ctx.moveTo(cx, cy - h / 2);
    ctx.lineTo(cx + w / 2, cy);
    ctx.lineTo(cx, cy + h / 2);
    ctx.lineTo(cx - w / 2, cy);
    ctx.closePath();
  }

  function drawGround(t) {
    for (let row = 0; row < GRID; row++) {
      for (let col = 0; col < GRID; col++) {
        const { x, y } = tileToScreen(col, row, origin.x, origin.y);
        const even = (col + row) % 2 === 0;
        ctx.fillStyle = even ? '#8ed36a' : '#7cc25b';
        diamondPath(x, y, TILE_W, TILE_H);
        ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,0.08)';
        ctx.lineWidth = 1;
        ctx.stroke();

        // tuiles visées en mode construction : pulsation
        if (selectedType && !state.grid[row * GRID + col]) {
          const pulse = 0.5 + 0.5 * Math.sin(t / 250);
          ctx.strokeStyle = `rgba(255,255,255,${0.35 + 0.4 * pulse})`;
          ctx.lineWidth = 2 + pulse;
          diamondPath(x, y - 1, TILE_W - 4, TILE_H - 2);
          ctx.stroke();
        }
      }
    }
  }

  function drawBuilding(cell, col, row) {
    const def = BUILD_DEFS[cell.type];
    const { x, y } = tileToScreen(col, row, origin.x, origin.y);
    const h = 12 + Math.min(cell.level, 9) * 5; // hauteur = niveau

    // cube iso : face gauche (sombre), face droite (couleur), dessus (clair)
    ctx.fillStyle = def.dark;
    ctx.beginPath();
    ctx.moveTo(x - TILE_W / 2, y);
    ctx.lineTo(x, y + TILE_H / 2);
    ctx.lineTo(x, y + TILE_H / 2 - h);
    ctx.lineTo(x - TILE_W / 2, y - h);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = def.color;
    ctx.beginPath();
    ctx.moveTo(x + TILE_W / 2, y);
    ctx.lineTo(x, y + TILE_H / 2);
    ctx.lineTo(x, y + TILE_H / 2 - h);
    ctx.lineTo(x + TILE_W / 2, y - h);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = def.light;
    diamondPath(x, y - h, TILE_W, TILE_H);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.25)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // petites fenêtres géométriques sur la face droite
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    const rows = Math.min(cell.level, 3);
    for (let i = 0; i < rows; i++) {
      ctx.fillRect(x + 6, y - h + 6 + i * 9, 8, 5);
      ctx.fillRect(x - 14, y - h + 6 + i * 9, 8, 5);
    }

    // glyph (texte emoji, pas d'image) + niveau
    ctx.font = '16px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(def.glyph, x, y - h - 10);
    ctx.font = 'bold 10px sans-serif';
    ctx.fillStyle = '#2c3e50';
    ctx.fillText('Nv ' + cell.level, x, y - h + 2);

    // sélection
    if (row * GRID + col === selectedTile) {
      const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 200);
      ctx.strokeStyle = `rgba(255,255,255,${0.6 + 0.4 * pulse})`;
      ctx.lineWidth = 3;
      diamondPath(x, y + 1, TILE_W + 6, TILE_H + 3);
      ctx.stroke();
    }
  }

  function drawBubbles(t) {
    // apparition toutes les ~4 s sur un bâtiment au hasard
    if (t - lastBubbleAt > 4000 && bubbles.length < 2) {
      const occupied = [];
      state.grid.forEach((cell, i) => { if (cell) occupied.push(i); });
      if (occupied.length) {
        const idx = occupied[Math.floor(Math.random() * occupied.length)];
        const col = idx % GRID, row = Math.floor(idx / GRID);
        const p = tileToScreen(col, row, origin.x, origin.y);
        const cell = state.grid[idx];
        const h = 12 + Math.min(cell.level, 9) * 5;
        bubbles.push({
          text: BUBBLES[Math.floor(Math.random() * BUBBLES.length)],
          x: p.x, y: p.y - h - 34, t0: t,
        });
        lastBubbleAt = t;
      }
    }
    ctx.font = 'bold 11px sans-serif';
    for (let i = bubbles.length - 1; i >= 0; i--) {
      const b = bubbles[i];
      const age = t - b.t0;
      if (age > 3200) { bubbles.splice(i, 1); continue; }
      const alpha = age > 2700 ? 1 - (age - 2700) / 500 : 1;
      const w = ctx.measureText(b.text).width + 16;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#2c3e50';
      ctx.lineWidth = 1.5;
      roundRect(b.x - w / 2, b.y - 12, w, 22, 8);
      ctx.fill(); ctx.stroke();
      // petite queue de bulle
      ctx.beginPath();
      ctx.moveTo(b.x - 4, b.y + 10);
      ctx.lineTo(b.x + 4, b.y + 10);
      ctx.lineTo(b.x, b.y + 17);
      ctx.closePath();
      ctx.fillStyle = '#ffffff';
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#2c3e50';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(b.text, b.x, b.y);
      ctx.globalAlpha = 1;
    }
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function render(t) {
    ctx.clearRect(0, 0, viewW, viewH);
    // fond ciel cartoon
    const grad = ctx.createLinearGradient(0, 0, 0, viewH);
    grad.addColorStop(0, '#6c5ce7');
    grad.addColorStop(1, '#4834d4');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, viewW, viewH);

    drawGround(t);
    // painter's algorithm : du fond vers l'avant
    const cells = [];
    state.grid.forEach((cell, i) => { if (cell) cells.push(i); });
    cells.sort((a, b) => (a % GRID + Math.floor(a / GRID)) - (b % GRID + Math.floor(b / GRID)));
    for (const i of cells) drawBuilding(state.grid[i], i % GRID, Math.floor(i / GRID));
    drawBubbles(t);
    requestAnimationFrame(render);
  }
  requestAnimationFrame(render);

  // --- HUD ---
  function fmt(n) {
    return n >= 1000 ? (n / 1000).toFixed(1) + 'k' : Math.floor(n).toString();
  }
  function updateHUD() {
    const r = rates(state);
    hudEls.cash.innerHTML = `💰 <b>$${fmt(state.res.cash)}</b> <small>+${r.cashRate.toFixed(1)}/s</small>`;
    hudEls.devs.innerHTML = `👩‍💻 <b>${fmt(state.res.devs)}</b> <small>+${r.devRate.toFixed(2)}/s</small>`;
    hudEls.cafe.innerHTML = `☕ <b>${fmt(state.res.cafe)}</b> <small>${r.cafeRate >= 0 ? '+' : ''}${r.cafeRate.toFixed(1)}/s</small>`;
    if (r.burnout) hudEls.cafe.classList.add('burnout');
    else hudEls.cafe.classList.remove('burnout');
    updateBarAffordability();
  }

  // --- barre de construction ---
  function renderBar() {
    buildbar.innerHTML = '';
    for (const [type, def] of Object.entries(BUILD_DEFS)) {
      const btn = document.createElement('button');
      btn.className = 'build-btn';
      btn.dataset.type = type;
      const cost = costOf(type, 0);
      btn.innerHTML = `<span class="glyph">${def.glyph}</span><span class="name">${def.label}</span><span class="cost">$${cost.cash}</span>`;
      btn.title = def.blurb + ' — ' + def.fx;
      btn.addEventListener('click', () => {
        selectedType = (selectedType === type) ? null : type;
        selectedTile = -1;
        hideInfo();
        renderBar();
        toast(selectedType ? `Choisis une tuile libre pour : ${def.label}` : 'Mode construction annulé');
      });
      if (selectedType === type) btn.classList.add('selected');
      buildbar.appendChild(btn);
    }
    updateBarAffordability();
  }

  function updateBarAffordability() {
    for (const btn of buildbar.querySelectorAll('.build-btn')) {
      const cost = costOf(btn.dataset.type, 0);
      btn.classList.toggle('poor', !canAfford(state, cost));
    }
  }

  // --- panneau info / upgrade ---
  function showInfo(tileIndex) {
    const cell = state.grid[tileIndex];
    const def = BUILD_DEFS[cell.type];
    const cost = costOf(cell.type, cell.level);
    infoPanel.innerHTML = `
      <div class="info-head">${def.glyph} ${def.label} — Niveau ${cell.level}</div>
      <div class="info-blurb">“${def.blurb}”</div>
      <div class="info-fx">${def.fx} · effet cumulé x${cell.level}</div>`;
    const up = document.createElement('button');
    up.className = 'upgrade-btn';
    up.textContent = `⬆️ Améliorer — $${cost.cash}`;
    up.addEventListener('click', () => {
      const res = upgradeBuilding(state, tileIndex);
      if (res.ok) toast(`${def.label} passé au niveau ${cell.level}. Le boss est fier. 💪`);
      else toast(`Pas assez de cash ($${res.cost.cash} requis). Va vendre du rêve. 💸`);
      updateHUD();
      showInfo(tileIndex);
    });
    infoPanel.appendChild(up);
    const close = document.createElement('button');
    close.className = 'close-btn';
    close.textContent = '✕';
    close.addEventListener('click', () => { selectedTile = -1; hideInfo(); });
    infoPanel.appendChild(close);
    infoPanel.classList.remove('hidden');
  }
  function hideInfo() { infoPanel.classList.add('hidden'); }

  // --- toasts ---
  function toast(msg) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    toasts.appendChild(el);
    setTimeout(() => el.remove(), 3000);
  }

  // --- input : tap pour construire / sélectionner ---
  canvas.addEventListener('pointerdown', (ev) => {
    const rect = canvas.getBoundingClientRect();
    const px = ev.clientX - rect.left;
    const py = ev.clientY - rect.top;
    const { col, row } = screenToTile(px, py, origin.x, origin.y);
    if (col < 0 || col >= GRID || row < 0 || row >= GRID) {
      selectedTile = -1; hideInfo();
      return;
    }
    const idx = row * GRID + col;
    const cell = state.grid[idx];
    if (cell) {
      // bâtiment existant : sélection + upgrade
      selectedTile = idx;
      showInfo(idx);
    } else if (selectedType) {
      const res = buildBuilding(state, idx, selectedType);
      if (res.ok) {
        const def = BUILD_DEFS[selectedType];
        toast(`${def.glyph} ${def.label} construit ! “${def.blurb}”`);
      } else if (res.reason === 'poor') {
        toast(`Il te manque du cash ($${res.cost.cash} requis). Le ramen à $1 attendra. 🍜`);
      }
      updateHUD();
      if (res.ok) showInfo(idx);
    } else {
      selectedTile = -1;
      hideInfo();
      toast('Choisis d’abord un bâtiment dans la barre du bas 👇');
    }
  });

  // --- boucle de tick (1 s) + autosave ---
  setInterval(() => {
    tick(state);
    if (state.tickCount % 5 === 0) saveGame(state);
    updateHUD();
    if (selectedTile >= 0 && state.grid[selectedTile]) showInfo(selectedTile);
  }, TICK_MS);

  // sauvegarde à la fermeture
  window.addEventListener('beforeunload', () => saveGame(state));

  renderBar();
  updateHUD();
}

// ---------------- Démarrage ----------------
if (typeof document !== 'undefined') {
  initBrowser();
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    GRID, TILE_W, TILE_H, TICK_MS, BUILD_DEFS, BUBBLES,
    createState, levelsOf, costOf, canAfford, rates, tick,
    buildBuilding, upgradeBuilding,
    saveGame, loadGame, catchUp,
    tileToScreen, screenToTile,
  };
}
