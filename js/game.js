// MecFight – game loop, combat resolution, input and screens.
'use strict';
{
  const cv = document.getElementById('game');
  const ctx = cv.getContext('2d');
  const $ = (id) => document.getElementById(id);
  let scale = 1;
  let bg = null;

  const G = {
    state: 'menu',
    player: null, enemy: null, pilot: null,
    shots: [], beams: [], particles: [], booms: [], floaters: [], msgs: [], pending: [],
    aim: { x: 900, y: 470 }, hover: null, shake: 0, time: 0, endT: -1, stats: null,
    sel: { chassis: 1, enemy: 'random', diff: 'normal' },

    msg(text, color) {
      this.msgs.push({ text, color: color || '#f3ebdf', life: 3.2 });
      if (this.msgs.length > 4) this.msgs.shift();
    },
    event(m, text, kind) {
      if (m === this.enemy) this.msg('יריב: ' + text, '#7fe0d2');
      else this.msg(text, kind === 'warn' ? '#f2a43a' : '#f3ebdf');
    },
    land(m, vy) {
      for (let i = 0; i < 10; i++) dust(m.x + rand(-40, 40) * m.s, GROUND_Y - 2);
      Sfx.land();
      if (m === this.player && vy > 800) this.shake = Math.max(this.shake, 4);
    },
    spawnShot(shooter, w, mx, my, ax, ay, spread) {
      const tgt = shooter === this.player ? this.enemy : this.player;
      const d = w.def;
      const off = () => {
        const a = Math.random() * TAU, r = spread * Math.sqrt(Math.random());
        return { x: ax + Math.cos(a) * r, y: ay + Math.sin(a) * r };
      };
      if (shooter === this.player) this.stats.shots += d.count || 1;

      if (d.type === 'beam') {
        const e = off();
        const hit = impact(tgt, e.x, e.y, d.dmg, shooter);
        let x2 = e.x, y2 = e.y;
        if (!hit) {
          const dx = e.x - mx, dy = e.y - my, L = Math.hypot(dx, dy) || 1;
          x2 = mx + dx / L * 1800; y2 = my + dy / L * 1800;
        }
        if (y2 > GROUND_Y) {
          const k = (GROUND_Y - my) / (y2 - my);
          x2 = mx + (x2 - mx) * k; y2 = GROUND_Y;
          dust(x2, y2); dust(x2, y2);
        }
        this.beams.push({ x1: mx, y1: my, x2, y2, life: 0.14, max: 0.14, color: d.color, width: d.width });
        if (d.dmg < 5) Sfx.pulse(); else Sfx.laser();
        return;
      }

      if (d.type === 'missile') {
        for (let i = 0; i < d.count; i++) {
          this.pending.push({
            t: i * 0.08,
            fn: () => {
              if (!shooter.alive) return;
              const e = off();
              const sx = mx + rand(-6, 6);
              const dist = Math.hypot(e.x - sx, e.y - my);
              this.shots.push({
                kind: 'missile', tgt, dmg: d.dmg, shooter, life: 5, done: false,
                p0: { x: sx, y: my }, p2: e,
                p1: { x: (sx + e.x) / 2 + rand(-60, 60), y: Math.min(my, e.y) - rand(140, 240) },
                t: 0, dur: dist / d.speed + 0.25, x: sx, y: my, vx: 0, vy: -1,
              });
              Sfx.missile();
            },
          });
        }
        return;
      }

      const e = off();
      const dx = e.x - mx, dy = e.y - my, L = Math.hypot(dx, dy) || 1;
      this.shots.push({
        kind: d.type, tgt, dmg: d.dmg, shooter, life: 3, done: false,
        x: mx, y: my, vx: dx / L * d.speed, vy: dy / L * d.speed, len: L, trav: 0,
      });
      if (d.type === 'shell') Sfx.cannon();
      else if (d.type === 'slug') Sfx.rail();
      else Sfx.mg();
    },
    onPartDestroyed(m, k) {
      const P = PARTS[k];
      const verb = P.f ? 'הושמדה' : 'הושמד';
      if (m === this.enemy) { this.msg(`${P.name} של היריב ${verb}!`, '#7fe0d2'); this.stats.partsKilled++; }
      else this.msg(`${P.name} שלך ${verb}!`, '#ff8a6a');
      const r = m.partRect(k);
      const c = rectCenter(r);
      if (k !== 'head' && k !== 'chest') {
        chunk(c.x, c.y, r.w, r.h * 0.6, m.pal.base, -m.facing);
      }
      for (let i = 0; i < 8; i++) chunk(c.x, c.y, rand(4, 10), rand(4, 10), i % 2 ? m.pal.dark : '#4c5357', 0);
      boom(c.x, c.y, 46);
      sparks(c.x, c.y, 24);
      Sfx.boom();
      this.shake = Math.max(this.shake, m === this.player ? 10 : 6);
    },
    onWeaponLost(m, w, withPart) {
      const c = rectCenter(m.weaponRect(w));
      boom(c.x, c.y, 26);
      for (let i = 0; i < 4; i++) chunk(c.x, c.y, rand(4, 8), rand(3, 6), '#4c5357', 0);
      if (withPart) return;
      if (m === this.enemy) { this.msg(`${w.def.name} של היריב הושמד!`, '#7fe0d2'); this.stats.weaponsKilled++; }
      else this.msg(`${w.def.name} שלך הושמד!`, '#ff8a6a');
      Sfx.boom();
    },
    onKill(m) {
      const won = m === this.enemy;
      this.msg(won ? 'היריב הושמד!' : 'הרובוט שלך הושמד!', won ? '#7fe0d2' : '#ff8a6a');
      for (let i = 0; i < 7; i++) {
        this.pending.push({
          t: i * 0.22,
          fn: () => {
            const c = m.center();
            boom(c.x + rand(-40, 40) * m.s, c.y + rand(-60, 50) * m.s, rand(40, 80));
            sparks(c.x, c.y, 14);
            Sfx.boom();
            this.shake = Math.max(this.shake, 8);
          },
        });
      }
      m.vx = -m.facing * 60;
      this.endT = 2.8;
    },
  };
  window.MecFight = G; // handy for debugging in the console

  // ---------- effects ----------
  function addP(p) { if (G.particles.length < 700) G.particles.push(p); }
  function sparks(x, y, n) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, s = rand(80, 420);
      addP({ type: 'spark', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 100, grav: 900, life: rand(0.2, 0.6), max: 0.6, size: rand(2, 4), color: Math.random() < 0.5 ? '#ffe08a' : '#ff9a4a' });
    }
  }
  function smoke(x, y, size, c) {
    addP({ type: 'smoke', x, y, vx: rand(-15, 15), vy: rand(-60, -30), grav: -10, life: rand(1, 1.8), max: 1.8, size: size || rand(6, 12), c: c || '60,52,50' });
  }
  function dust(x, y) {
    addP({ type: 'dust', x, y, vx: rand(-90, 90), vy: rand(-60, -10), grav: 60, life: rand(0.5, 1), max: 1, size: rand(5, 10) });
  }
  function chunk(x, y, w, h, color, dir) {
    addP({ type: 'chunk', x, y, w, h, color, vx: (dir || (Math.random() < 0.5 ? -1 : 1)) * rand(60, 240), vy: -rand(200, 460), grav: 1400, rot: 0, vr: rand(-8, 8), life: 7, max: 7, ground: GROUND_Y - Math.min(w, h) / 2 });
  }
  function boom(x, y, r) { G.booms.push({ x, y, r, life: 0.45, max: 0.45 }); smoke(x, y, r * 0.3); smoke(x, y, r * 0.25); }

  function impact(tgt, x, y, dmg, shooter) {
    if (!tgt.alive) return false;
    const h = tgt.hitTest(x, y);
    if (!h) return false;
    if (h.w) tgt.damageWeapon(h.w, dmg, G);
    else tgt.damagePart(h.k, dmg, G);
    sparks(x, y, Math.round(3 + dmg * 1.4));
    if (dmg >= 6) boom(x, y, 12 + dmg * 1.6);
    G.floaters.push({
      text: dmg < 1 ? dmg.toFixed(1) : String(Math.round(dmg)), x: x + rand(-6, 6), y: y - 12, vy: -50, life: 0.9,
      size: 14 + Math.min(10, dmg), color: tgt === G.player ? '#ff8a6a' : '#fff4cf',
    });
    Sfx.hit();
    if (tgt === G.player) { G.shake = Math.max(G.shake, 2 + dmg * 0.4); G.stats.taken += dmg; }
    if (shooter === G.player) { G.stats.hits++; G.stats.dealt += dmg; }
    return true;
  }

  function updateShots(dt) {
    for (let i = G.shots.length - 1; i >= 0; i--) {
      const p = G.shots[i];
      p.life -= dt;
      let remove = false;
      if (p.kind === 'missile' && !p.done) {
        p.t += dt / p.dur;
        const t = Math.min(1, p.t), u = 1 - t;
        const nx = u * u * p.p0.x + 2 * u * t * p.p1.x + t * t * p.p2.x;
        const ny = u * u * p.p0.y + 2 * u * t * p.p1.y + t * t * p.p2.y;
        p.vx = (nx - p.x) / dt; p.vy = (ny - p.y) / dt;
        p.x = nx; p.y = ny;
        if (Math.random() < 0.7) smoke(p.x, p.y, rand(3, 6), '170,160,150');
        if (p.t >= 1) {
          p.done = true;
          if (impact(p.tgt, p.x, p.y, p.dmg, p.shooter)) remove = true;
        }
      } else if (!p.done) {
        const step = Math.hypot(p.vx, p.vy) * dt;
        if (p.trav + step >= p.len) {
          const k = (p.len - p.trav) / step;
          p.x += p.vx * dt * k; p.y += p.vy * dt * k;
          p.done = true;
          if (impact(p.tgt, p.x, p.y, p.dmg, p.shooter)) remove = true;
        } else {
          p.x += p.vx * dt; p.y += p.vy * dt; p.trav += step;
        }
      } else {
        p.x += p.vx * dt; p.y += p.vy * dt;
        if (p.kind === 'missile' && Math.random() < 0.7) smoke(p.x, p.y, rand(3, 6), '170,160,150');
      }
      if (!remove && p.y >= GROUND_Y) {
        for (let j = 0; j < 4; j++) dust(p.x, GROUND_Y - 2);
        if (p.kind === 'shell' || p.kind === 'missile' || p.kind === 'slug') boom(p.x, GROUND_Y - 6, 16);
        remove = true;
      }
      if (p.x < -60 || p.x > VIEW_W + 60 || p.y < -300 || p.life <= 0) remove = true;
      if (remove) G.shots.splice(i, 1);
    }
  }

  function updateFx(dt) {
    for (const p of G.particles) {
      p.vy += p.grav * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.life -= dt;
      if (p.type === 'chunk') {
        p.rot += p.vr * dt;
        if (p.y > p.ground) { p.y = p.ground; p.vy *= -0.3; p.vx *= 0.6; p.vr *= 0.5; }
      } else if (p.type === 'spark' && p.y > GROUND_Y) { p.y = GROUND_Y; p.vy *= -0.4; p.vx *= 0.7; }
    }
    G.particles = G.particles.filter((p) => p.life > 0);
    for (const b of G.beams) b.life -= dt;
    G.beams = G.beams.filter((b) => b.life > 0);
    for (const b of G.booms) b.life -= dt;
    G.booms = G.booms.filter((b) => b.life > 0);
    for (const f of G.floaters) { f.y += f.vy * dt; f.life -= dt; }
    G.floaters = G.floaters.filter((f) => f.life > 0);
    for (const m of G.msgs) m.life -= dt;
    G.msgs = G.msgs.filter((m) => m.life > 0);
    for (const e of G.pending) e.t -= dt;
    const due = G.pending.filter((e) => e.t <= 0);
    G.pending = G.pending.filter((e) => e.t > 0);
    due.forEach((e) => e.fn());
    G.shake = Math.max(0, G.shake - dt * 30);
  }

  // Damaged parts smoke, ripped-off limbs spark.
  function mechSmoke(m, dt) {
    if (!m.alive) {
      const c = m.center();
      if (Math.random() < 14 * dt) smoke(c.x + rand(-20, 20), c.y, rand(10, 18), '40,34,32');
      return;
    }
    for (const k of PART_KEYS) {
      const p = m.parts[k];
      const rate = !p.alive ? 5 : p.hp / p.max < 0.35 ? 2.5 : 0;
      if (rate && Math.random() < rate * dt) {
        const r = m.partRect(k);
        smoke(r.x + r.w / 2, p.alive ? r.y + r.h * 0.3 : r.y + 4);
      }
      if (!p.alive && Math.random() < 2.5 * dt) {
        const r = m.partRect(k);
        sparks(r.x + r.w / 2, r.y + 8, 3);
      }
    }
  }

  function separate() {
    const a = G.player, b = G.enemy;
    if (Math.abs(a.y - b.y) > 120) return;
    const min = 50 * a.s + 50 * b.s;
    const dx = b.x - a.x;
    if (Math.abs(dx) >= min) return;
    const sgn = dx >= 0 ? 1 : -1;
    const push = (min - Math.abs(dx)) / 2;
    a.x = clamp(a.x - sgn * push, 70, VIEW_W - 70);
    b.x = clamp(b.x + sgn * push, 70, VIEW_W - 70);
  }

  // ---------- input ----------
  const keys = {};
  const touch = { left: false, right: false, jet: false, fire: false, weapon: [] };
  let mouseDown = false;

  function toWorld(e) {
    const r = cv.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width * VIEW_W, y: (e.clientY - r.top) / r.height * VIEW_H };
  }
  cv.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse' || e.pointerType === 'pen' || e.buttons) G.aim = toWorld(e);
  });
  cv.addEventListener('pointerdown', (e) => {
    G.aim = toWorld(e);
    if (e.pointerType === 'touch') { showTouch(); return; }
    if (e.button === 0) mouseDown = true;
  });
  window.addEventListener('pointerup', () => { mouseDown = false; });
  cv.addEventListener('contextmenu', (e) => e.preventDefault());

  window.addEventListener('keydown', (e) => {
    if (G.state === 'play' && ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    if (e.repeat) return;
    keys[e.code] = true;
    if (e.code === 'KeyP' || e.code === 'Escape') togglePause();
    if (e.code === 'KeyM') toggleSound();
    if (e.code === 'Enter' && G.state === 'menu') startMatch();
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });
  window.addEventListener('blur', () => {
    for (const k in keys) keys[k] = false;
    mouseDown = false;
    if (G.state === 'play') togglePause();
  });

  function playerInput() {
    let move = 0;
    if (keys.KeyA || keys.ArrowLeft || touch.left) move -= 1;
    if (keys.KeyD || keys.ArrowRight || touch.right) move += 1;
    return { move, jet: !!(keys.KeyW || keys.ArrowUp || keys.Space || touch.jet) };
  }
  function playerFire() {
    const m = G.player;
    m.weapons.forEach((w, i) => {
      if (mouseDown || touch.fire || keys['Digit' + (i + 1)] || keys['Numpad' + (i + 1)] || touch.weapon[i]) {
        m.fire(w, G.aim.x, G.aim.y, G);
      }
    });
  }

  // ---------- loop ----------
  function update(dt) {
    const fighting = G.player.alive && G.enemy.alive;
    if (G.state === 'play' && fighting) G.stats.t += dt;
    const pIn = G.state === 'play' && fighting ? playerInput() : { move: 0, jet: false };
    G.player.update(dt, pIn, G.enemy, G);
    const eIn = G.state === 'play' ? G.pilot.update(dt, G.player, G) : { move: 0, jet: false };
    G.enemy.update(dt, eIn, G.player, G);
    separate();
    if (G.state === 'play' && fighting) playerFire();
    updateShots(dt);
    updateFx(dt);
    mechSmoke(G.player, dt);
    mechSmoke(G.enemy, dt);
    G.hover = G.enemy.alive ? G.enemy.hitTest(G.aim.x, G.aim.y) : null;
    if (G.endT > 0) {
      G.endT -= dt;
      if (G.endT <= 0) showOver();
    }
  }

  function render(t) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (bg) ctx.drawImage(bg, 0, 0);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    if (G.shake > 0) ctx.translate(rand(-G.shake, G.shake), rand(-G.shake, G.shake));
    if (G.player) {
      drawMech(ctx, G.enemy, t, G.state === 'play' ? G.hover : null);
      drawMech(ctx, G.player, t, null);
    }
    drawEffects(ctx, G);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    if (G.state !== 'menu' && G.player) {
      drawHUD(ctx, G, t);
      if (G.state === 'play' && G.player.alive && G.enemy.alive) drawReticle(ctx, G);
    }
  }

  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.033, Math.max(0.001, (now - last) / 1000));
    last = now;
    G.time += dt;
    if (G.state !== 'paused' && G.player) update(dt);
    render(G.time);
    requestAnimationFrame(frame);
  }

  function resize() {
    const r = cv.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(320, Math.round(r.width * dpr));
    if (cv.width !== w || !bg) {
      cv.width = w;
      cv.height = Math.round(w * VIEW_H / VIEW_W);
      scale = w / VIEW_W;
      bg = buildBackground(scale);
    }
  }
  new ResizeObserver(resize).observe(cv);

  // ---------- screens ----------
  const overlays = ['menu', 'pause', 'over'];
  function show(id) {
    for (const o of overlays) $(o).classList.toggle('hidden', o !== id);
    $('stage').classList.toggle('playing', id === null);
  }

  function setupMechs(fight) {
    const pc = CHASSIS[G.sel.chassis];
    const ec = G.sel.enemy === 'random'
      ? CHASSIS[(Math.random() * CHASSIS.length) | 0]
      : CHASSIS.find((c) => c.id === G.sel.enemy);
    G.player = new Mech(pc, 'player', 260);
    G.enemy = new Mech(ec, 'enemy', 1020);
    G.pilot = new Pilot(G.enemy, DIFFS[G.sel.diff]);
    G.shots = []; G.beams = []; G.particles = []; G.booms = []; G.floaters = []; G.msgs = []; G.pending = [];
    G.stats = { shots: 0, hits: 0, dealt: 0, taken: 0, partsKilled: 0, weaponsKilled: 0, t: 0 };
    G.endT = -1;
    G.lastEnemy = ec;
    if (fight) G.aim = G.enemy.center();
  }

  function startMatch(sameEnemy) {
    Sfx.init();
    const keep = sameEnemy && G.lastEnemy ? G.lastEnemy.id : null;
    const prev = G.sel.enemy;
    if (keep) G.sel.enemy = keep;
    setupMechs(true);
    G.sel.enemy = prev;
    G.state = 'play';
    show(null);
    buildTouchWeapons();
    if (window.innerWidth <= 760) $('stage').scrollIntoView({ block: 'start' });
    G.msg(`הקרב התחיל! מולך: ${G.enemy.c.name} (${G.enemy.c.cls})`, '#f3ebdf');
  }

  function togglePause() {
    if (G.state === 'play') { G.state = 'paused'; show('pause'); }
    else if (G.state === 'paused') { G.state = 'play'; show(null); last = performance.now(); }
  }

  function toMenu() {
    G.state = 'menu';
    setupMechs(false);
    show('menu');
  }

  function showOver() {
    G.state = 'over';
    const won = !G.enemy.alive && G.player.alive;
    const s = G.stats;
    $('overTitle').textContent = won ? 'ניצחון!' : G.player.alive ? 'תיקו' : 'הובסת';
    $('overTitle').className = won ? 'win' : 'lose';
    const loser = won ? G.enemy : G.player;
    $('overReason').textContent = `${won ? 'היריב' : 'הרובוט שלך'} נפל: ${loser.deadReason}.`;
    const acc = s.shots ? Math.round(100 * s.hits / s.shots) : 0;
    const rows = [
      ['משך הקרב', `${Math.round(s.t)} שניות`],
      ['דיוק', `${acc}%`],
      ['נזק שגרמת', String(Math.round(s.dealt))],
      ['נזק שספגת', String(Math.round(s.taken))],
      ['איברים שהשמדת', String(s.partsKilled)],
      ['נשקים שהשמדת', String(s.weaponsKilled)],
    ];
    $('overStats').innerHTML = rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
    show('over');
  }

  function toggleSound() {
    Sfx.on = !Sfx.on;
    $('soundBtn').textContent = Sfx.on ? 'צליל: פועל' : 'צליל: כבוי';
  }

  // Menu: chassis cards with a live drawing of each mech.
  const maxArmor = Math.max(...CHASSIS.map((c) => Object.values(c.hp).reduce((a, b) => a + b, 0)));
  const fire = (c) => c.weapons.reduce((a, [id]) => a + WEAPONS[id].dmg * (WEAPONS[id].count || 1) / WEAPONS[id].cd, 0);
  const maxFire = Math.max(...CHASSIS.map(fire));
  const maxSpeed = Math.max(...CHASSIS.map((c) => c.speed));

  function buildMenu() {
    $('cards').innerHTML = CHASSIS.map((c, i) => {
      const armor = Object.values(c.hp).reduce((a, b) => a + b, 0);
      const meters = [['שריון', armor / maxArmor], ['מהירות', c.speed / maxSpeed], ['כוח אש', fire(c) / maxFire]];
      return `<button class="card" data-i="${i}" aria-pressed="${i === G.sel.chassis}">
        <canvas class="pv" width="240" height="250"></canvas>
        <span class="cname">${c.name} <small>${c.code} · ${c.cls}</small></span>
        <span class="cdesc">${c.desc}</span>
        <span class="meters">${meters.map(([n, v]) => `<span class="mt"><span>${n}</span><i><b style="width:${Math.round(v * 100)}%"></b></i></span>`).join('')}</span>
        <span class="wl">${c.weapons.map(([id]) => WEAPONS[id].name).join(' · ')}</span>
      </button>`;
    }).join('');
    document.querySelectorAll('.card').forEach((el) => {
      el.addEventListener('click', () => {
        G.sel.chassis = +el.dataset.i;
        document.querySelectorAll('.card').forEach((c) => c.setAttribute('aria-pressed', String(c === el)));
        setupMechs(false);
      });
      const pc = el.querySelector('canvas').getContext('2d');
      const m = new Mech(CHASSIS[+el.dataset.i], 'player', 0);
      m.x = 120 / 0.9; m.y = 238 / 0.9;
      pc.scale(0.9, 0.9);
      drawMech(pc, m, 0, null);
    });

    const seg = (id, items, key) => {
      $(id).innerHTML = items.map(([v, label]) => `<button data-v="${v}" aria-pressed="${G.sel[key] === v}">${label}</button>`).join('');
      $(id).querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
        G.sel[key] = b.dataset.v;
        $(id).querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
        if (key === 'enemy') setupMechs(false);
      }));
    };
    seg('enemySeg', [['random', 'אקראי'], ...CHASSIS.map((c) => [c.id, c.name])], 'enemy');
    seg('diffSeg', Object.entries(DIFFS).map(([k, d]) => [k, d.name]), 'diff');
  }

  // Touch controls.
  function showTouch() { $('touch').classList.remove('hidden'); }
  function bindHold(el, on, off) {
    el.addEventListener('pointerdown', (e) => { e.preventDefault(); el.setPointerCapture(e.pointerId); on(); el.classList.add('down'); });
    const up = () => { off(); el.classList.remove('down'); };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('lostpointercapture', up);
  }
  document.querySelectorAll('#touch [data-k]').forEach((b) => {
    const k = b.dataset.k;
    bindHold(b, () => { touch[k] = true; }, () => { touch[k] = false; });
  });
  function buildTouchWeapons() {
    const box = $('touchWeapons');
    touch.weapon = [];
    box.innerHTML = G.player.weapons.map((w, i) => `<button data-w="${i}">${i + 1} ${w.def.name}</button>`).join('');
    box.querySelectorAll('button').forEach((b) => {
      const i = +b.dataset.w;
      bindHold(b, () => { touch.weapon[i] = true; }, () => { touch.weapon[i] = false; });
    });
  }

  $('startBtn').addEventListener('click', () => startMatch(false));
  $('againBtn').addEventListener('click', () => startMatch(true));
  $('menuBtn').addEventListener('click', toMenu);
  $('resumeBtn').addEventListener('click', togglePause);
  $('quitBtn').addEventListener('click', toMenu);
  $('pauseBtn').addEventListener('click', togglePause);
  $('soundBtn').addEventListener('click', toggleSound);
  if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) showTouch();

  buildMenu();
  setupMechs(false);
  resize();
  requestAnimationFrame(frame);
}
