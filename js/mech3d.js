// MecFight 3D – a mech: its 3D model, movement, heat, weapons and per-part damage.
'use strict';

const TWIST = 1.75;          // how far the torso can turn from the legs (rad)
const JET3 = 40;             // jump-jet thrust, m/s²
const JET_FWD = 30;          // jump-jet forward push, m/s²
const SCORCH3 = new THREE.Color('#2b2421');
const _v1 = new THREE.Vector3();
const _box = new THREE.Box3();

const GEO = {
  box: new THREE.BoxGeometry(1, 1, 1),
  cylZ: new THREE.CylinderGeometry(1, 1, 1, 10).rotateX(Math.PI / 2),
  cylY: new THREE.CylinderGeometry(1, 1, 1, 10),
  coneZ: new THREE.CylinderGeometry(0.6, 1, 1, 10).rotateX(Math.PI / 2),
  sphere: new THREE.SphereGeometry(1, 16, 10),
};

class Mech3D {
  constructor(chassis, side, x, z, yaw, scene) {
    this.c = chassis;
    this.side = side;
    // Your robot wears its own colours; the enemy is always red so it stands out.
    this.pal = side === 'player' && chassis.pal ? chassis.pal : PALETTES[side];
    this.s = chassis.scale;
    this.X = chassis.scale * (chassis.xs || 1);
    this.pos = new THREE.Vector3(x, 0, z);
    this.legYaw = yaw;
    this.torsoYaw = yaw;
    this.aimPitch = 0;
    this.fwdV = 0;
    this.vy = 0;
    this.onGround = true;
    this.speed = chassis.speed * 0.11;
    this.turnRate = (0.45 + chassis.speed / 270 * 1.1) * 1.6; // legs, rad/s
    this.radius = 3.4 * this.X;
    this.walkT = 0;
    this.parts = {};
    for (const k of PART_KEYS) {
      const m = chassis.hp[k];
      this.parts[k] = { hp: m, max: m, alive: true, flash: 0, calm: 99 };
    }
    this.weapons = chassis.weapons.map(([id, mount], i) => {
      const d = WEAPONS[id];
      return {
        id, def: d, mount, part: MOUNTS[mount].part, idx: i,
        hp: d.hp, max: d.hp, cd: rand(0, 0.4), ammo: d.ammo ? d.ammo * AMMO.mult : Infinity, ammoMax: d.ammo ? d.ammo * AMMO.mult : Infinity, ammoF: 0,
        alive: true, flash: 0, fired: 0, calm: 99, meshes: [],
      };
    });
    this.heat = 0;
    this.fuel = 1;
    this.shutdown = 0;
    this.alive = true;
    this.deathT = 0;
    this.deadReason = '';
    this.jetting = false;
    this.dirty = true;
    this.build(scene);
    this.pos.y = 0;
  }

  get name() { return this.c.name; }

