// MecFight 3D – the battlefield: snowy valley ringed by mountains, rocks and ruins for cover.
'use strict';

// Work in linear colour so the sRGB output does not wash everything out.
if (THREE.ColorManagement) THREE.ColorManagement.legacyMode = false;

const WORLD = { size: 1800, seg: 180, valley: 430, arena: 470 };
const G3 = 18; // gravity, m/s²

const Noise = (() => {
  const P = new Uint8Array(512);
  let s = 1337;
  for (let i = 0; i < 256; i++) P[i] = i;
  for (let i = 255; i > 0; i--) {
    s = (s * 16807) % 2147483647;
    const j = s % (i + 1);
    const t = P[i]; P[i] = P[j]; P[j] = t;
  }
  for (let i = 0; i < 256; i++) P[i + 256] = P[i];
  const v = (x, y) => P[(P[x & 255] + y) & 255] / 255;
  const sm = (t) => t * t * (3 - 2 * t);
  function n2(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const a = v(xi, yi), b = v(xi + 1, yi), c = v(xi, yi + 1), d = v(xi + 1, yi + 1);
    const u = sm(xf), w = sm(yf);
    return a + (b - a) * u + (c - a) * w + (a - b - c + d) * u * w;
  }
  function fbm(x, y, o) {
    let f = 0, amp = 0.5, fr = 1, n = 0;
    for (let i = 0; i < o; i++) { f += amp * n2(x * fr, y * fr); n += amp; amp *= 0.5; fr *= 2.03; }
    return f / n;
  }
  return { n2, fbm };
})();

// Shape of the land: gentle hills in the valley, mountains beyond it.
function rawHeight(x, z) {
  const r = Math.hypot(x, z);
  const flat = 0.45 + 0.55 * Math.min(1, r / 380);
  const hills = (Noise.fbm(x * 0.006 + 10, z * 0.006 + 10, 4) - 0.5) * 26 * flat;
  let ridge = 0;
  if (r > WORLD.valley - 40) {
    const k = (r - (WORLD.valley - 40)) / 280;
    ridge = Math.pow(k, 1.7) * 190 * (0.55 + 0.9 * Noise.fbm(x * 0.0045, z * 0.0045, 5));
  }
  return hills + ridge;
}

class World {
  constructor(scene) {
    this.scene = scene;
    this.blockers = [];   // meshes that stop shots
    this.boxes = [];      // { minX, maxX, minZ, maxZ, top } for movement
    this.rocks = [];      // { x, z, r, top }
    this.buildSky();
    this.buildTerrain();
    this.buildCover();
    this.buildTrees();
    this.buildSnow();
  }

