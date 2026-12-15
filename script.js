/* ============================================================
   БЕГУЩИЙ ДИНОЗАВР — script.js
   Игровая логика, рендеринг, управление, звук, лидерборд
   ============================================================ */

/* ============================================================
   1. КОНСТАНТЫ И DOM
   ============================================================ */
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const W = canvas.width;
const H = canvas.height;
const GROUND_Y = H - 40; // уровень земли

// DOM-элементы
const scoreLabel       = document.getElementById('scoreLabel');
const hiLabel          = document.getElementById('hiLabel');
const startScreen      = document.getElementById('startScreen');
const gameOverScreen   = document.getElementById('gameOverScreen');
const leaderboardScreen= document.getElementById('leaderboardScreen');
const finalScore       = document.getElementById('finalScore');
const recordMsg        = document.getElementById('recordMsg');
const playerName       = document.getElementById('playerName');
const restartBtn       = document.getElementById('restartBtn');
const startBtn         = document.getElementById('startBtn');
const muteBtn          = document.getElementById('muteBtn');
const lbBtn            = document.getElementById('lbBtn');
const closeLbBtn       = document.getElementById('closeLbBtn');
const leaderboardList  = document.getElementById('leaderboardList');
const emptyLb          = document.getElementById('emptyLb');

/* ============================================================
   2. СОСТОЯНИЕ ИГРЫ
   ============================================================ */
const state = {
  running: false,
  paused: false,
  gameOver: false,
  score: 0,
  hiScore: parseInt(localStorage.getItem('dino_hi') || '0', 10),
  speed: 6,
  baseSpeed: 6,
  gravity: 0.7,
  frame: 0,
  night: false,
  muted: localStorage.getItem('dino_muted') === '1',
  lastObstacleFrame: 0,
  obstacles: [],
  clouds: [],
  groundOffset: 0,
  keys: { jump: false, duck: false },
};

hiLabel.textContent = state.hiScore;
muteBtn.textContent = state.muted ? '🔇' : '🔊';

/* ============================================================
   3. ЗВУК (Web Audio API)
   ============================================================ */
let audioCtx = null;

function initAudio() {
  if (!audioCtx) {
    try {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    } catch (e) {
      /* браузер не поддерживает Web Audio */
    }
  }
}

function playTone(freq, duration, type = 'square', vol = 0.08) {
  if (state.muted || !audioCtx) return;
  const osc  = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.value = vol;
  gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + duration);
  osc.connect(gain).connect(audioCtx.destination);
  osc.start();
  osc.stop(audioCtx.currentTime + duration);
}

function sfxJump()   { playTone(520, 0.08, 'square', 0.06); }
function sfxHit()    { playTone(140, 0.25, 'sawtooth', 0.12); }
function sfxRecord() {
  playTone(880, 0.1);
  setTimeout(() => playTone(1100, 0.15), 100);
}

/* ============================================================
   4. ДИНОЗАВР
   ============================================================ */
const dino = {
  x: 60,
  y: GROUND_Y - 44,
  w: 44,
  h: 44,
  vy: 0,
  jumping: false,
  ducking: false,
  legFrame: 0,
};

function dinoRect() {
  if (dino.ducking && !dino.jumping) {
    return { x: dino.x, y: GROUND_Y - 28, w: 52, h: 28 };
  }
  return { x: dino.x, y: dino.y, w: dino.w, h: dino.h };
}

/* ============================================================
   5. ПРЕПЯТСТВИЯ И ОБЛАКА
   ============================================================ */
function spawnObstacle() {
  const types = ['cactusSmall', 'cactusBig', 'cactusGroup', 'pterodactyl'];
  // Птеродактиль только после 300 очков
  const available = state.score > 300 ? types : types.slice(0, 3);
  const type = available[Math.floor(Math.random() * available.length)];

  let obs;
  if (type === 'cactusSmall') {
    obs = { type, x: W, y: GROUND_Y - 30, w: 17, h: 30, speedOffset: 0 };
  } else if (type === 'cactusBig') {
    obs = { type, x: W, y: GROUND_Y - 46, w: 22, h: 46, speedOffset: 0 };
  } else if (type === 'cactusGroup') {
    obs = { type, x: W, y: GROUND_Y - 30, w: 40, h: 30, speedOffset: 0 };
  } else {
    const heights = [GROUND_Y - 70, GROUND_Y - 45, GROUND_Y - 20];
    const hy = heights[Math.floor(Math.random() * heights.length)];
    obs = { type, x: W, y: hy, w: 46, h: 30, speedOffset: 1.5, wingFrame: 0 };
  }
  state.obstacles.push(obs);
}