  // ---------- model ----------
  build(scene) {
    const S = this.s, X = this.X, pal = this.pal;
    const mats = {
      joint: new THREE.MeshStandardMaterial({ color: pal.joint || '#3a3f44', roughness: 0.6, metalness: 0.5 }),
      accent: new THREE.MeshStandardMaterial({ color: pal.accent, roughness: 0.5, metalness: 0.2 }),
      glow: new THREE.MeshBasicMaterial({ color: pal.glow }),
      black: new THREE.MeshBasicMaterial({ color: '#141213' }),
    };
    this.mats = mats;
    this.partMats = {};
    this.partMeshes = {};
    for (const k of PART_KEYS) {
      this.partMats[k] = new THREE.MeshStandardMaterial({ color: pal.base, roughness: 0.62, metalness: 0.3 });
      this.partMeshes[k] = [];
    }
    const add = (geo, mat, parent, sx, sy, sz, x, y, z, hit) => {
      const m = new THREE.Mesh(geo, mat);
      m.scale.set(sx, sy, sz);
      m.position.set(x, y, z);
      m.castShadow = true;
      m.receiveShadow = true;
      if (hit) {
        m.userData.hit = hit;
        m.userData.mech = this;
        if (hit.k) this.partMeshes[hit.k].push(m);
        else hit.w.meshes.push(m);
      }
      parent.add(m);
      return m;
    };
    const box = (w, h, d, mat, parent, x, y, z, hit) => add(GEO.box, mat, parent, w, h, d, x, y, z, hit);

    const root = new THREE.Group();
    this.root = root;
    const hipY = 5.3 * S;
    this.hipY = hipY;

    // Legs and pelvis turn with the walking direction.
    const legsG = new THREE.Group();
    root.add(legsG);
    this.legsG = legsG;
    box(2.4 * X, 1.0 * S, 1.7 * S, mats.joint, legsG, 0, hipY, 0, { k: 'chest' });
    this.legs = {};
    const legStyle = this.c.legs || 'biped';
    const T = legStyle === 'heavy' ? 1.35 : legStyle === 'bird' ? 0.85 : 1; // leg thickness
    // A static tilt inside an animated joint, so bird legs keep their backward knee while walking.
    const tilt = (parent, a) => { const t = new THREE.Group(); t.rotation.x = a; parent.add(t); return t; };
    for (const [k, side] of [['lleg', 1], ['rleg', -1]]) {
      const pm = this.partMats[k], hit = { k };
      const hip = new THREE.Group(); hip.position.set(side * 1.15 * X * (legStyle === 'heavy' ? 1.12 : 1), hipY, 0); legsG.add(hip);
      if (legStyle === 'bird') {
        // Thigh leans forward, shin back, foot flat: a reverse-jointed walker.
        const L1 = 3.35 * S, L2 = 2.55 * S;
        const th = tilt(hip, -0.6);
        box(1.0 * X * T, L1, 1.3 * S * T, pm, th, 0, -L1 / 2, 0, hit);
        box(1.3 * X, 0.9 * S, 1.3 * S, mats.joint, th, 0, 0, 0, hit);
        const knee = new THREE.Group(); knee.position.set(0, -L1, 0); th.add(knee);
        const sh = tilt(knee, 1.2);
        box(1.1 * X, 0.8 * S, 0.8 * S, mats.joint, sh, 0, 0, 0, hit);
        box(0.8 * X * T, L2, 0.95 * S * T, pm, sh, 0, -L2 / 2, 0, hit);
        box(0.3 * X, L2 * 0.6, 0.1 * S, mats.accent, sh, 0, -L2 / 2, -0.5 * S, hit);
        const ankle = new THREE.Group(); ankle.position.set(0, -L2, 0); sh.add(ankle);
        const ft = tilt(ankle, -0.6);
        box(1.3 * X, 0.4 * S, 2.6 * S, mats.joint, ft, 0, -0.2 * S, 0.5 * S, hit);
        box(0.4 * X, 0.3 * S, 1.0 * S, mats.joint, ft, 0, -0.25 * S, -0.9 * S, hit);
        this.legs[k] = { hip, knee, ankle };
        continue;
      }
      box(1.15 * X * T, 2.9 * S, 1.4 * S * T, pm, hip, 0, -1.45 * S, 0, hit);
      const knee = new THREE.Group(); knee.position.set(0, -2.8 * S, 0); hip.add(knee);
      box(1.25 * X * T, 0.8 * S, 0.8 * S * T, mats.joint, knee, 0, 0, 0.45 * S, hit);
      box(1.0 * X * T, 2.1 * S, 1.2 * S * T, pm, knee, 0, -1.05 * S, -0.1 * S, hit);
      box(0.35 * X, 1.2 * S, 0.1 * S, mats.accent, knee, 0, -1.0 * S, 0.52 * S * T, hit);
      if (legStyle === 'heavy') box(1.5 * X * T, 1.0 * S, 0.5 * S, pm, knee, 0, 0.1 * S, 0.75 * S * T, hit); // knee armour
      const ankle = new THREE.Group(); ankle.position.set(0, -2.1 * S, 0); knee.add(ankle);
      box(1.6 * X * T, 0.45 * S, 2.4 * S * (legStyle === 'heavy' ? 1.15 : 1), mats.joint, ankle, 0, -0.2 * S, 0.35 * S, hit);
      this.legs[k] = { hip, knee, ankle };
    }

    // Torso turns with the aim.
    const torsoG = new THREE.Group();
    torsoG.position.set(0, hipY + 0.2 * S, 0);
    root.add(torsoG);
    this.torsoG = torsoG;
    const cm = this.partMats.chest, ch = { k: 'chest' };
    const torso = this.c.torso || 'box';
    if (torso === 'round') {
      add(GEO.sphere, cm, torsoG, 1.95 * X, 1.65 * S, 1.55 * S, 0, 1.8 * S, 0, ch);
      box(2.6 * X, 0.5 * S, 1.6 * S, mats.joint, torsoG, 0, 0.45 * S, 0, ch);
    } else if (torso === 'wedge') {
      box(3.0 * X, 2.5 * S, 2.2 * S, cm, torsoG, 0, 1.6 * S, -0.1 * S, ch);
      const prow = box(2.6 * X, 1.4 * S, 1.8 * S, cm, torsoG, 0, 2.6 * S, 0.7 * S, ch);
      prow.rotation.x = 0.45;
    } else if (torso === 'hunch') {
      box(3.6 * X, 2.7 * S, 2.6 * S, cm, torsoG, 0, 1.65 * S, 0, ch);
      const hump = box(3.2 * X, 1.6 * S, 2.4 * S, cm, torsoG, 0, 3.1 * S, -0.5 * S, ch);
      hump.rotation.x = -0.25;
    } else box(3.4 * X, 2.9 * S, 2.4 * S, cm, torsoG, 0, 1.75 * S, 0, ch);
    const ex = this.c.extras || [];
    if (ex.includes('fins')) for (const sx of [-1, 1]) {
      const f = box(0.18 * S, 2.2 * S, 1.3 * S, mats.accent, torsoG, sx * 0.9 * X, 3.4 * S, -1.5 * S, ch);
      f.rotation.x = -0.5; f.rotation.z = sx * 0.2;
    }
    box(2.2 * X, 1.6 * S, 0.3 * S, cm, torsoG, 0, 1.95 * S, 1.3 * S, ch);
    box(0.35 * X, 1.5 * S, 0.32 * S, mats.accent, torsoG, 0.95 * X, 1.95 * S, 1.33 * S, ch);
    box(0.35 * X, 1.5 * S, 0.32 * S, mats.accent, torsoG, -0.95 * X, 1.95 * S, 1.33 * S, ch);
    box(1.6 * X, 0.22 * S, 0.2 * S, mats.joint, torsoG, 0, 0.75 * S, 1.25 * S, ch);
    box(1.6 * X, 0.22 * S, 0.2 * S, mats.joint, torsoG, 0, 0.45 * S, 1.25 * S, ch);
    box(2.6 * X, 2.0 * S, 1.0 * S, mats.joint, torsoG, 0, 1.9 * S, -1.6 * S, ch);
    this.nozzles = [-0.7, 0.7].map((x) => {
      const o = new THREE.Object3D(); o.position.set(x * X, 0.8 * S, -1.9 * S); torsoG.add(o); return o;
    });

    // Head.
    const headG = new THREE.Group();
    headG.position.set(0, (this.c.torso === 'hunch' ? 3.2 : 3.65) * S, (this.c.torso === 'hunch' ? 1.0 : 0.35) * S);
    torsoG.add(headG);
    this.headG = headG;
    const hm = this.partMats.head, hh = { k: 'head' };
    const style = this.c.head || 'visor';
    if (style === 'cyclops') {
      box(1.5 * S, 0.95 * S, 1.3 * S, hm, headG, 0, 0, 0, hh);
      add(GEO.sphere, mats.glow, headG, 0.38 * S, 0.38 * S, 0.2 * S, 0, 0.05 * S, 0.66 * S, hh);
      box(1.6 * S, 0.12 * S, 0.12 * S, mats.joint, headG, 0, 0.45 * S, 0.62 * S, hh);
    } else if (style === 'crest') {
      box(1.2 * S, 1.0 * S, 1.5 * S, hm, headG, 0, 0, 0, hh);
      box(0.9 * S, 0.22 * S, 0.1 * S, mats.glow, headG, 0, 0.1 * S, 0.77 * S, hh);
      const cr = box(0.16 * S, 0.9 * S, 1.6 * S, mats.accent, headG, 0, 0.7 * S, -0.2 * S, hh);
      cr.rotation.x = -0.3;
    } else if (style === 'dome') {
      add(GEO.sphere, hm, headG, 0.85 * S, 0.7 * S, 0.85 * S, 0, 0.1 * S, 0, hh);
      add(GEO.sphere, mats.glow, headG, 0.25 * S, 0.22 * S, 0.1 * S, 0, 0.15 * S, 0.8 * S, hh);
    } else {
      box(1.4 * S, 1.0 * S, 1.4 * S, hm, headG, 0, 0, 0, hh);
      if (style === 'slit') box(1.3 * S, 0.14 * S, 0.1 * S, mats.glow, headG, 0, 0.05 * S, 0.72 * S, hh);
      else if (style === 'twin') {
        box(0.32 * S, 0.26 * S, 0.1 * S, mats.glow, headG, 0.3 * S, 0.08 * S, 0.72 * S, hh);
        box(0.32 * S, 0.26 * S, 0.1 * S, mats.glow, headG, -0.3 * S, 0.08 * S, 0.72 * S, hh);
      } else box(1.0 * S, 0.32 * S, 0.1 * S, mats.glow, headG, 0, 0.08 * S, 0.72 * S, hh);
    }
    box(0.08 * S, 1.2 * S, 0.08 * S, mats.joint, headG, 0.55 * S, 0.9 * S, -0.4 * S, hh);

    // Arms: shoulder pivot, upper arm, elbow, forearm pointing forward.
    this.arms = {};
    for (const [k, side] of [['larm', 1], ['rarm', -1]]) {
      const pm = this.partMats[k], hit = { k };
      const sh = new THREE.Group(); sh.position.set(side * (1.7 * X + 0.75 * S), 2.7 * S, 0); torsoG.add(sh);
      box(1.5 * S, 1.15 * S, 1.8 * S, pm, sh, side * 0.15 * S, 0.25 * S, 0, hit);
      box(1.52 * S, 0.18 * S, 1.82 * S, mats.accent, sh, side * 0.15 * S, 0.55 * S, 0, hit);
      if (ex.includes('spikes')) for (const dz of [-0.45, 0.45]) {
        const sp = add(GEO.coneZ, mats.joint, sh, 0.22 * S, 0.22 * S, 0.9 * S, side * 0.35 * S, 1.05 * S, dz * S, hit);
        sp.rotation.x = -Math.PI / 2;
      }
      box(0.85 * S, 1.9 * S, 0.85 * S, mats.joint, sh, 0, -1.0 * S, 0, hit);
      const elbow = new THREE.Group(); elbow.position.set(0, -2.0 * S, 0); sh.add(elbow);
      box(1.1 * S, 1.1 * S, 2.4 * S, pm, elbow, 0, 0, 0.8 * S, hit);
      this.arms[k] = { sh, elbow, side };
    }

    for (const w of this.weapons) this.buildWeapon(w);

    root.traverse((o) => { o.userData.mechRoot = this; });
    scene.add(root);
  }