  buildSky() {
    const sc = this.scene;
    sc.background = new THREE.Color('#aebdcc');
    sc.fog = new THREE.Fog('#b9c6d3', 260, 1250);
    const geo = new THREE.SphereGeometry(1600, 32, 16);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color('#5d7d9e') }, mid: { value: new THREE.Color('#b9c6d3') }, sun: { value: new THREE.Vector3(0.45, 0.35, -0.82).normalize() } },
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 top; uniform vec3 mid; uniform vec3 sun; varying vec3 vP; void main(){ float h = max(vP.y, 0.0); vec3 c = mix(mid, top, pow(h, 0.6)); float s = max(dot(vP, sun), 0.0); c += vec3(1.0,0.92,0.8) * (pow(s, 600.0) * 1.5 + pow(s, 12.0) * 0.25); gl_FragColor = linearToOutputTexel(vec4(c, 1.0)); }',
    });
    this.sky = new THREE.Mesh(geo, mat);
    sc.add(this.sky);

    sc.add(new THREE.HemisphereLight('#dce8f5', '#6f6a66', 0.75));
    const sun = new THREE.DirectionalLight('#fff1dc', 1.15);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const c = sun.shadow.camera;
    c.left = -110; c.right = 110; c.top = 110; c.bottom = -110; c.near = 10; c.far = 600;
    sun.shadow.bias = -0.0008;
    this.sunDir = new THREE.Vector3(0.45, 0.65, -0.62).normalize();
    sc.add(sun);
    sc.add(sun.target);
    this.sun = sun;
  }

  // Keep the shadow box centred on the action.
  follow(p) {
    this.sun.position.set(p.x + this.sunDir.x * 300, p.y + this.sunDir.y * 300, p.z + this.sunDir.z * 300);
    this.sun.target.position.copy(p);
    this.sky.position.set(p.x, 0, p.z);
  }

  buildTerrain() {
    const { size, seg } = WORLD;
    const geo = new THREE.PlaneGeometry(size, size, seg, seg);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const n = seg + 1;
    this.grid = new Float32Array(n * n);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const h = rawHeight(x, z);
      pos.setY(i, h);
      const gx = Math.round((x + size / 2) / size * seg), gz = Math.round((z + size / 2) / size * seg);
      this.grid[gz * n + gx] = h;
    }
    geo.computeVertexNormals();
    const nor = geo.attributes.normal;
    const col = new Float32Array(pos.count * 3);
    const snow = new THREE.Color('#eef3f7'), snowB = new THREE.Color('#c9d4de'), rock = new THREE.Color('#5c5f66'), dirt = new THREE.Color('#7a7068');
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i), ny = nor.getY(i);
      const patch = Noise.fbm(x * 0.02, z * 0.02, 3);
      c.copy(snow).lerp(snowB, Math.min(1, Math.max(0, (patch - 0.35) * 2)));
      const steep = Math.min(1, Math.max(0, (0.86 - ny) * 5));
      c.lerp(rock, steep);
      const r = Math.hypot(x, z);
      if (r < WORLD.valley && patch > 0.62) c.lerp(dirt, Math.min(0.6, (patch - 0.62) * 4));
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    this.scene.add(mesh);
    this.terrain = mesh;
  }

  // Height of the ground, interpolated from the same grid the mesh uses.
  groundY(x, z) {
    const { size, seg } = WORLD;
    const n = seg + 1;
    const fx = clamp((x + size / 2) / size * seg, 0, seg - 0.001), fz = clamp((z + size / 2) / size * seg, 0, seg - 0.001);
    const ix = Math.floor(fx), iz = Math.floor(fz), tx = fx - ix, tz = fz - iz;
    const a = this.grid[iz * n + ix], b = this.grid[iz * n + ix + 1], c = this.grid[(iz + 1) * n + ix], d = this.grid[(iz + 1) * n + ix + 1];
    return a + (b - a) * tx + (c - a) * tz + (a - b - c + d) * tx * tz;
  }

  // Distance along a ray until it goes under the ground (Infinity if never).
  terrainRay(o, d, max) {
    let prev = 0;
    const step = 4;
    for (let t = step; t <= max + step; t += step) {
      const tt = Math.min(t, max);
      const y = o.y + d.y * tt, g = this.groundY(o.x + d.x * tt, o.z + d.z * tt);
      if (y < g) {
        let lo = prev, hi = tt;
        for (let i = 0; i < 6; i++) {
          const m = (lo + hi) / 2;
          if (o.y + d.y * m < this.groundY(o.x + d.x * m, o.z + d.z * m)) hi = m; else lo = m;
        }
        return hi;
      }
      prev = tt;
      if (tt >= max) break;
    }
    return Infinity;
  }

  safe(x, z, r) {
    if (Math.hypot(x, z - 230) < 70 || Math.hypot(x, z + 230) < 70) return false;
    for (const b of this.boxes) if (x > b.minX - r && x < b.maxX + r && z > b.minZ - r && z < b.maxZ + r) return false;
    for (const k of this.rocks) if (Math.hypot(x - k.x, z - k.z) < k.r + r) return false;
    return true;
  }

  buildCover() {
    let s = 99;
    const R = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const concrete = new THREE.MeshStandardMaterial({ color: '#8d877f', roughness: 0.95 });
    const dark = new THREE.MeshStandardMaterial({ color: '#4d4945', roughness: 0.95 });
    const snowTop = new THREE.MeshLambertMaterial({ color: '#eef3f7' });
    const addBox = (x, z, w, h, d, mat, y0) => {
      const gy = y0 !== undefined ? y0 : Math.min(this.groundY(x - w / 2, z - d / 2), this.groundY(x + w / 2, z + d / 2), this.groundY(x, z)) - 1;
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, gy + h / 2, z);
      m.castShadow = true; m.receiveShadow = true;
      this.scene.add(m);
      this.blockers.push(m);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(w * 1.01, 0.5, d * 1.01), snowTop);
      cap.position.set(x, gy + h + 0.2, z);
      this.scene.add(cap);
      this.boxes.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, top: gy + h });
      return gy;
    };
    // Ruined buildings.
    const spots = [[-150, 40], [170, -30], [40, 150], [-60, -140], [260, 160], [-280, -90], [110, -190], [-210, 210]];
    for (const [x, z] of spots) {
      const w = 16 + R() * 18, d = 14 + R() * 16, h = 10 + R() * 16;
      const gy = addBox(x, z, w, h, d, R() < 0.5 ? concrete : dark);
      if (R() < 0.7) addBox(x + (R() - 0.5) * w * 0.6, z + d / 2 + 5, w * 0.5, h * 0.45, 6, concrete, gy);
    }
    // Boulders.
    const rockMat = new THREE.MeshStandardMaterial({ color: '#6c6e74', roughness: 1, flatShading: true });
    const geo = new THREE.DodecahedronGeometry(1, 0);
    for (let i = 0; i < 70; i++) {
      const a = R() * Math.PI * 2, r = 40 + R() * 380;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const size = 2.5 + R() * 6;
      if (!this.safe(x, z, size + 4)) continue;
      const m = new THREE.Mesh(geo, rockMat);
      m.scale.set(size * (0.8 + R() * 0.5), size * (0.55 + R() * 0.35), size * (0.8 + R() * 0.5));
      m.rotation.set(R() * 3, R() * 3, R() * 3);
      const gy = this.groundY(x, z);
      m.position.set(x, gy + size * 0.25, z);
      m.castShadow = true; m.receiveShadow = true;
      this.scene.add(m);
      this.blockers.push(m);
      const rock = { x, z, r: size * 0.9, top: gy + size * 0.8, hp: size * 7, mesh: m, size };
      m.userData.rock = rock;
      this.rocks.push(rock);
    }
  }

  buildTrees() {
    let s = 7;
    const R = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const pts = [];
    for (let i = 0; i < 900 && pts.length < 340; i++) {
      const a = R() * Math.PI * 2, r = 120 + R() * 560;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (Noise.fbm(x * 0.01 + 3, z * 0.01, 2) < 0.48) continue;
      if (!this.safe(x, z, 4)) continue;
      pts.push([x, z, 0.7 + R() * 0.8]);
    }
    const cone = new THREE.ConeGeometry(3.2, 11, 7);
    const cap = new THREE.ConeGeometry(1.9, 4.5, 7);
    const trunk = new THREE.CylinderGeometry(0.4, 0.5, 3, 5);
    const mk = (g, color) => new THREE.InstancedMesh(g, new THREE.MeshLambertMaterial({ color }), pts.length);
    const iC = mk(cone, '#2c4436'), iS = mk(cap, '#e9eef2'), iT = mk(trunk, '#4a3a2e');
    this.treeMeshes = [iC, iS, iT];
    this.trees = pts.map(([x, z, k]) => ({ x, z, k, gy: this.groundY(x, z), hp: 6 * k, state: 'up', t: 0, q: new THREE.Quaternion(), axis: new THREE.Vector3() }));
    this.trees.forEach((t, i) => this.placeTree(i));
    for (const im of [iC, iS, iT]) {
      im.castShadow = true;
      im.userData.trees = true;
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.scene.add(im);
    }
    // Trunk and crown stop shots while the tree stands.
    this.blockers.push(iC, iT);
  }

  // Position one tree's three pieces, rotated about its base when falling.
  placeTree(i) {
    const t = this.trees[i], k = t.k;
    const m4 = this._m4 || (this._m4 = new THREE.Matrix4());
    const sc = new THREE.Vector3(k, k, k), base = new THREE.Vector3(t.x, t.gy, t.z), off = new THREE.Vector3();
    const parts = [[2, 1.5], [0, 8], [1, 12.2]];
    for (const [mi, h] of parts) {
      off.set(0, h * k, 0).applyQuaternion(t.q).add(base);
      m4.compose(off, t.q, t.state === 'gone' ? sc.clone().setScalar(0.0001) : sc);
      this.treeMeshes[mi].setMatrixAt(i, m4);
      this.treeMeshes[mi].instanceMatrix.needsUpdate = true;
    }
  }

  // A tree falls away from whatever hit it.
  fellTree(i, from) {
    const t = this.trees[i];
    if (t.state !== 'up') return;
    t.state = 'falling';
    t.t = 0;
    const dir = new THREE.Vector3(t.x - from.x, 0, t.z - from.z);
    if (dir.lengthSq() < 0.01) dir.set(1, 0, 0);
    dir.normalize();
    t.axis.set(dir.z, 0, -dir.x);
    return t;
  }

  // Damage to scenery: trees fall, rocks shatter. Returns true if something broke.
  damageScenery(obj, instanceId, dmg, from, fx) {
    if (obj.userData.trees) {
      const t = this.trees[instanceId];
      if (!t || t.state !== 'up') return false;
      t.hp -= dmg;
      fx.sparks(new THREE.Vector3(t.x, t.gy + 5 * t.k, t.z), 3, '#c9a27a');
      if (t.hp <= 0) { this.fellTree(instanceId, from); Sfx.land(); return true; }
      return false;
    }
    const rock = obj.userData.rock;
    if (!rock || rock.hp <= 0) return false;
    rock.hp -= dmg;
    if (rock.hp > 0) { fx.dust(rock.mesh.position, 1); return false; }
    this.shatterRock(rock, fx);
    return true;
  }

  shatterRock(rock, fx) {
    rock.hp = 0;
    this.scene.remove(rock.mesh);
    this.blockers.splice(this.blockers.indexOf(rock.mesh), 1);
    this.rocks.splice(this.rocks.indexOf(rock), 1);
    const p = rock.mesh.position;
    fx.dust(p, 8);
    fx.boom(p, rock.size * 0.5, '#c8c2bb');
    for (let i = 0; i < 7; i++) {
      const c = new THREE.Mesh(rock.mesh.geometry, rock.mesh.material);
      c.scale.setScalar(rock.size * rand(0.15, 0.3));
      c.position.copy(p).add(new THREE.Vector3(rand(-1, 1), rand(0, 1), rand(-1, 1)).multiplyScalar(rock.size * 0.5));
      c.castShadow = true;
      fx.debrisFrom(c, new THREE.Vector3(rand(-8, 8), rand(2, 8), rand(-8, 8)), true);
    }
    Sfx.boom();
  }

  // Blast damage to scenery around a point.
  splashScenery(p, radius, dmg, fx) {
    this.trees.forEach((t, i) => {
      if (t.state === 'up' && Math.hypot(t.x - p.x, t.z - p.z) < radius + 2 && p.y < t.gy + 14 * t.k) {
        t.hp -= dmg;
        if (t.hp <= 0) this.fellTree(i, p);
      }
    });
    for (const r of this.rocks.slice()) {
      if (r.mesh.position.distanceTo(p) < radius + r.size) {
        r.hp -= dmg * 0.6;
        if (r.hp <= 0) this.shatterRock(r, fx);
      }
    }
  }

  // Mechs walking into trees knock them over.
  trample(pos, r) {
    this.trees.forEach((t, i) => {
      if (t.state === 'up' && Math.abs(t.x - pos.x) < r + 1.5 && Math.abs(t.z - pos.z) < r + 1.5 && Math.hypot(t.x - pos.x, t.z - pos.z) < r + 1) {
        this.fellTree(i, pos);
      }
    });
  }

  isLiveHit(h) {
    if (h.object.userData.trees) { const t = this.trees[h.instanceId]; return t && t.state === 'up'; }
    return true;
  }

  buildSnow() {
    const n = 1400;
    const geo = new THREE.BufferGeometry();
    const p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { p[i * 3] = rand(-90, 90); p[i * 3 + 1] = rand(0, 60); p[i * 3 + 2] = rand(-90, 90); }
    geo.setAttribute('position', new THREE.BufferAttribute(p, 3));
    const c = document.createElement('canvas'); c.width = c.height = 32;
    const g = c.getContext('2d'); const r = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, 32, 32);
    this.snow = new THREE.Points(geo, new THREE.PointsMaterial({ color: '#ffffff', size: 0.3, map: new THREE.CanvasTexture(c), transparent: true, opacity: 0.85, depthWrite: false }));
    this.scene.add(this.snow);
  }

  update(dt, center) {
    this.trees.forEach((t, i) => {
      if (t.state !== 'falling') return;
      t.t += dt;
      const a = Math.min(1, (t.t / 1.3) ** 2) * 1.5;
      t.q.setFromAxisAngle(t.axis, a);
      this.placeTree(i);
      if (t.t >= 1.3) { t.state = 'down'; t.t = 0; }
    });
    for (let i = 0; i < this.trees.length; i++) {
      const t = this.trees[i];
      if (t.state !== 'down') continue;
      t.t += dt;
      if (t.t > 12) { t.state = 'gone'; this.placeTree(i); }
    }
    const p = this.snow.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      let y = p.getY(i) - dt * 3.5;
      if (y < 0) y += 60;
      p.setY(i, y);
      p.setX(i, p.getX(i) + Math.sin((y + i) * 0.3) * dt * 0.6);
    }
    p.needsUpdate = true;
    this.snow.position.set(center.x, center.y - 10, center.z);
  }

  // Push a circle (x, z, r) out of buildings and boulders it is standing in.
  collide(pos, r, feetY) {
    for (const b of this.boxes) {
      if (feetY > b.top - 0.5) continue;
      if (pos.x > b.minX - r && pos.x < b.maxX + r && pos.z > b.minZ - r && pos.z < b.maxZ + r) {
        const dl = pos.x - (b.minX - r), dr = (b.maxX + r) - pos.x, dn = pos.z - (b.minZ - r), df = (b.maxZ + r) - pos.z;
        const m = Math.min(dl, dr, dn, df);
        if (m === dl) pos.x = b.minX - r; else if (m === dr) pos.x = b.maxX + r; else if (m === dn) pos.z = b.minZ - r; else pos.z = b.maxZ + r;
      }
    }
    for (const k of this.rocks) {
      if (feetY > k.top) continue;
      const dx = pos.x - k.x, dz = pos.z - k.z, d = Math.hypot(dx, dz), min = k.r + r;
      if (d < min && d > 0.001) { pos.x = k.x + dx / d * min; pos.z = k.z + dz / d * min; }
    }
    const rr = Math.hypot(pos.x, pos.z);
    if (rr > WORLD.arena) { pos.x *= WORLD.arena / rr; pos.z *= WORLD.arena / rr; }
  }

  // Is there cover within `dist` metres straight ahead? Used by the AI to steer.
  blockedAhead(x, z, yaw, dist) {
    for (let t = 6; t <= dist; t += 6) {
      const px = x + Math.sin(yaw) * t, pz = z + Math.cos(yaw) * t;
      for (const b of this.boxes) if (px > b.minX - 4 && px < b.maxX + 4 && pz > b.minZ - 4 && pz < b.maxZ + 4) return true;
      for (const k of this.rocks) if (Math.hypot(px - k.x, pz - k.z) < k.r + 4) return true;
    }
    return false;
  }
}