function spawnCloud() {
  state.clouds.push({
    x: W + 20,
    y: 30 + Math.random() * 80,
    w: 46,
    h: 18,
  });
}

/* ============================================================
   6. ОБНОВЛЕНИЕ ИГРЫ
   ============================================================ */
function update() {
  if (!state.running || state.paused || state.gameOver) return;

  state.frame++;
  state.score++;
  scoreLabel.textContent = state.score;

  // Ускорение со временем
  state.speed = state.baseSpeed + Math.min(state.score / 1000, 6);

  // Смена день/ночь каждые 700 очков
  const newNight = Math.floor(state.score / 700) % 2 === 1;
  if (newNight !== state.night) state.night = newNight;

  // ---- Физика динозавра ----
  if (dino.jumping) {
    dino.y += dino.vy;
    dino.vy += state.gravity;
    if (dino.y >= GROUND_Y - dino.h) {
      dino.y = GROUND_Y - dino.h;
      dino.jumping = false;
      dino.vy = 0;
    }
  }
  // Анимация ног
  if (state.frame % 6 === 0) dino.legFrame = (dino.legFrame + 1) % 2;

  // ---- Спавн препятствий ----
  const spawnInterval = Math.max(60, 110 - Math.floor(state.score / 50));
  if (
    state.frame - state.lastObstacleFrame > spawnInterval &&
    Math.random() < 0.02 + state.speed * 0.003
  ) {
    const last = state.obstacles[state.obstacles.length - 1];
    if (!last || last.x < W - 250) {
      spawnObstacle();
      state.lastObstacleFrame = state.frame;
    }
  }

  // ---- Движение препятствий и коллизии ----
  for (let i = state.obstacles.length - 1; i >= 0; i--) {
    const o = state.obstacles[i];
    o.x -= state.speed + (o.speedOffset || 0);

    if (o.type === 'pterodactyl' && state.frame % 8 === 0) {
      o.wingFrame = (o.wingFrame + 1) % 2;
    }

    if (checkCollision(dinoRect(), o)) {
      gameOver();
      return;
    }

    if (o.x + o.w < -50) state.obstacles.splice(i, 1);
  }

  // ---- Облака ----
  if (state.frame % 120 === 0 && state.clouds.length < 4) spawnCloud();
  for (let i = state.clouds.length - 1; i >= 0; i--) {
    const c = state.clouds[i];
    c.x -= state.speed * 0.3;
    if (c.x + c.w < -20) state.clouds.splice(i, 1);
  }

  // ---- Анимация земли ----
  state.groundOffset = (state.groundOffset + state.speed) % 40;

  // ---- Рекорд ----
  if (state.score > state.hiScore) {
    state.hiScore = state.score;
    hiLabel.textContent = state.hiScore;
    if (state.score % 100 === 0) sfxRecord();
  }
}

function checkCollision(a, b) {
  const pad = 5; // честный хитбокс
  return (
    a.x + pad < b.x + b.w &&
    a.x + a.w - pad > b.x &&
    a.y + pad < b.y + b.h &&
    a.y + a.h - pad > b.y
  );
}

/* ============================================================
   7. ОТРИСОВКА
   ============================================================ */
function draw() {
  const bg = state.night ? '#1a1a2e' : '#f7f7f7';
  const fg = state.night ? '#e0e0e0' : '#535353';

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Луна
  if (state.night) {
    ctx.fillStyle = '#f5f5c0';
    ctx.beginPath();
    ctx.arc(W - 80, 50, 22, 0, Math.PI * 2);
    ctx.fill();
  }

  // Облака
  ctx.fillStyle = state.night ? '#3a3a5a' : '#cfcfcf';
  state.clouds.forEach(c => {
    ctx.beginPath();
    ctx.ellipse(c.x, c.y, c.w / 2, c.h / 2, 0, 0, Math.PI * 2);
    ctx.fill();
  });

  // Земля
  ctx.strokeStyle = fg;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, GROUND_Y);
  ctx.lineTo(W, GROUND_Y);
  ctx.stroke();

  // Детали земли
  ctx.fillStyle = fg;
  for (let i = 0; i < 12; i++) {
    const x = (i * 80 - state.groundOffset + 80) % (W + 80) - 40;
    ctx.fillRect(x, GROUND_Y + 6, 6, 2);
    ctx.fillRect(x + 20, GROUND_Y + 14, 4, 2);
  }

  drawDino(fg);
  state.obstacles.forEach(o => drawObstacle(o, fg));

  // Пауза
  if (state.paused && state.running) {
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 32px "Courier New", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('ПАУЗА', W / 2, H / 2);
    ctx.font = '14px "Courier New", monospace';
    ctx.fillText('Нажмите P для продолжения', W / 2, H / 2 + 30);
    ctx.textAlign = 'left';
  }
}