  buildWeapon(w) {
    const S = this.s, d = w.def, m = this.mats;
    const g = new THREE.Group();
    const gun = new THREE.MeshStandardMaterial({ color: '#4c5357', roughness: 0.5, metalness: 0.6 });
    w.mat = gun;
    const hit = { w };
    const add = (geo, mat, sx, sy, sz, x, y, z) => {
      const me = new THREE.Mesh(geo, mat);
      me.scale.set(sx * S, sy * S, sz * S);
      me.position.set(x * S, y * S, z * S);
      me.castShadow = true;
      me.userData.hit = hit;
      me.userData.mech = this;
      w.meshes.push(me);
      g.add(me);
      return me;
    };
    const B = (a, b, c, mat, x, y, z) => add(GEO.box, mat, a, b, c, x, y, z);
    const CZ = (r, len, mat, x, y, z) => add(GEO.cylZ, mat, r, r, len, x, y, z);
    const lens = (c) => new THREE.MeshBasicMaterial({ color: c });
    let mz = [0, 0, 2];

    switch (d.look || d.type) {
      case 'gatling':
        B(0.7, 0.7, 1.0, gun, 0, 0, 0);
        for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; CZ(0.07, 1.7, m.joint, Math.cos(a) * 0.2, Math.sin(a) * 0.2, 1.25); }
        CZ(0.3, 0.12, m.joint, 0, 0, 1.9); mz = [0, 0, 2.15]; break;
      case 'cannon':
        B(1.0, 1.0, 1.8, gun, 0, 0, 0); CZ(0.36, 2.4, m.joint, 0, 0, 2.0); B(0.85, 0.85, 0.4, m.joint, 0, 0, 3.2); mz = [0, 0, 3.45]; break;
      case 'ppc':
        B(0.9, 0.9, 1.6, gun, 0, 0, 0); CZ(0.3, 1.9, m.joint, 0, 0, 1.6);
        for (let i = 0; i < 3; i++) CZ(0.44, 0.1, lens(d.color), 0, 0, 1.0 + i * 0.5);
        mz = [0, 0, 2.65]; break;
      case 'tesla':
        B(0.6, 0.6, 1.0, gun, 0, 0, 0); CZ(0.1, 1.3, m.joint, 0, 0, 1.0);
        for (let i = 0; i < 3; i++) add(GEO.sphere, lens(d.color), 0.2 - i * 0.03, 0.2 - i * 0.03, 0.2 - i * 0.03, 0, 0, 0.8 + i * 0.4);
        mz = [0, 0, 1.75]; break;
      case 'lrm': {
        B(1.7, 1.05, 1.6, gun, 0, 0, 0);
        for (let i = 0; i < 5; i++) for (let j = 0; j < 2; j++) B(0.22, 0.22, 0.05, m.black, (i - 2) * 0.32, (j - 0.5) * 0.42, 0.81);
        B(1.72, 0.1, 1.62, lens('#ffd34d'), 0, 0.33, 0);
        mz = [0, 0.5, 0.6]; break;
      }
      case 'grenade': {
        B(0.8, 0.55, 1.0, gun, 0, 0, 0);
        const t = add(GEO.cylY, m.joint, 0.32, 1.1, 0.32, 0, 0.55, 0.35);
        t.rotation.x = 0.9;
        mz = [0, 0.95, 0.85]; break;
      }
      case 'beam':
        if (d.width > 5) { B(0.85, 0.85, 1.6, gun, 0, 0, 0); CZ(0.24, 1.5, m.joint, 0, 0, 1.5); CZ(0.32, 0.15, lens(d.color), 0, 0, 2.3); mz = [0, 0, 2.4]; }
        else { B(0.6, 0.6, 1.4, gun, 0, 0, 0); CZ(0.15, 1.3, m.joint, 0, 0, 1.3); CZ(0.21, 0.15, lens(d.color), 0, 0, 1.95); mz = [0, 0, 2.05]; }
        break;
      case 'shell':
        B(0.8, 0.8, 1.6, gun, 0, 0, 0); CZ(0.26, 1.7, m.joint, 0, 0, 1.6); B(0.6, 0.6, 0.3, m.joint, 0, 0, 2.4); mz = [0, 0, 2.6]; break;
      case 'bullet':
        B(0.55, 0.55, 1.0, gun, 0, 0, 0); CZ(0.08, 1.2, m.joint, 0.12, 0, 1.1); CZ(0.08, 1.2, m.joint, -0.12, 0, 1.1); mz = [0, 0, 1.7]; break;
      case 'slug':
        B(0.65, 0.7, 1.6, gun, 0, 0, 0); B(0.12, 0.14, 2.8, m.joint, 0.2, 0, 1.2); B(0.12, 0.14, 2.8, m.joint, -0.2, 0, 1.2);
        B(0.08, 0.08, 1.6, lens('#7fd8ff'), 0, 0, 1.1); mz = [0, 0, 2.6]; break;
      case 'scatter':
        B(0.9, 0.8, 1.2, gun, 0, 0, 0); CZ(0.4, 0.9, m.joint, 0, 0, 1.0); CZ(0.25, 0.92, m.black, 0, 0, 1.01); mz = [0, 0, 1.5]; break;
      case 'flame':
        B(0.6, 0.6, 1.0, gun, 0, 0, 0); add(GEO.coneZ, m.joint, 0.3, 0.3, 0.7, 0, 0, 0.85); add(GEO.sphere, lens('#ffb347'), 0.09, 0.09, 0.09, 0, -0.2, 1.25); mz = [0, 0, 1.3]; break;
      case 'plasma':
        B(0.8, 0.8, 1.4, gun, 0, 0, 0); CZ(0.3, 1.2, m.joint, 0, 0, 1.2);
        for (let i = 0; i < 3; i++) CZ(0.38, 0.08, lens('#b98cff'), 0, 0, 0.85 + i * 0.3);
        mz = [0, 0, 1.9]; break;
      case 'missile': {
        B(1.3, 0.95, 1.5, gun, 0, 0, 0);
        const cols = d.count === 4 ? 2 : 3;
        for (let i = 0; i < cols; i++) for (let j = 0; j < 2; j++) {
          B(0.28, 0.28, 0.05, m.black, (i - (cols - 1) / 2) * (cols === 2 ? 0.5 : 0.38), (j - 0.5) * 0.4, 0.76);
        }
        if (d.homing) B(1.32, 0.1, 1.52, lens('#ffd34d'), 0, 0.3, 0);
        mz = [0, 0.5, 0.6]; break;
      }
      case 'mortar': {
        B(1.0, 0.6, 1.0, gun, 0, 0, 0);
        const t = add(GEO.cylY, m.joint, 0.35, 1.5, 0.35, 0, 0.95, 0.1);
        t.rotation.x = 0.25;
        mz = [0, 1.75, 0.3]; break;
      }
    }
    const muzzle = new THREE.Object3D();
    muzzle.position.set(mz[0] * S, mz[1] * S, mz[2] * S);
    g.add(muzzle);
    w.muzzleObj = muzzle;
    w.group = g;

