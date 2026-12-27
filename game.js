(() => {
  const cv = document.getElementById('game');
  const screen = cv.getContext('2d');
  // Gezeichnet wird 1:1 auf einer kleinen Zeichenfläche und dann ohne Glättung hochskaliert.
  // So entstehen keine feinen Linien an den Kanten.
  const off = document.createElement('canvas');
  const ctx = off.getContext('2d');
  const W = 800, H = 450;
  const GRAVITY = 0.6, JUMP = 11, SPEED = 3.4;

  let tick = 0;

  // ---------- Speichern ----------
  const save = { unlocked: 0, deaths: 0, sound: true };
  try { Object.assign(save, JSON.parse(localStorage.getItem('levelDevil')) || {}); } catch (e) {}
  const store = () => { try { localStorage.setItem('levelDevil', JSON.stringify(save)); } catch (e) {} };

  // ---------- Sound (wird im Browser erzeugt, keine Dateien nötig) ----------
  let audio;
  function unlockAudio() {
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state === 'suspended') audio.resume();
    } catch (e) {}
  }
  addEventListener('keydown', unlockAudio);
  addEventListener('pointerdown', unlockAudio);
  function tone(from, to, dur, type = 'square', vol = 0.06, delay = 0) {
    if (!save.sound || !audio) return;
    const t = audio.currentTime + delay, o = audio.createOscillator(), g = audio.createGain();
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(audio.destination);
    o.start(t); o.stop(t + dur);
  }
  const sfx = {
    jump: () => tone(220, 520, 0.12),
    die: () => tone(400, 50, 0.4, 'sawtooth', 0.1),
    trap: () => tone(120, 80, 0.12, 'square', 0.08),
    slam: () => tone(90, 30, 0.18, 'sawtooth', 0.1),
    door: () => [440, 554, 659].forEach((f, i) => tone(f, f, 0.1, 'square', 0.06, i * 0.09))
  };

  // ---------- Eingabe ----------
  const keys = {};
  const touch = { left: false, right: false, jump: false };
  addEventListener('keydown', e => {
    if (e.code === 'Escape') return openMenu();
    if (menuOpen) return;
    keys[e.code] = true;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  });
  addEventListener('keyup', e => { keys[e.code] = false; });
  // Jeder Finger wird einzeln verfolgt: So kann man von links nach rechts rutschen
  const pad = document.querySelector('.touch');
  const fingers = new Map();
  const buttons = { left: 'tLeft', right: 'tRight', jump: 'tJump' };
  function syncTouch() {
    for (const k in buttons) {
      touch[k] = [...fingers.values()].includes(k);
      document.getElementById(buttons[k]).classList.toggle('active', touch[k]);
    }
  }
  function hit(e) {
    // grosszügige Zonen: linke Hälfte = laufen, rechte Hälfte = springen
    if (e.clientX > innerWidth / 2) return 'jump';
    const l = document.getElementById('tLeft').getBoundingClientRect();
    const r = document.getElementById('tRight').getBoundingClientRect();
    return e.clientX < (l.right + r.left) / 2 ? 'left' : 'right';
  }
  pad.addEventListener('pointerdown', e => {
    e.preventDefault();
    const b = e.target.closest('button');
    if (!b) return;
    fingers.set(e.pointerId, hit(e));
    syncTouch();
  });
  addEventListener('pointermove', e => {
    const k = fingers.get(e.pointerId);
    if (k && k !== 'jump' && e.clientX <= innerWidth / 2) { fingers.set(e.pointerId, hit(e)); syncTouch(); }
  });
  const release = e => { if (fingers.delete(e.pointerId)) syncTouch(); };
  addEventListener('pointerup', release);
  addEventListener('pointercancel', release);
  addEventListener('blur', () => { fingers.clear(); syncTouch(); });
  pad.addEventListener('contextmenu', e => e.preventDefault());
  const left = () => keys.ArrowLeft || keys.KeyA || touch.left;
  const right = () => keys.ArrowRight || keys.KeyD || touch.right;
  const jump = () => keys.Space || keys.ArrowUp || keys.KeyW || touch.jump;

  // ---------- Hilfsfunktionen für Level ----------
  const solid = (x, y, w, h, o = {}) => ({ x, y, w, h, solid: true, vis: true, ...o });
  const saw = (x1, x2, v, msg = 'Sägemehl.') => hazard(x1, 360, 32, 32, { draw: 'saw', x1, x2, v, msg });
  const press = (x, phase) => hazard(x, -60, 64, 200, { draw: 'press', t: phase, msg: 'Plattgedrückt.' });
  const ghost = (x, y, w, h) => solid(x, y, w, h, { solid: false });
  const hazard = (x, y, w, h, o = {}) => ({ x, y, w, h, kill: true, vis: true, dir: 'up', ...o });

  // ---------- Level ----------
  // Jede Funktion baut ein frisches Level, damit Fallen beim Neustart zurückgesetzt sind.
  const levels = [
    () => {
      const crumb = solid(480, 380, 80, 70);
      const pop = hazard(330, 364, 32, 16, { vis: false, kill: false, msg: 'Der Boden hat Zähne.' });
      return {
        title: 'Level 1',
        hint: 'Einfach nach rechts. Was soll schon passieren?',
        start: { x: 40, y: 350 },
        door: { x: 740, y: 340, w: 30, h: 40 },
        solids: [solid(0, 380, 480, 70), crumb, solid(560, 380, 240, 70)],
        hazards: [pop],
        traps: [
          { cond: p => p.x > 290, act: () => { pop.vis = true; pop.rise = 8; } },
          { cond: p => p.x > 430, act: () => { crumb.solid = false; crumb.fall = true; crumb.vy = 0; } }
        ]
      };
    },
    () => {
      const ceil = hazard(470, 0, 80, 24, { dir: 'down', msg: 'Da oben hing doch etwas.' });
      return {
        title: 'Level 2',
        hint: 'Türen sind nicht immer Türen.',
        start: { x: 40, y: 350 },
        door: { x: 740, y: 340, w: 30, h: 40 },
        solids: [solid(0, 380, 800, 70)],
        hazards: [
          hazard(250, 340, 30, 40, { draw: 'door', msg: 'Die Tür war ein Fake.' }),
          ceil
        ],
        traps: [
          { cond: p => p.x > 440, act: () => { ceil.fall = true; ceil.vy = 0; ceil.stopY = 356; } }
        ]
      };
    },
    () => {
      const p2 = solid(350, 290, 80, 16);
      const p3 = solid(500, 330, 80, 16);
      const wall = solid(610, 280, 20, 100, { vis: false, solid: false });
      return {
        title: 'Level 3',
        hint: 'Manche Plattformen halten nicht lange.',
        start: { x: 40, y: 350 },
        door: { x: 745, y: 340, w: 30, h: 40 },
        solids: [solid(0, 380, 140, 70), solid(200, 330, 80, 16), p2, p3, wall, solid(680, 380, 120, 70)],
        hazards: [],
        traps: [
          { cond: p => p.ground === p2, act: () => { p2.ttl = 25; } },
          { cond: p => p.ground === p3, act: () => { wall.vis = wall.solid = true; } }
        ]
      };
    },
    () => {
      const door = { x: 740, y: 340, w: 30, h: 40 };
      const crumb = solid(280, 380, 80, 70);
      const pop = hazard(110, 364, 32, 16, { vis: false, kill: false, msg: 'Auch auf dem Rückweg.' });
      return {
        title: 'Level 4',
        hint: 'Du hast den Ausgang schon gesehen. Oder?',
        start: { x: 40, y: 350 },
        door,
        solids: [solid(0, 380, 280, 70), crumb, solid(360, 380, 440, 70)],
        hazards: [pop],
        traps: [
          { cond: p => p.x > 560 && door.x > 400, act: () => { door.x = 40; } },
          { cond: p => door.x === 40 && p.x < 400, act: () => { crumb.solid = false; crumb.fall = true; crumb.vy = 0; } },
          { cond: p => door.x === 40 && p.x < 220, act: () => { pop.vis = true; pop.rise = 8; } }
        ]
      };
    },
    // Level 5: Brücke aus Blöcken, die nach dem Betreten wegbrechen
    () => {
      const blocks = [160, 260, 360, 460, 560].map(x => solid(x, 380, 100, 70));
      const pop = hazard(690, 364, 32, 16, { vis: false, kill: false, msg: 'Der Boden hat Zähne.' });
      return {
        title: 'Level 5',
        hint: 'Nicht stehen bleiben.',
        start: { x: 40, y: 350 },
        door: { x: 750, y: 340, w: 30, h: 40 },
        solids: [solid(0, 380, 160, 70), ...blocks, solid(660, 380, 140, 70)],
        hazards: [pop],
        traps: [
          ...blocks.map(b => ({ cond: p => p.ground === b, act: () => { b.ttl = 35; } })),
          { cond: p => p.x > 650, act: () => { pop.vis = true; pop.rise = 8; } }
        ]
      };
    },
    // Level 6: Boden, der fest aussieht, aber keiner ist
    () => ({
      title: 'Level 6',
      hint: 'Nicht alles, was fest aussieht, ist fest.',
      start: { x: 40, y: 350 },
      door: { x: 750, y: 340, w: 30, h: 40 },
      solids: [
        solid(0, 380, 200, 70), ghost(200, 380, 80, 70), solid(280, 380, 120, 70), ghost(400, 380, 80, 70),
        solid(480, 380, 120, 70), ghost(600, 380, 80, 70), solid(680, 380, 120, 70)
      ],
      hazards: [],
      traps: []
    }),
    // Level 7: Stacheln an der Decke fallen herunter, wenn man näher kommt
    () => {
      const spikes = [250, 400, 550].map(x => hazard(x, 0, 48, 24, { dir: 'down', msg: 'Der Himmel hat Zähne.' }));
      return {
        title: 'Level 7',
        hint: 'Schau nach oben.',
        start: { x: 40, y: 350 },
        door: { x: 745, y: 340, w: 30, h: 40 },
        solids: [solid(0, 380, 800, 70)],
        hazards: spikes,
        traps: spikes.map(h => ({ cond: p => p.x > h.x - 80, act: () => { h.fall = true; h.vy = 0; h.stopY = 356; } }))
      };
    },
    // Level 8: Treppe nach oben, oben wird es gemein
    () => {
      const crumb = solid(580, 260, 80, 120);
      const ceil = hazard(450, 0, 48, 24, { dir: 'down', msg: 'Da oben hing doch etwas.' });
      return {
        title: 'Level 8',
        hint: 'Oben ist es auch nicht sicherer.',
        start: { x: 40, y: 350 },
        door: { x: 745, y: 220, w: 30, h: 40 },
        solids: [
          solid(0, 380, 580, 70), solid(660, 380, 140, 70),
          solid(160, 340, 80, 40), solid(240, 300, 80, 80), solid(320, 260, 80, 120),
          solid(400, 260, 180, 120), crumb, solid(660, 260, 140, 120)
        ],
        hazards: [ceil],
        traps: [
          { cond: p => p.x > 400, act: () => { ceil.fall = true; ceil.vy = 0; ceil.stopY = 236; } },
          { cond: p => p.x > 540, act: () => { crumb.solid = false; crumb.fall = true; crumb.vy = 0; } }
        ]
      };
    },
    // Level 9: Der Ausgang ist links, nicht rechts
    () => {
      const ceil = hazard(140, 0, 48, 24, { dir: 'down', msg: 'Auch links hängt etwas.' });
      const pop = hazard(90, 364, 32, 16, { vis: false, kill: false, msg: 'Der Boden hat Zähne.' });
      return {
        title: 'Level 9',
        hint: 'Rechts ist nicht immer richtig.',
        start: { x: 380, y: 350 },
        door: { x: 40, y: 340, w: 30, h: 40 },
        solids: [solid(0, 380, 800, 70)],
        hazards: [hazard(720, 340, 30, 40, { draw: 'door', msg: 'Die Tür war ein Fake.' }), ceil, pop],
        traps: [
          { cond: p => p.x < 300, act: () => { ceil.fall = true; ceil.vy = 0; ceil.stopY = 356; } },
          { cond: p => p.x < 200, act: () => { pop.vis = true; pop.rise = 8; } }
        ]
      };
    },
    // Level 10: Aufstieg über Plattformen nach links oben
    () => {
      const p2 = solid(460, 280, 80, 16), p3 = solid(320, 230, 80, 16);
      const pop = hazard(490, 264, 16, 16, { vis: false, kill: false, msg: 'Auch Plattformen haben Zähne.' });
      return {
        title: 'Level 10',
        hint: 'Hoch hinaus.',
        start: { x: 700, y: 350 },
        door: { x: 90, y: 90, w: 30, h: 40 },
        solids: [solid(0, 380, 800, 70), solid(600, 330, 80, 16), p2, p3, solid(180, 180, 80, 16), solid(60, 130, 80, 16)],
        hazards: [pop, hazard(190, 140, 30, 40, { draw: 'door', msg: 'Die Tür war ein Fake.' })],
        traps: [
          { cond: p => p.ground === p2, act: () => { pop.vis = true; pop.rise = 8; } },
          { cond: p => p.ground === p3, act: () => { p3.ttl = 14; } }
        ]
      };
    },
    // Level 11: Unsichtbare Trittsteine über dem Abgrund
    () => {
      const stones = [[190, 340], [310, 300], [430, 260], [550, 300]].map(([x, y]) => solid(x, y, 60, 16, { vis: false }));
      return {
        title: 'Level 11',
        hint: 'Vertraue dem Leeren.',
        start: { x: 40, y: 350 },
        door: { x: 745, y: 340, w: 30, h: 40 },
        solids: [solid(0, 380, 120, 70), ...stones, solid(680, 380, 120, 70)],
        hazards: [],
        traps: stones.map(st => ({ cond: p => Math.abs(p.x + 10 - (st.x + 30)) < 110, act: () => { st.vis = true; } }))
      };
    },
    // Level 12: Alles zusammen
    () => {
      const blocks = [160, 240, 320].map(x => solid(x, 380, 80, 70));
      const ceil = hazard(500, 0, 48, 24, { dir: 'down', msg: 'Da oben hing doch etwas.' });
      const pop = hazard(690, 364, 32, 16, { vis: false, kill: false, msg: 'Der Boden hat Zähne.' });
      return {
        title: 'Level 12',
        hint: 'Alles zusammen.',
        start: { x: 40, y: 350 },
        door: { x: 755, y: 340, w: 30, h: 40 },
        solids: [solid(0, 380, 160, 70), ...blocks, ghost(400, 380, 80, 70), solid(480, 380, 120, 70), solid(600, 380, 200, 70)],
        hazards: [ceil, hazard(620, 340, 30, 40, { draw: 'door', msg: 'Die Tür war ein Fake.' }), pop],
        traps: [
          ...blocks.map(b => ({ cond: p => p.ground === b, act: () => { b.ttl = 34; } })),
          { cond: p => p.x > 470, act: () => { ceil.fall = true; ceil.vy = 0; ceil.stopY = 356; } },
          { cond: p => p.x > 650, act: () => { pop.vis = true; pop.rise = 8; } }
        ]
      };
    },
    // Level 13: Sägen
    () => ({
      title: 'Level 13', hint: 'Spring im richtigen Moment.',
      start: { x: 40, y: 350 }, door: { x: 745, y: 340, w: 30, h: 40 },
      solids: [solid(0, 380, 800, 70)],
      hazards: [saw(200, 360, 2), saw(480, 620, -2.6)],
      traps: []
    }),
    // Level 14: Pressen
    () => ({
      title: 'Level 14', hint: 'Warten lohnt sich.',
      start: { x: 40, y: 350 }, door: { x: 745, y: 340, w: 30, h: 40 },
      solids: [solid(0, 380, 800, 70)],
      hazards: [press(220, 0), press(420, 80), press(600, 40)],
      traps: []
    }),
    // Level 15: Grube, Säge und Presse
    () => ({
      title: 'Level 15', hint: 'Das grosse Finale.',
      start: { x: 40, y: 350 }, door: { x: 745, y: 340, w: 30, h: 40 },
      solids: [solid(0, 380, 300, 70), solid(380, 380, 420, 70)],
      hazards: [saw(130, 220, 1.8), saw(440, 540, 2.4), press(620, 30)],
      traps: []
    }),
    // Level 16: Sägeinseln über dem Abgrund
    () => ({
      title: 'Level 16',
      start: { x: 40, y: 350 }, door: { x: 745, y: 340, w: 30, h: 40 },
      solids: [solid(0, 380, 160, 70), solid(240, 380, 200, 70), solid(520, 380, 280, 70)],
      hazards: [saw(250, 398, 2), saw(560, 660, -2.4)],
      traps: []
    }),
    // Level 17: Fallende Stacheln und eine Säge
    () => {
      const spikes = [250, 550].map(x => hazard(x, 0, 48, 24, { dir: 'down', msg: 'Der Himmel hat Zähne.' }));
      return {
        title: 'Level 17',
        start: { x: 40, y: 350 }, door: { x: 745, y: 340, w: 30, h: 40 },
        solids: [solid(0, 380, 800, 70)],
        hazards: [...spikes, saw(340, 460, 2.2)],
        traps: spikes.map(h => ({ cond: p => p.x > h.x - 80, act: () => { h.fall = true; h.vy = 0; h.stopY = 356; } }))
      };
    },
    // Level 18: Bröckelnder Aufstieg
    () => {
      const steps = [[200, 330], [330, 280], [460, 230], [590, 180]].map(([x, y]) => solid(x, y, 70, 16));
      return {
        title: 'Level 18',
        start: { x: 40, y: 350 }, door: { x: 750, y: 140, w: 30, h: 40 },
        solids: [solid(0, 380, 140, 70), ...steps, solid(720, 180, 80, 16)],
        hazards: [],
        traps: steps.map(b => ({ cond: p => p.ground === b, act: () => { b.ttl = 30; } }))
      };
    },
    // Level 19: Scheinboden und Pressen
    () => ({
      title: 'Level 19',
      start: { x: 40, y: 350 }, door: { x: 745, y: 340, w: 30, h: 40 },
      solids: [solid(0, 380, 240, 70), ghost(240, 380, 60, 70), solid(300, 380, 500, 70)],
      hazards: [press(400, 0), press(580, 60)],
      traps: []
    }),
    // Level 20: Finale
    () => {
      const blocks = [200, 280].map(x => solid(x, 380, 80, 70));
      const ceil = hazard(660, 0, 48, 24, { dir: 'down', msg: 'Kurz vor dem Ziel.' });
      return {
        title: 'Level 20',
        start: { x: 40, y: 350 }, door: { x: 750, y: 340, w: 30, h: 40 },
        solids: [solid(0, 380, 200, 70), ...blocks, solid(360, 380, 440, 70)],
        hazards: [saw(400, 480, 2), press(560, 30), ceil],
        traps: [
          ...blocks.map(b => ({ cond: p => p.ground === b, act: () => { b.ttl = 34; } })),
          { cond: p => p.x > 580, act: () => { ceil.fall = true; ceil.vy = 0; ceil.stopY = 356; } }
        ]
      };
    }
  ];

  // Wer alle früheren Level geschafft hat, macht bei den neuen weiter
  if (save.finished && save.finished !== levels.length) {
    save.unlocked = 15; save.finished = false; store();
  }

  // ---------- Zustand ----------
  let levelIndex = 0, L, player, particles = [], deaths = save.deaths, deadTimer = 0, finished = false, menuOpen = true;

  const $ = id => document.getElementById(id);
  const toast = $('toast');
  let toastTimer;
  function say(text) {
    toast.textContent = text;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 1800);
  }

  function load(i) {
    levelIndex = i;
    if (i > save.unlocked) { save.unlocked = i; store(); }
    L = levels[i]();
    L.traps.forEach(t => { t.fired = false; });
    player = { x: L.start.x, y: L.start.y, w: 20, h: 28, vx: 0, vy: 0, ground: null, dead: false, face: 1, landT: 0 };
    particles = [];
    dust = [];
    deadTimer = 0;
    $('level').textContent = L.title;
  }

  function die(msg) {
    if (player.dead) return;
    player.dead = true;
    deaths++;
    $('deaths').textContent = 'Tode: ' + deaths;
    deadTimer = 50;
    save.deaths = deaths; store();
    sfx.die();
    for (let i = 0; i < 24; i++) {
      const a = Math.random() * Math.PI * 2, s = 1 + Math.random() * 4;
      particles.push({ x: player.x + 10, y: player.y + 14, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 2, l: 40 + Math.random() * 20 });
    }
    say(msg || 'Aua.');
  }

  const overlap = (a, b, inset = 0) =>
    a.x + inset < b.x + b.w && a.x + a.w - inset > b.x && a.y + inset < b.y + b.h && a.y + a.h - inset > b.y;

  // Randblöcke gehen auf breiten Bildschirmen bis zum Rand weiter, auch beim Draufstehen
  function wide(s) {
    if (s.x > 0 && s.x + s.w < W) return s;
    const x0 = s.x <= 0 ? -view.lox - 8 : s.x;
    const x1 = s.x + s.w >= W ? view.lw - view.lox + 8 : s.x + s.w;
    return { ...s, x: x0, w: x1 - x0 };
  }

  // ---------- Update ----------
  function update() {
    if (menuOpen) return;
    tick++;
    // Partikel laufen immer weiter
    particles.forEach(p => { p.x += p.vx; p.y += p.vy; p.vy += 0.25; p.l--; });
    particles = particles.filter(p => p.l > 0);
    dust.forEach(d => { d.x += d.vx; d.y += d.vy; d.l--; });
    dust = dust.filter(d => d.l > 0);

    updateEntities();

    if (player.dead) {
      if (--deadTimer <= 0) load(levelIndex);
      return;
    }
    if (finished) return;

    const p = player;
    p.vx = 0;
    if (left()) { p.vx = -SPEED; p.face = -1; }
    if (right()) { p.vx = SPEED; p.face = 1; }
    if (jump() && p.ground) { p.vy = -JUMP; p.ground = null; puff(5, p.x + p.w / 2, p.y + p.h); sfx.jump(); }
    if (!jump() && p.vy < -4) p.vy = -4; // kurzer Tipp = kleiner Sprung

    // Horizontal
    p.x += p.vx;
    p.x = Math.max(-view.lox, Math.min(view.lw - view.lox - p.w, p.x));
    for (const s of L.solids.map(wide)) {
      if (s.solid && overlap(p, s)) p.x = p.vx > 0 ? s.x - p.w : s.x + s.w;
    }

    // Vertikal
    p.vy += GRAVITY;
    p.y += p.vy;
    const wasGround = !!p.ground, preVy = p.vy;
    p.ground = null;
    for (const real of L.solids) {
      const s = wide(real);
      if (s.solid && overlap(p, s)) {
        if (p.vy > 0) { p.y = s.y - p.h; p.ground = real; }
        else p.y = s.y + s.h;
        p.vy = 0;
      }
    }
    if (p.ground && !wasGround && preVy > 3) { p.landT = 8; puff(7, p.x + p.w / 2, p.y + p.h); }
    if (p.landT > 0) p.landT--;
    if (p.ground && p.vx !== 0 && tick % 8 === 0) puff(1, p.x + p.w / 2 - p.face * 8, p.y + p.h, -p.face);
    if (p.y > H + 20) return die('Runter ging es schnell.');

    // Fallen
    L.traps.forEach(t => {
      if (!t.fired && t.cond(p)) { t.fired = true; t.act(); sfx.trap(); }
    });

    // Gefahren
    for (const h of L.hazards) {
      if (h.kill && overlap(p, h, 4)) return die(h.msg);
    }

    // Ausgang
    if (overlap(p, L.door, 4)) next();
  }

  function updateEntities() {
    for (const e of [...L.solids, ...L.hazards]) {
      if (e.v) {
        e.x += e.v;
        if (e.x <= e.x1 || e.x >= e.x2) e.v = -e.v;
      }
      if (e.draw === 'press') {
        // 60 Ticks oben, 8 runter, 22 unten, 30 hoch
        const t = e.t++ % 120;
        e.y = t < 60 ? -60 : t < 68 ? -60 + (t - 59) * 30 : t < 90 ? 180 : 180 - (t - 89) * 8;
        if (t === 67) sfx.slam();
      }
      if (e.rise > 0) { e.rise--; e.kill = e.rise <= 2; }
      if (e.ttl > 0 && --e.ttl === 0) { e.solid = false; e.fall = true; e.vy = 0; }
      if (e.fall) {
        e.vy += 0.8;
        e.y += e.vy;
        if (e.stopY !== undefined && e.y >= e.stopY) { e.y = e.stopY; e.fall = false; }
        if (e.y > H + 60) { e.fall = false; e.vis = false; e.kill = false; }
      }
    }
  }

  function next() {
    sfx.door();
    if (levelIndex + 1 < levels.length) {
      say('Geschafft. Das nächste wird nicht netter.');
      load(levelIndex + 1);
    } else {
      finished = true;
      save.finished = levels.length; store();
      $('winText').textContent = 'Du hast alle Level mit ' + deaths + ' Toden überlebt.';
      $('win').hidden = false;
    }
  }

  $('again').addEventListener('click', () => {
    finished = false;
    deaths = 0;
    save.deaths = 0; store();
    $('deaths').textContent = 'Tode: 0';
    $('win').hidden = true;
    load(0);
  });

  // ---------- Menü ----------
  function closeConfirm() {
    $('confirm').hidden = true;
    $('menu').inert = false;
  }
  function openMenu() {
    menuOpen = true;
    for (const k in keys) keys[k] = false;
    fingers.clear(); syncTouch();
    $('win').hidden = true;
    closeConfirm();
    const done = save.finished ? levels.length : save.unlocked;
    $('play').textContent = save.unlocked ? 'Weiter: Level ' + (save.unlocked + 1) : 'Start';
    $('statLevel').textContent = 'Geschafft: ' + done + '/' + levels.length;
    $('statDeaths').textContent = 'Tode: ' + deaths;
    $('barFill').style.width = (done / levels.length * 100) + '%';
    $('levels').replaceChildren(...levels.map((_, i) => {
      const b = document.createElement('button');
      const locked = i > save.unlocked;
      b.type = 'button';
      b.className = locked ? 'locked' : i < done ? 'done' : 'current';
      b.textContent = locked ? '' : i + 1;
      b.setAttribute('aria-label', 'Level ' + (i + 1) + (locked ? ', gesperrt' : ''));
      b.setAttribute('aria-disabled', locked);
      b.addEventListener('click', () => { if (!locked) startLevel(i); });
      return b;
    }));
    $('menu').hidden = false;
    fitMenu();
    $('play').focus({ preventScroll: true });
  }
  // Pfeiltasten wandern durch das Menü (5 Level pro Reihe)
  addEventListener('keydown', e => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -5, ArrowDown: 5 }[e.code];
    if (!menuOpen || !step) return;
    e.preventDefault();
    if (!$('confirm').hidden) return $(document.activeElement === $('cancel') ? 'confirmYes' : 'cancel').focus();
    const all = [$('play'), ...$('levels').children, $('sound'), $('reset')];
    const at = Math.max(0, all.indexOf(document.activeElement));
    all[Math.max(0, Math.min(all.length - 1, at === 0 ? (step > 0 ? 1 : 0) : at + step))].focus();
  });
  $('reset').addEventListener('click', () => {
    $('confirm').hidden = false;
    $('menu').inert = true;
    $('cancel').focus();
  });
  $('cancel').addEventListener('click', () => { closeConfirm(); $('reset').focus(); });
  $('confirmYes').addEventListener('click', () => {
    save.unlocked = 0; save.deaths = 0; save.finished = false; deaths = 0; store();
    $('deaths').textContent = 'Tode: 0';
    load(0);
    openMenu();
  });
  // Menü wird so vergrössert oder verkleinert, dass es immer ganz sichtbar ist
  function fitMenu() {
    if ($('menu').hidden) return;
    const box = document.querySelector('.menu-box');
    box.style.zoom = 1;
    box.style.zoom = Math.min(1.5, (innerWidth - 24) / (box.offsetWidth + 12), (innerHeight - 24) / (box.offsetHeight + 12));
  }
  addEventListener('resize', fitMenu);
  if (document.fonts) document.fonts.ready.then(fitMenu);
  function startLevel(i) {
    if (document.activeElement) document.activeElement.blur();
    menuOpen = false;
    finished = false;
    $('menu').hidden = true;
    load(i);
  }
  const soundLabel = () => { $('sound').textContent = 'Sound: ' + (save.sound ? 'an' : 'aus'); };
  $('play').addEventListener('click', () => startLevel(Math.min(save.unlocked, levels.length - 1)));
  $('menuBtn').addEventListener('click', e => { e.currentTarget.blur(); openMenu(); });
  $('sound').addEventListener('click', e => { save.sound = !save.sound; store(); soundLabel(); e.currentTarget.blur(); });

  // ---------- Zeichnen (flacher Pixel-Look: Gelb, Orangerot, Schwarz) ----------
  const COL = { yellow: '#f6d90b', faint: '#e8c400', red: '#d9532a', black: '#000' };
  const hash = n => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };

  // Ansicht: Spielwelt (800x450) wird zentriert und skaliert, der Rest des Bildschirms ist gelb
  const view = { scale: 1, lw: W, lh: H, lox: 0, loy: 0 };
  function resize() {
    const dpr = window.devicePixelRatio || 1;
    cv.width = Math.round((cv.clientWidth || innerWidth) * dpr);
    cv.height = Math.round((cv.clientHeight || innerHeight) * dpr);
    // Auf Touchgeräten bleibt unten Platz für die Knöpfe, damit sie die Figur nicht verdecken
    const touchMode = matchMedia('(hover: none)').matches;
    const reserve = touchMode ? 100 * dpr : 0;
    const floor = touchMode ? 390 : H;
    view.scale = Math.min(cv.width / W, (cv.height - reserve) / floor);
    view.lw = Math.ceil(cv.width / view.scale);
    view.lh = Math.ceil(cv.height / view.scale);
    view.lox = Math.floor((view.lw - W) / 2);
    view.loy = Math.floor((view.lh - H) / 2);
    if (touchMode) view.loy = Math.max(0, Math.min(view.loy, Math.floor((cv.height - reserve) / view.scale - floor)));
    off.width = view.lw;
    off.height = view.lh;
  }
  addEventListener('resize', resize);
  if (window.ResizeObserver) new ResizeObserver(resize).observe(cv);

  // Zoomen sperren (iOS beachtet die Angabe im Viewport nicht)
  const block = e => e.preventDefault();
  ['gesturestart', 'gesturechange', 'dblclick'].forEach(ev => document.addEventListener(ev, block, { passive: false }));
  document.addEventListener('touchmove', e => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
  addEventListener('wheel', e => { if (e.ctrlKey) e.preventDefault(); }, { passive: false });

  function blockRect(s) {
    const x0 = s.x <= 0 ? -view.lox - 8 : Math.round(s.x);
    const x1 = s.x + s.w >= W ? view.lw - view.lox + 8 : Math.round(s.x + s.w);
    const y0 = Math.round(s.y);
    const y1 = s.y + s.h >= H ? view.lh - view.loy + 8 : Math.round(s.y + s.h);
    return { x0, x1, y0, y1 };
  }

  // Mauerwerk. Das Muster hängt an der Spielwelt, nicht am einzelnen Block:
  // So verraten sich Fallen und Scheinböden nicht durch Nahtstellen.
  function drawBlock(s) {
    const { x0, x1, y0, y1 } = blockRect(s);
    if (s.oy === undefined) s.oy = s.y;
    const off = Math.round(s.y - s.oy); // Muster fällt mit dem Block
    ctx.save();
    ctx.beginPath(); ctx.rect(x0, y0, x1 - x0, y1 - y0); ctx.clip();
    ctx.fillStyle = COL.red;
    ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    for (let row = Math.floor((y0 - off) / 20); row * 20 + off < y1; row++) {
      const y = row * 20 + off, shift = row % 2 ? 20 : 0;
      for (let col = Math.floor((x0 - shift) / 40); col * 40 + shift < x1; col++) {
        const x = col * 40 + shift, r = hash(col * 13 + row * 57);
        ctx.fillStyle = '#c34822';
        ctx.fillRect(x, y + 16, 40, 4);
        ctx.fillRect(x + 36, y, 4, 16);
        if (r > 0.75) ctx.fillRect(x + 8 + Math.floor(r * 4) * 4, y + 4, 8, 4);
      }
    }
    ctx.restore();
  }

  // Schwarze Oberkante, nur dort, wo kein anderer Block direkt darüber liegt
  function drawCap(s) {
    const { x0, x1, y0 } = blockRect(s);
    for (let x = x0; x < x1; x += 4) {
      const covered = L.solids.some(o => o !== s && o.vis && x + 2 >= o.x && x + 2 < o.x + o.w && y0 - 1 >= o.y && y0 - 1 < o.y + o.h);
      if (covered) continue;
      const w = Math.min(4, x1 - x);
      ctx.fillStyle = COL.black;
      ctx.fillRect(x, y0, w, 4);
      ctx.fillStyle = '#a73a18';
      ctx.fillRect(x, y0 + 4, w, hash(Math.floor(x / 8)) > 0.6 ? 8 : 4);
    }
  }

  // Tür: schlichter schwarzer Block mit leicht abgerundeter Oberkante und gelbem Knauf.
  // Die falsche Tür aus Level 2 wird genauso gezeichnet.
  function drawDoor(d) {
    const x = Math.round(d.x), y = Math.round(d.y), w = d.w, h = d.h;
    const arch = (color, i) => {
      ctx.fillStyle = color;
      ctx.fillRect(x + i, y + i + 4, w - 2 * i, h - i - 4);
      ctx.fillRect(x + i + 4, y + i, w - 2 * i - 8, 4);
    };
    arch(COL.black, -4);              // Rahmen
    arch('#a73a18', 0);               // Türblatt
    ctx.fillStyle = COL.black;
    ctx.fillRect(x + 9, y + 6, 2, h - 6);
    ctx.fillRect(x + 19, y + 6, 2, h - 6);
    ctx.fillStyle = COL.yellow;
    ctx.fillRect(x + w - 8, y + Math.round(h / 2), 4, 6);
  }

  // Stacheln: feine Pixeltreppe mit dunkler rechter Hälfte (wirkt wie ein Kristall).
  // Fallen-Stacheln fahren sichtbar aus dem Boden (h.rise zählt von 8 auf 0).
  function drawSpikes(h) {
    const n = Math.max(1, Math.round(h.w / 16)), sw = h.w / n, rows = Math.max(2, Math.round(h.h / 2));
    const hy = Math.round(h.y), down = h.dir === 'down';
    ctx.save();
    if (h.rise > 0) {
      ctx.beginPath(); ctx.rect(Math.round(h.x), hy, Math.round(h.w), h.h); ctx.clip();
      ctx.translate(0, Math.round(h.rise / 8 * h.h / 2) * 2);
    }
    for (let i = 0; i < n; i++) {
      const cx = Math.round(h.x + i * sw + sw / 2);
      for (let r = 0; r < rows; r++) {
        const w = Math.max(2, Math.round((r + 1) / rows * sw / 2) * 2);
        const y = down ? hy + h.h - (r + 1) * 2 : hy + r * 2 + (h.h - rows * 2);
        ctx.fillStyle = COL.red;
        ctx.fillRect(cx - w / 2, y, w / 2, 2);
        ctx.fillStyle = '#a73a18';
        ctx.fillRect(cx, y, w / 2, 2);
      }
    }
    ctx.restore();
  }

  function drawSaw(h) {
    const cx = Math.round(h.x + 16), cy = Math.round(h.y + 16), turn = tick * 0.15 * Math.sign(h.v);
    ctx.fillStyle = COL.black;
    for (let y = -12; y < 12; y += 2) {
      const w = Math.round(Math.sqrt(144 - (y + 1) * (y + 1)) / 2) * 2;
      ctx.fillRect(cx - w, cy + y, w * 2, 2);
    }
    for (let i = 0; i < 8; i++) {
      const a = turn + i * Math.PI / 4;
      ctx.fillRect(Math.round(cx + Math.cos(a) * 14) - 3, Math.round(cy + Math.sin(a) * 14) - 3, 6, 6);
    }
    ctx.fillStyle = COL.yellow;
    ctx.fillRect(cx - 2, cy - 2, 4, 4);
  }

  function drawPress(h) {
    const x = Math.round(h.x), bottom = Math.round(h.y + h.h), top = -view.loy - 8;
    ctx.fillStyle = COL.black;
    ctx.fillRect(x + 24, top, 16, bottom - 32 - top);
    ctx.fillRect(x, bottom - 32, h.w, 24);
    for (let i = 0; i < h.w; i += 16) {
      ctx.fillRect(x + i + 2, bottom - 8, 12, 4);
      ctx.fillRect(x + i + 6, bottom - 4, 4, 4);
    }
    ctx.fillStyle = '#a73a18';
    ctx.fillRect(x + 4, bottom - 28, h.w - 8, 6);
  }

  // Pixel-Männchen: 10x14 Raster, jedes Feld 2x2 Pixel (= 20x28 Hitbox). eye = [Spalte, Zeile] für Blick nach rechts.
  const RUN_HEAD = ['....XXXX..', '....XXXX..', '....XXXX..', '...XXXXXX.', '..XXXXXXX.', '..XXXXXXX.'];
  const RUN_HIP = ['...XXXXXX.', '...XXXXX..'];
  const runFrame = (arms, legs) => ({ rows: [...RUN_HEAD, ...arms, ...RUN_HIP, ...legs], eye: [7, 1] });
  const SPRITES = {
    stand: { eye: [6, 1], rows: ['...XXXX...', '...XXXX...', '...XXXX...', '..XXXXXX..', '.XXXXXXXX.', '.XXXXXXXX.', 'XX.XXXX.XX', 'XX.XXXX.XX', '...XXXX...', '...XXXX...', '..XXXXXX..', '..XX..XX..', '..XX..XX..', '.XXX..XXX.'] },
    run: [
      runFrame(['XX.XXXXX..', 'X..XXXXX..'], ['..XXX.XXX.', '.XXX...XXX', 'XX......XX', 'X.......XX']),
      runFrame(['.XXXXXXXX.', '..XXXXXX..'], ['...XXXXX..', '..XXX.XX..', '..XX..XXX.', '.XX....XX.']),
      runFrame(['..XXXXXXXX', '..XXXXX..X'], ['..XX..XXXX', '.XX...XX..', '.XX..XXX..', '.XX..XX...']),
      runFrame(['.XXXXXXXX.', '..XXXXXX..'], ['...XXXXX..', '..XX.XXX..', '..XXX..XX.', '.XX....XX.'])
    ],
    up:   { eye: [6, 1], rows: ['...XXXX...', '...XXXX...', '...XXXX...', 'X.XXXXXX.X', 'XXXXXXXXXX', '.XXXXXXXX.', '..XXXXXX..', '..XXXXXX..', '..XXXXXX..', '..XXXXXX..', '..XX..XX..', '..XX..XX..', '..XX..XX..', '..XX..XX..'] },
    apex: { eye: [6, 1], rows: ['...XXXX...', '...XXXX...', '...XXXX...', '.XXXXXXXX.', 'XXXXXXXXXX', 'X.XXXXXX.X', '..XXXXXX..', '..XXXXXX..', '..XXXXXX..', '.XXXXXXXX.', '.XXXXXXXX.', 'XXX....XXX', 'XX......XX', '..........'] },
    fall: { eye: [6, 1], rows: ['...XXXX...', '...XXXX...', '...XXXX...', '.XXXXXXXX.', 'XXXXXXXXXX', 'X.XXXXXX.X', '..XXXXXX..', '..XXXXXX..', '..XXXXXX..', '..XXXXXX..', '..XXXXXX..', '.XXX..XXX.', '.XX....XX.', 'XX......XX'] }
  };

  // Staubwölkchen beim Laufen, Abspringen und Landen
  let dust = [];
  function puff(n, x, y, dir) {
    for (let i = 0; i < n; i++) {
      dust.push({ x: x + (Math.random() - 0.5) * 10, y: y - 2, vx: (dir || (Math.random() - 0.5) * 2) * (0.4 + Math.random() * 0.8), vy: -0.2 - Math.random() * 0.7, l: 14 + Math.random() * 10 });
    }
  }

  function drawPlayer(p) {
    const moving = p.ground && p.vx !== 0;
    let spr, idleBob = false;
    if (!p.ground) spr = p.vy < -3 ? SPRITES.up : p.vy <= 3 ? SPRITES.apex : SPRITES.fall;
    else if (moving) spr = SPRITES.run[Math.floor(tick / 5) % 4];
    else { spr = SPRITES.stand; idleBob = Math.floor(tick / 30) % 2 === 1; }

    // Quetschen bei der Landung, Strecken in der Luft
    let sy = 1;
    if (p.landT > 0) sy = 1 - 0.2 * (p.landT / 8);
    else if (!p.ground) sy = 1 + Math.min(0.12, Math.abs(p.vy) * 0.01);
    const sx = 1 - (sy - 1) * 0.9;

    ctx.save();
    ctx.translate(Math.round(p.x + p.w / 2), Math.round(p.y + p.h));
    ctx.scale(sx, sy);
    const paint = (color, ox, oy) => {
      ctx.fillStyle = color;
      spr.rows.forEach((row, ry) => {
        const dy = idleBob && ry < 3 ? 2 : 0;
        for (let rx = 0; rx < 10; rx++) {
          const cx = p.face > 0 ? rx : 9 - rx;
          if (row[cx] === 'X') ctx.fillRect(-10 + rx * 2 + ox, -28 + ry * 2 + dy + oy, 2, 2);
        }
      });
    };
    [[-2, 0], [2, 0], [0, -2], [0, 2]].forEach(([ox, oy]) => paint('#c9a200', ox, oy));
    paint(COL.black, 0, 0);

    // gelbes Auge, blinzelt gelegentlich
    if (tick % 170 > 6) {
      const ex = p.face > 0 ? spr.eye[0] : 9 - spr.eye[0];
      ctx.fillStyle = COL.yellow;
      ctx.fillRect(-10 + ex * 2, -28 + spr.eye[1] * 2 + (idleBob ? 2 : 0), 2, 2);
    }
    ctx.restore();
  }

  function draw() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = COL.yellow;
    ctx.fillRect(0, 0, view.lw, view.lh);
    // kurzes Wackeln direkt nach dem Tod
    const shake = player.dead && deadTimer > 38 ? (deadTimer - 38) / 2 : 0;
    const jitter = () => Math.round((Math.random() - 0.5) * shake) * 2;
    ctx.setTransform(1, 0, 0, 1, view.lox + jitter(), view.loy + jitter());
    for (const s of L.solids) if (s.vis) drawBlock(s);
    for (const s of L.solids) if (s.vis) drawCap(s);
    drawDoor(L.door);
    for (const h of L.hazards) {
      if (!h.vis) continue;
      if (h.draw === 'door') drawDoor(h);
      else if (h.draw === 'saw') drawSaw(h);
      else if (h.draw === 'press') drawPress(h);
      else drawSpikes(h);
    }
    ctx.fillStyle = COL.red;
    dust.forEach(d => { const z = d.l > 8 ? 4 : 2; ctx.fillRect(Math.round(d.x / 2) * 2, Math.round(d.y / 2) * 2, z, z); });
    if (!player.dead) drawPlayer(player);
    ctx.fillStyle = COL.black;
    particles.forEach(p => ctx.fillRect(Math.round(p.x / 4) * 4, Math.round(p.y / 4) * 4, 4, 4));
    screen.imageSmoothingEnabled = false;
    screen.drawImage(off, 0, 0, view.lw, view.lh, 0, 0, cv.width, cv.height);
  }

  // ---------- Schleife mit festem 60-Hz-Schritt ----------
  let last = performance.now(), acc = 0;
  function frame(now) {
    acc += Math.min(100, now - last);
    last = now;
    while (acc >= 1000 / 60) { update(); acc -= 1000 / 60; }
    draw();
    requestAnimationFrame(frame);
  }

  resize();
  $('deaths').textContent = 'Tode: ' + deaths;
  soundLabel();
  load(Math.min(save.unlocked, levels.length - 1));
  openMenu();
  requestAnimationFrame(frame);
})();