function drawDino(color) {
  const r = dinoRect();
  ctx.fillStyle = color;

  // Тело
  ctx.fillRect(r.x, r.y, r.w, r.h);

  // Голова + глаз
  if (!dino.ducking || dino.jumping) {
    ctx.fillRect(r.x + r.w - 4, r.y - 8, 20, 16);
    ctx.fillStyle = state.night ? '#1a1a2e' : '#f7f7f7';
    ctx.fillRect(r.x + r.w + 8, r.y - 4, 4, 4);
    ctx.fillStyle = color;
  }

  // Хвост
  ctx.fillRect(r.x - 10, r.y + 8, 12, 6);

  // Ноги
  if (dino.jumping) {
    ctx.fillRect(r.x + 6, r.y + r.h - 4, 8, 8);
    ctx.fillRect(r.x + r.w - 18, r.y + r.h - 4, 8, 8);
  } else if (dino.ducking) {
    ctx.fillRect(r.x + 6, r.y + r.h - 4, 12, 6);
    ctx.fillRect(r.x + r.w - 20, r.y + r.h - 4, 12, 6);
  } else {
    if (dino.legFrame === 0) {
      ctx.fillRect(r.x + 8, r.y + r.h - 2, 8, 10);
      ctx.fillRect(r.x + r.w - 16, r.y + r.h - 2, 8, 6);
    } else {
      ctx.fillRect(r.x + 8, r.y + r.h - 2, 8, 6);
      ctx.fillRect(r.x + r.w - 16, r.y + r.h - 2, 8, 10);
    }
  }
}

function drawObstacle(o, color) {
  ctx.fillStyle = color;
  if (o.type === 'pterodactyl') {
    ctx.fillRect(o.x + 10, o.y + 8, 26, 12);
    ctx.fillRect(o.x + 32, o.y + 6, 14, 8);
    ctx.fillRect(o.x + 44, o.y + 9, 6, 3);
    if (o.wingFrame === 0) ctx.fillRect(o.x, o.y, 22, 8);
    else                   ctx.fillRect(o.x, o.y - 6, 22, 8);
    ctx.fillRect(o.x - 4, o.y + 12, 8, 4);
  } else {
    ctx.fillRect(o.x, o.y, o.w, o.h);
    if (o.type === 'cactusSmall' || o.type === 'cactusBig') {
      ctx.fillRect(o.x - 6, o.y + 10, 6, 5);
      ctx.fillRect(o.x + o.w, o.y + 16, 6, 5);
    }
    if (o.type === 'cactusGroup') {
      ctx.fillRect(o.x + o.w - 15, o.y - 8, 12, o.h + 8);
      ctx.fillRect(o.x - 6, o.y + 8, 5, 6);
    }
  }
}

/* ============================================================
   8. ИГРОВОЙ ЦИКЛ
   ============================================================ */
function loop() {
  update();
  draw();
  requestAnimationFrame(loop);
}

/* ============================================================
   9. УПРАВЛЕНИЕ
   ============================================================ */
function jump() {
  if (!state.running || state.paused || state.gameOver) return;
  if (!dino.jumping) {
    dino.jumping = true;
    dino.vy = -12.5;
    dino.ducking = false;
    sfxJump();
  }
}
function duck(on) {
  if (!state.running || state.paused || state.gameOver) return;
  dino.ducking = on;
}
function togglePause() {
  if (!state.running || state.gameOver) return;
  state.paused = !state.paused;
}

document.addEventListener('keydown', (e) => {
  initAudio();
  if (e.code === 'Space' || e.code === 'ArrowUp') {
    e.preventDefault();
    if (!state.running || state.gameOver) startGame();
    else jump();
  } else if (e.code === 'ArrowDown') {
    e.preventDefault();
    duck(true);
  } else if (e.code === 'KeyP') {
    togglePause();
  }
});
document.addEventListener('keyup', (e) => {
  if (e.code === 'ArrowDown') duck(false);
});