    const mount = w.mount;
    if (mount === 'chest') { g.position.set(0, 1.0 * S, 1.35 * S); this.torsoG.add(g); }
    else if (mount === 'rarm' || mount === 'larm') { g.position.set(0, -0.85 * S, 1.0 * S); this.arms[mount].elbow.add(g); }
    else {
      const a = this.arms[w.part];
      g.position.set(a.side * 0.15 * S, 1.2 * S, 0.1 * S);
      a.sh.add(g);
    }
  }

  // ---------- queries ----------
  hitList() {
    if (this.dirty) {
      this.dirty = false;
      this._hits = [];
      if (this.alive) {
        for (const k of PART_KEYS) if (this.parts[k].alive) this._hits.push(...this.partMeshes[k]);
        for (const w of this.weapons) if (w.alive) this._hits.push(...w.meshes);
      }
    }
    return this._hits;
  }
  partBox(k, box) {
    box.makeEmpty();
    for (const m of this.partMeshes[k]) box.expandByObject(m);
    return box;
  }
  weaponBox(w, box) {
    box.makeEmpty();
    for (const m of w.meshes) box.expandByObject(m);
    return box;
  }
  partCenter(k, out) { return this.partBox(k, _box).getCenter(out || new THREE.Vector3()); }
  weaponCenter(w, out) { return this.weaponBox(w, _box).getCenter(out || new THREE.Vector3()); }
  center(out) { return this.partCenter('chest', out); }
  muzzle(w, out) { return w.muzzleObj.getWorldPosition(out || new THREE.Vector3()); }
  forward(yaw, out) { return (out || new THREE.Vector3()).set(Math.sin(yaw), 0, Math.cos(yaw)); }

  legFactor() {
    const L = this.parts.lleg, R = this.parts.rleg;
    if (L.alive && R.alive) return 0.75 + 0.25 * ((L.hp / L.max + R.hp / R.max) / 2);
    const o = L.alive ? L : R;
    return 0.32 + 0.12 * (o.hp / o.max);
  }

  // ---------- simulation ----------
  update(dt, input, world, game) {
    for (const k of PART_KEYS) this.parts[k].flash = Math.max(0, this.parts[k].flash - dt);
    for (const w of this.weapons) { w.cd = Math.max(0, w.cd - dt); w.flash = Math.max(0, w.flash - dt); }
    if (this.alive) {
      for (const k of PART_KEYS) this.repair(this.parts[k], dt);
      for (const w of this.weapons) this.repair(w, dt);
      // Ammunition trickles back in, so a long fight never runs completely dry.
      for (const w of this.weapons) {
        if (!w.alive || w.ammo >= w.ammoMax) continue;
        w.ammoF += w.ammoMax / AMMO.refill * dt;
        const n = Math.floor(w.ammoF);
        if (n > 0) { w.ammo = Math.min(w.ammoMax, w.ammo + n); w.ammoF -= n; }
      }
    }

    if (!this.alive) {
      this.deathT += dt;
      this.fwdV *= 0.9;
      const g = world.groundY(this.pos.x, this.pos.z);
      this.vy -= G3 * dt;
      this.pos.y = Math.max(g, this.pos.y + this.vy * dt);
      const t = Math.min(1, this.deathT / 1.2);
      this.root.rotation.x = -t * t * 1.35;
      this.root.position.copy(this.pos);
      this.root.position.y -= t * 1.5 * this.s;
      this.paint();
      return;
    }

    let throttle = input.throttle || 0, turn = input.turn || 0, jet = !!input.jet;
    if (this.shutdown > 0) {
      this.shutdown -= dt;
      throttle = 0; turn = 0; jet = false;
      if (this.shutdown <= 0) game.event(this, 'מערכות חזרו לפעול', 'info');
    }

    const lf = this.legFactor();
    const oldYaw = this.legYaw;
    this.legYaw = wrapAngle(this.legYaw + turn * this.turnRate * dt * (lf < 0.5 ? 0.6 : 1));
    this.turned = wrapAngle(this.legYaw - oldYaw);
    const target = throttle * this.speed * lf * (throttle < 0 ? 0.55 : 1);
    // In the air the mech keeps its momentum; it only slows down gently.
    const jetOn = jet && this.fuel > 0.02;
    const coasting = Math.abs(this.fwdV) > Math.abs(target) && Math.sign(this.fwdV) !== -Math.sign(target);
    const acc = (jetOn && coasting ? 0.4 : !this.onGround ? (coasting ? 1.5 : 4) : 14) * (1.4 - this.s * 0.4);
    this.fwdV += clamp(target - this.fwdV, -acc * dt, acc * dt);

    const f = this.forward(this.legYaw, _v1);
    this.pos.x += f.x * this.fwdV * dt;
    this.pos.z += f.z * this.fwdV * dt;

    this.jetting = false;
    if (jetOn) {
      this.vy += JET3 * this.c.jet * dt * (lf < 0.5 ? 0.75 : 1);
      // Jets also push the mech the way it is heading (backwards when reversing).
      const dir = throttle < 0 ? -1 : 1;
      const cap = this.speed * 1.8;
      this.fwdV = clamp(this.fwdV + dir * JET_FWD * this.c.jet * dt, -cap * 0.6, cap);
      this.fuel = Math.max(0, this.fuel - 0.45 * dt);
      this.heat += 10 * dt;
      this.jetting = true;
    }
    this.vy -= G3 * dt;
    const ground = world.groundY(this.pos.x, this.pos.z);
    if (this.pos.y - ground > 45 && this.vy > 0) this.vy *= 0.9;
    this.pos.y += this.vy * dt;
    if (this.pos.y <= ground) {
      if (!this.onGround && this.vy < -14) game.land(this, -this.vy);
      this.pos.y = ground;
      this.vy = 0;
      this.onGround = true;
    } else if (this.pos.y > ground + 0.3) {
      this.onGround = false;
    } else {
      this.pos.y = ground;
    }
    if (this.onGround && !this.jetting) this.fuel = Math.min(1, this.fuel + 0.25 * dt);
    world.collide(this.pos, this.radius, this.pos.y);
    if (this.onGround) this.pos.y = Math.max(this.pos.y, world.groundY(this.pos.x, this.pos.z));

    // Torso follows the aim, within the twist limit and at a limited speed.
    if (input.aimYaw !== undefined) {
      const want = this.legYaw + clamp(wrapAngle(input.aimYaw - this.legYaw), -TWIST, TWIST);
      const dif = wrapAngle(want - this.torsoYaw);
      this.torsoYaw = wrapAngle(this.torsoYaw + clamp(dif, -3.2 * dt, 3.2 * dt));
    }
    if (input.aimPitch !== undefined) this.aimPitch += clamp(input.aimPitch - this.aimPitch, -2.5 * dt, 2.5 * dt);

    this.heat = Math.max(0, this.heat - this.c.dissip * dt * (this.shutdown > 0 ? 2.2 : 1));
    if (this.heat >= this.c.heatMax && this.shutdown <= 0) {
      this.heat = this.c.heatMax;
      this.shutdown = 3.2;
      game.event(this, 'כיבוי חירום: התחממות יתר!', 'warn');
      if (this === game.player) Sfx.alarm();
    }

    this.animate(dt);
    this.paint();
  }

  animate(dt) {
    const S = this.s;
    const v = this.fwdV;
    if (this.onGround) this.walkT += v * dt * 0.32 / S;
    const amp = Math.min(1, Math.abs(v) / 6) * (this.onGround ? 1 : 0.2);
    const ph = this.walkT;
    for (const [k, sgn] of [['lleg', 1], ['rleg', -1]]) {
      const L = this.legs[k];
      const s = Math.sin(ph + (sgn > 0 ? 0 : Math.PI));
      L.hip.rotation.x = -s * 0.5 * amp;
      L.knee.rotation.x = Math.max(0, Math.cos(ph + (sgn > 0 ? 0 : Math.PI))) * 0.8 * amp;
      L.ankle.rotation.x = -L.hip.rotation.x - L.knee.rotation.x;
      if (!this.onGround) { L.hip.rotation.x = -0.35; L.knee.rotation.x = 0.7; L.ankle.rotation.x = -0.35; }
    }
    const bob = Math.abs(Math.sin(ph)) * 0.25 * S * amp;
    const oneLeg = !this.parts.lleg.alive || !this.parts.rleg.alive;
    this.root.position.copy(this.pos);
    this.root.position.y += bob - (oneLeg ? 0.9 * S : 0);
    this.root.rotation.z = oneLeg ? (this.parts.lleg.alive ? -0.12 : 0.12) : 0;
    this.legsG.rotation.y = this.legYaw;
    this.torsoG.rotation.y = this.torsoYaw;
    for (const k of ['larm', 'rarm']) this.arms[k].elbow.rotation.x = -this.aimPitch;
  }

  // Damage darkens a part; a hit flashes it.
  paint() {
    for (const k of PART_KEYS) {
      const p = this.parts[k], m = this.partMats[k];
      m.color.set(this.pal.base).lerp(SCORCH3, (1 - p.hp / p.max) * 0.85);
      if (!this.alive) m.color.lerp(SCORCH3, 0.4);
      m.emissive.setScalar(p.flash > 0 ? (p.flash / 0.12) * 0.55 : 0);
    }
    for (const w of this.weapons) {
      w.mat.color.set('#4c5357').lerp(SCORCH3, (1 - w.hp / w.max) * 0.7);
      w.mat.emissive.setScalar(w.flash > 0 && w.hp < w.max ? 0.4 : 0);
    }
  }

  repair(p, dt) {
    p.calm += dt;
    p.repairing = p.alive && p.hp < p.max && p.calm >= REPAIR.delay;
    if (p.repairing) p.hp = Math.min(p.max, p.hp + p.max * REPAIR.rate * dt);
  }

  canFire(w) { return this.alive && this.shutdown <= 0 && w.alive && w.cd <= 0 && w.ammo > 0; }

  fire(w, aim, game) {
    if (!this.canFire(w)) return false;
    const d = w.def;
    w.cd = d.cd;
    w.flash = 0.08;
    w.fired++;
    this.heat += d.heat;
    if (w.ammo !== Infinity) w.ammo--;
    const m = this.muzzle(w);
    const moving = Math.abs(this.fwdV) / this.speed * 0.006 + (this.onGround ? 0 : 0.01);
    game.spawnShot(this, w, m, aim, W3.spread(d) + moving);
    return true;
  }

  // ---------- damage ----------
  damageWeapon(w, dmg, game) {
    if (!w.alive) return;
    w.hp -= dmg;
    w.flash = 0.15;
    w.calm = 0;
    if (w.hp <= 0) {
      const over = -w.hp;
      w.hp = 0;
      w.alive = false;
      this.dirty = true;
      game.onWeaponLost(this, w, false);
      w.group.visible = false;
      if (over > 0) this.damagePart(w.part, over, game);
    }
  }

  damagePart(k, dmg, game) {
    const p = this.parts[k];
    if (!p.alive) {
      if (k !== 'chest' && k !== 'head') this.damagePart('chest', dmg, game);
      return;
    }
    p.hp -= dmg;
    p.flash = 0.12;
    p.calm = 0;
    if (p.hp > 0) return;

    const over = -p.hp;
    p.hp = 0;
    p.alive = false;
    this.dirty = true;
    game.onPartDestroyed(this, k);
    for (const w of this.weapons) {
      if (w.part === k && w.alive) { w.alive = false; w.hp = 0; game.onWeaponLost(this, w, true); }
    }
    if (k === 'lleg' || k === 'rleg') this.legs[k].hip.visible = false;
    else if (k === 'larm' || k === 'rarm') this.arms[k].sh.visible = false;
    else if (k === 'head') this.headG.visible = false;
    for (const w of this.weapons) if (!w.alive) w.group.visible = false;

    if (k === 'head') this.kill(game, 'הראש הושמד');
    else if (k === 'chest') this.kill(game, 'החזה הושמד');
    else if (!this.parts.lleg.alive && !this.parts.rleg.alive) this.kill(game, 'שתי הרגליים הושמדו');
    else if (over > 0) this.damagePart('chest', over, game);
  }

  kill(game, reason) {
    if (!this.alive) return;
    this.alive = false;
    this.dirty = true;
    this.deadReason = reason;
    this.shutdown = 0;
    this.jetting = false;
    game.onKill(this);
  }
}