canvas.addEventListener('mousedown', (e) => { e.preventDefault(); initAudio(); jump(); });
canvas.addEventListener('touchstart', (e) => { e.preventDefault(); initAudio(); jump(); }, { passive: false });

/* ============================================================
   10. СТАРТ / КОНЕЦ ИГРЫ
   ============================================================ */
function startGame() {
  initAudio();
  state.running = true;
  state.paused = false;
  state.gameOver = false;
  state.score = 0;
  state.speed = state.baseSpeed;
  state.frame = 0;
  state.night = false;
  state.obstacles = [];
  state.clouds = [];
  state.lastObstacleFrame = 0;
  dino.y = GROUND_Y - dino.h;
  dino.vy = 0;
  dino.jumping = false;
  dino.ducking = false;
  scoreLabel.textContent = '0';

  startScreen.classList.add('hidden');
  gameOverScreen.classList.add('hidden');
  leaderboardScreen.classList.add('hidden');
}

function gameOver() {
  state.gameOver = true;
  state.running = false;
  sfxHit();

  finalScore.textContent = state.score;

  if (state.score > 0) {
    const prevHi = parseInt(localStorage.getItem('dino_hi') || '0', 10);
    if (state.score > prevHi) {
      localStorage.setItem('dino_hi', state.score);
      state.hiScore = state.score;
      hiLabel.textContent = state.score;
      recordMsg.innerHTML = '<span class="new-record">🎉 НОВЫЙ РЕКОРД!</span>';
      playerName.classList.remove('hidden');
      playerName.value = localStorage.getItem('dino_lastname') || '';
      playerName.focus();
    } else {
      recordMsg.innerHTML = '';
      playerName.classList.add('hidden');
    }
  } else {
    recordMsg.innerHTML = '';
    playerName.classList.add('hidden');
  }

  gameOverScreen.classList.remove('hidden');
}

/* ============================================================
   11. ТАБЛИЦА ЛИДЕРОВ
   ============================================================ */
function getLeaderboard() {
  try { return JSON.parse(localStorage.getItem('dino_leaderboard') || '[]'); }
  catch (e) { return []; }
}
function saveLeaderboard(lb) {
  localStorage.setItem('dino_leaderboard', JSON.stringify(lb.slice(0, 10)));
}
function addToLeaderboard(name, score) {
  const lb = getLeaderboard();
  lb.push({ name: name || 'Игрок', score, date: Date.now() });
  lb.sort((a, b) => b.score - a.score);
  saveLeaderboard(lb);
}
function renderLeaderboard() {
  const lb = getLeaderboard();
  leaderboardList.innerHTML = '';
  if (lb.length === 0) {
    emptyLb.classList.remove('hidden');
    return;
  }
  emptyLb.classList.add('hidden');
  lb.forEach((entry, i) => {
    const li = document.createElement('li');
    li.innerHTML =
      `<span class="rank">${i + 1}.</span>` +
      `<span class="name">${escapeHtml(entry.name)}</span>` +
      `<span class="score">${entry.score}</span>`;
    leaderboardList.appendChild(li);
  });
}
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

/* ============================================================
   12. КНОПКИ
   ============================================================ */
startBtn.addEventListener('click', startGame);

restartBtn.addEventListener('click', () => {
  const name = playerName.value.trim();
  if (name) {
    localStorage.setItem('dino_lastname', name);
    addToLeaderboard(name, state.score);
  } else if (state.score > 0) {
    addToLeaderboard('Игрок', state.score);
  }
  startGame();
});

muteBtn.addEventListener('click', () => {
  state.muted = !state.muted;
  localStorage.setItem('dino_muted', state.muted ? '1' : '0');
  muteBtn.textContent = state.muted ? '🔇' : '🔊';
});

lbBtn.addEventListener('click', () => {
  renderLeaderboard();
  leaderboardScreen.classList.remove('hidden');
  if (state.running) state.paused = true;
});

closeLbBtn.addEventListener('click', () => {
  leaderboardScreen.classList.add('hidden');
  if (state.running) state.paused = false;
});

playerName.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') restartBtn.click();
});

/* ============================================================
   13. ЗАПУСК
   ============================================================ */
loop();