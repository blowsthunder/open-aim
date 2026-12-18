// Cypher Cyber Cage (cypher-cage-v1, 9 Dec 2026): a Studio smoke that is an open-ended cylinder, not a ball.
//
// Numbers (wiki.playvalorant.com/en-us/Cyber_Cage, "confirmed against game files", PC):
//  - radius 3.72 m
//  - 0.75 s to form, 6 s at full size, 0.5 s to deactivate (7.25 s in all)
//  - hollow, open top and bottom, centred on the point where it was activated, so it reaches as far below that
//    point as above it (it goes into the floor when activated on the ground)
//  - no slow (removed in patch 0.50), blocks sight only
// Height: NOT published. HALF_HEIGHT below (4 m up + 4 m down = 8 m) comes from a third-party guide; change it here
// if you measure something else in the game. The Studio reads the same value (app/studio/drill.js SMOKE_SPECS).
//
// Sight: a line is blocked when it crosses the cage's wall (the side of the cylinder) between its bottom and top.
// So both people inside the cage see each other, a line through the open top and out the bottom is not blocked,
// and a cage raised high enough leaves a gap under it (the one-way).
//
// Used by the simulation (CnrSARj_.js, cC: bots' sight) and drawn by the scene smoke renderer (CnrSARj_.js, vf),
// both wired by tools/patch-cypher-cage.cjs. Runs where the game runs (the worker in Worker mode). The look, the
// activation and enemy-crossing effects and the sound cues are in the Drawing part below (cypher-cage-fx-v1).
import * as T from '/studio/vendor/three.module.js';

export const CAGE_RADIUS = 3.72, CAGE_HALF_HEIGHT = 4;
export const CAGE_FORM = .75, CAGE_FULL = 6, CAGE_COLLAPSE = .5;
// The game's smoke spec shape (JQ in CnrSARj_.js). life counts from when it starts forming, like the other smokes.
export const CAGE_SPEC = {
  delay: 0, expand: CAGE_FORM, life: CAGE_FORM + CAGE_FULL, contract: CAGE_COLLAPSE, telegraph: 0,
  radius: CAGE_RADIUS, lift: 0, cage: 1, halfHeight: CAGE_HALF_HEIGHT,
  expandCurve: [[0, 0], [1, 1]], contractCurve: [[0, 1], [1, 0]],
};

// Bottom and top of the wall at t seconds after it starts forming, or null when there is no wall.
// Forming: the wall grows up and down from its middle. Deactivating: the top falls to the bottom.
export function cageBand(spec, t, cy) {
  const h = spec.halfHeight ?? CAGE_HALF_HEIGHT, form = spec.expand ?? CAGE_FORM;
  const life = spec.life ?? CAGE_FORM + CAGE_FULL, collapse = spec.contract ?? CAGE_COLLAPSE;
  if (!(t >= 0) || t >= life + collapse) return null;
  if (t < form) { const s = 1 - (1 - t / form) ** 2; return s < .02 ? null : { y0: cy - h * s, y1: cy + h * s }; }
  if (t < life) return { y0: cy - h, y1: cy + h };
  const left = 1 - (t - life) / collapse;
  return left < .02 ? null : { y0: cy - h, y1: cy - h + 2 * h * left };
}

// Does the segment from -> to cross the cage's wall?
export function cageBlocks(spec, t, cx, cy, cz, from, to) {
  const band = cageBand(spec, t, cy);
  if (!band) return false;
  const r = spec.radius ?? CAGE_RADIUS;
  const ox = from.x - cx, oz = from.z - cz, dx = to.x - from.x, dz = to.z - from.z, dy = to.y - from.y;
  const a = dx * dx + dz * dz, b = 2 * (ox * dx + oz * dz), c = ox * ox + oz * oz - r * r;
  if (a < 1e-9) return false; // straight up or down: runs along the wall, never through it
  const disc = b * b - 4 * a * c;
  if (disc < 0) return false;
  const q = Math.sqrt(disc);
  for (const k of [(-b - q) / (2 * a), (-b + q) / (2 * a)]) {
    if (k < 0 || k > 1) continue;
    const y = from.y + dy * k;
    if (y >= band.y0 && y <= band.y1) return true;
  }
  return false;
}

// ---- Activated with F (cypher-cage-use-v1) ----
// A cage with trigger "use" is placed before the round and stays dormant (blocks nothing) until you look at it and
// press the use key (F by default). Each press activates the one cage you aim at best; its 0.75 s / 6 s / 0.5 s
// timeline starts on that tick. A cage counts as aimed at when it is within AIM_DEG of the crosshair, or within
// AIM_NEAR metres of the line you look along (so far cages are not too small a target), and at most AIM_RANGE away.
export const AIM_DEG = 8, AIM_NEAR = 1, AIM_RANGE = 80;
// Seconds each F cage was activated, by prop id. Written by the simulation and read by the renderer; both run on
// the same thread (the worker in Worker mode, the page otherwise).
const active = () => (globalThis.__aimCageActive ??= new Map());

// Look direction from yaw / pitch, the game's convention (fC in CnrSARj_.js).
function look(yaw, pitch) {
  const c = Math.cos(pitch);
  return { x: -Math.sin(yaw) * c, y: Math.sin(pitch), z: -Math.cos(yaw) * c };
}
// How well the crosshair points at p from eye: a score (larger is better), or -Infinity when it doesn't.
export function aimScore(eye, dir, p) {
  const dx = p.x - eye.x, dy = p.y - eye.y, dz = p.z - eye.z, d = Math.hypot(dx, dy, dz);
  if (d < 1e-6 || d > AIM_RANGE) return -Infinity;
  const along = dx * dir.x + dy * dir.y + dz * dir.z;
  if (along <= 0) return -Infinity;
  const cos = along / d, off = Math.sqrt(Math.max(0, d * d - along * along));
  return cos >= Math.cos(AIM_DEG * Math.PI / 180) || off <= AIM_NEAR ? cos : -Infinity;
}

// cypher-cage-reuse-v1 (10 Dec 2026): a cage with reuse (Studio "Reusable", not how the game works) goes back to
// dormant once it has collapsed, and F activates it again, as often as you like. Without reuse: once per round.
// Seconds from activation until a cage has fully collapsed (spec.life already includes the forming time).
const cageSpan = (spec) => (spec?.life ?? CAGE_FORM + CAGE_FULL) + (spec?.contract ?? CAGE_COLLAPSE);
// Can F activate this cage on this tick?
const cageFree = (s, tick, dt) => s.dormant === 1 && (s.bornTick === Infinity || (s.reuse === true && (tick - s.bornTick) * dt >= cageSpan(s.spec)));

// Simulation: right after SP() builds the scene smokes. F cages start dormant (never born).
export function cageArm(smokes) {
  for (const s of smokes) {
    if (!s.spec?.cage || s.trigger !== 'use') continue;
    s.dormant = 1; s.castTick = s.bornTick = Infinity; s.uses = [];
    active().delete(s.id);
  }
}
// Simulation (requestUse): is there a cage F could activate now?
export function cageReady(smokes, tick, dt) {
  return smokes.some((s) => cageFree(s, tick, dt));
}
// Simulation: the use key was pressed on this tick. Activates the dormant cage the player aims at best.
export function cageUse(smokes, eye, yaw, pitch, tick, dt) {
  const dir = look(yaw, pitch);
  let best = null, score = -Infinity;
  for (const s of smokes) {
    if (!cageFree(s, tick, dt)) continue;
    const k = aimScore(eye, dir, s);
    if (k > score) { score = k; best = s; }
  }
  if (!best) return false;
  best.castTick = best.bornTick = tick; best.dt = dt;
  (best.uses ??= []).push(tick);
  active().set(best.id, tick * dt);
  return true;
}
// Simulation: a checkpoint was restored to this tick. Activations after it are undone (the cage is back to its
// previous activation, or dormant).
export function cageRewind(smokes, tick) {
  for (const s of smokes) {
    if (s.dormant !== 1 || !s.uses?.length) continue;
    while (s.uses.length && s.uses[s.uses.length - 1] > tick) s.uses.pop();
    const last = s.uses.length ? s.uses[s.uses.length - 1] : Infinity;
    s.castTick = s.bornTick = last;
    if (last === Infinity) active().delete(s.id); else active().set(s.id, last * (s.dt ?? 0));
  }
}

// ---- Drawing (cypher-cage-fx-v1, 10 Dec 2026: thinner look, activation burst, enemy-crossing ripple, sounds) ----
// An original look (no game assets) in the spirit of the game's cage: a thin, cool grey veil made of fine vertical
// strands and slow wisps, faint rising scan lines, a hairline of light on its top and bottom edges and a small device
// glowing at the activation point. The wall is opaque (WALL_OPACITY) with hard edges, so what you see matches what
// blocks the bots' sight. Tested 10 Dec 2026: at .95 a bot inside the cage showed as a faint silhouette, which the
// game hides, so keep it at 1 for one-way practice.
export const WALL_OPACITY = 1;
// Activating: the wall flashes white, a ring of light runs out along the floor to the wall and the device pulses.
// An enemy walking through the wall (inside <-> outside, within the wall's height): a cyan ripple spreads on the wall
// where it crossed, the whole wall flickers once, and you hear the cross cue. Sounds: ./cypher-cage-audio.mjs.
const RIPPLES = 4;
const VERTEX = `
varying vec2 vUv;
varying vec3 vN;
varying vec3 vView;
varying float vY;
void main(){
  vUv = uv;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vY = world.y;
  vN = normalize(mat3(modelMatrix) * normal);
  vView = cameraPosition - world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;
const FRAGMENT = `
uniform float uTime;
uniform float uHeight;
uniform float uAge;
uniform float uRadius;
uniform float uOpacity;
uniform float uFlicker;
uniform vec4 uRip[${RIPPLES}];
varying vec2 vUv;
varying vec3 vN;
varying vec3 vView;
varying float vY;
float hash(float n){ return fract(sin(n) * 43758.5453); }
// p.x wraps every 'period' cells, so the texture has no seam where the cylinder closes (u 1 -> 0)
float noise(vec2 p, float period){
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  float x0 = mod(i.x, period), x1 = mod(i.x + 1.0, period), y = i.y * 57.0;
  return mix(mix(hash(x0 + y), hash(x1 + y), f.x), mix(hash(x0 + y + 57.0), hash(x1 + y + 57.0), f.x), f.y);
}
void main(){
  float edge = vUv.y * uHeight, top = uHeight - edge, m = min(edge, top);
  // fine vertical strands drifting up, wide soft wisps over them
  float strands = noise(vec2(vUv.x * 260.0, edge * 0.5 - uTime * 0.3), 260.0);
  float hair = noise(vec2(vUv.x * 620.0, edge * 2.0 - uTime * 0.9), 620.0);
  float wisp = noise(vec2(vUv.x * 26.0 + uTime * 0.04, edge * 0.7 - uTime * 0.45), 26.0);
  float facing = abs(dot(normalize(vN), normalize(vView)));
  vec3 col = mix(vec3(0.56, 0.60, 0.65), vec3(0.86, 0.89, 0.93), wisp * 0.55 + strands * 0.35 + hair * 0.1);
  // faint scan lines rising up the wall
  col += smoothstep(0.985, 1.0, sin(edge * 3.0 - uTime * 1.6) * 0.5 + 0.5) * 0.035 * wisp;
  col *= 0.86 + 0.14 * facing;
  if (!gl_FrontFacing) col *= 0.8;
  // hairline of light on the top and bottom edges
  col = mix(col, vec3(0.94, 0.98, 1.0), exp(-m * 18.0) * 0.85);
  // activation: white flash fading out, and a band of light running along the growing edges
  col = mix(col, vec3(0.88, 0.96, 1.0), exp(-uAge * 3.2) * 0.6);
  col += vec3(0.5, 0.75, 0.9) * exp(-m * 5.0) * exp(-uAge * 2.0) * 0.5;
  // enemy crossing: expanding cyan rings on the wall where it crossed
  float rip = 0.0;
  for (int i = 0; i < ${RIPPLES}; i++) {
    vec4 r = uRip[i];
    if (r.w < 0.5) continue;
    float du = abs(vUv.x - r.x); du = min(du, 1.0 - du);
    float d = length(vec2(du * 6.2831853 * uRadius, vY - r.y));
    float a = r.z;
    float w = (d - a * 4.5) * 2.6;
    float ring = exp(-w * w) * exp(-a * 1.8);
    float core = exp(-d * d * 0.35) * exp(-a * 3.0);
    rip += 1.6 * (ring + core) * (0.75 + 0.25 * sin(uTime * 80.0 + d * 9.0));
  }
  col = mix(col, vec3(0.3, 0.88, 1.0), clamp(rip, 0.0, 1.0) * 0.9);
  col = mix(col, vec3(0.7, 0.95, 1.0), uFlicker * 0.45);
  float alpha = mix(uOpacity, 1.0, pow(1.0 - facing, 2.0));
  alpha = max(alpha, clamp(rip, 0.0, 1.0));
  gl_FragColor = vec4(col, alpha);
}`;

// Shared between the renderer (withCages) and the game loop hook (cageFx); both run on the game thread.
let renderTime = 0;
let live = []; // cages with a wall this frame: { id, x, z, r, y0, y1 }
const ripples = new Map(); // cage id -> [{ u, y, t0 }]
const crossing = new Map(); // cage id + '|' + actor id -> { inside, t }
let fxTick = -1;

function camOf(m) { return m ? { p: [m[12], m[13], m[14]], f: [-m[8], -m[9], -m[10]], u: [m[4], m[5], m[6]] } : null; }
// Sound events to the page (the game's audio object; forwarded to the page in Worker mode).
function sound(audio, list, m) {
  if (!list.length) return;
  const cam = camOf(m);
  for (const s of list) {
    const d = cam ? Math.hypot(s.x - cam.p[0], s.y - cam.p[1], s.z - cam.p[2]) : 0;
    s.g = s.s === 'cross' ? Math.max(.45, 1 - d / 60) : Math.max(.15, 1 - d / 50); // the cross cue stays audible from far
  }
  try { audio?.playCypherCage?.(list, cam); } catch {}
}

// Game loop (OkAdunfX.js, next to the copycat sounds), once per sim tick: enemies walking through a cage wall.
// snap.actors are the bots (all enemies); position is at the feet.
export function cageFx(audio, snap, now, m) {
  if (!snap?.actors) return;
  if (snap.tick === fxTick) return;
  if (snap.tick < fxTick) crossing.clear(); // a checkpoint or replay went back
  fxTick = snap.tick;
  if (!live.length) { crossing.clear(); return; }
  const ids = new Set(live.map((c) => c.id));
  for (const k of crossing.keys()) if (!ids.has(k.slice(0, k.lastIndexOf('|')))) crossing.delete(k);
  const out = [];
  for (const c of live) {
    for (const a of snap.actors) {
      if (!a?.position) continue;
      const key = c.id + '|' + a.id;
      if (a.alive === false) { crossing.delete(key); continue; }
      const x = a.position.x + (a.offset?.x ?? 0), y = a.position.y + (a.offset?.y ?? 0), z = a.position.z + (a.offset?.z ?? 0);
      const dx = x - c.x, dz = z - c.z, dist = Math.hypot(dx, dz), inside = dist < c.r;
      const st = crossing.get(key);
      if (!st) { crossing.set(key, { inside, t: -1e9 }); continue; } // already there when the wall came up: no cue
      if (st.inside === inside) continue;
      st.inside = inside;
      if (y + 1.8 < c.y0 || y > c.y1 || renderTime - st.t < .3) continue; // under / over the wall, or just did
      st.t = renderTime;
      const u = ((Math.atan2(dx, dz) / (2 * Math.PI)) % 1 + 1) % 1; // the cylinder's u (CylinderGeometry: x = sin, z = cos)
      const hy = Math.min(c.y1 - .3, Math.max(c.y0 + .3, y + 1.1));
      const list = ripples.get(c.id) ?? [];
      list.push({ u, y: hy, t0: renderTime });
      while (list.length > RIPPLES) list.shift();
      ripples.set(c.id, list);
      const k = dist > 1e-3 ? c.r / dist : 0;
      out.push({ s: 'cross', x: c.x + dx * k, y: hy, z: c.z + dz * k });
    }
  }
  sound(audio, out, m);
}

// ---- cypher-cage-icon-v1 (18 Dec 2026, user): where a cage waiting for F is, seen through walls ----
// Each dormant F cage gets an original icon (a ring around a small hexagon) drawn on top of everything, the same size
// on screen at any distance. On the one your crosshair picks (the cage F would activate, same aim test as the
// simulation) the icon turns white and a label "Press F to activate" shows next to it. F is the default Use key; a
// rebound key still works but the label says F.
const ICON_SIZE = .06, LABEL_HEIGHT = .032, LABEL_TEXT = 'to activate', LABEL_KEY = 'F';
function makeCanvas(w, h) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas'); c.width = w; c.height = h; return c;
}
function hexPath(g, cx, cy, r) {
  g.beginPath();
  for (let i = 0; i < 6; i++) { const a = Math.PI / 6 + i * Math.PI / 3; g[i ? 'lineTo' : 'moveTo'](cx + r * Math.cos(a), cy + r * Math.sin(a)); }
  g.closePath();
}
function iconTexture(aimed) {
  const c = makeCanvas(128, 128), g = c.getContext('2d'), col = aimed ? '#ffffff' : '#9fdcff';
  g.shadowColor = aimed ? 'rgba(255,255,255,.9)' : 'rgba(80,208,255,.8)'; g.shadowBlur = 10;
  g.lineWidth = 7; g.strokeStyle = col;
  g.beginPath(); g.arc(64, 64, 50, 0, Math.PI * 2); g.stroke();
  g.shadowBlur = 0; g.fillStyle = 'rgba(12,16,36,.65)'; hexPath(g, 64, 64, 25); g.fill();
  g.lineWidth = 5; g.strokeStyle = col; hexPath(g, 64, 64, 25); g.stroke();
  g.fillStyle = col; g.fillRect(60, 50, 8, 28); // the cage's wall, as a bar in the middle
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t;
}
function labelTexture() {
  const c = makeCanvas(512, 96), g = c.getContext('2d');
  g.fillStyle = 'rgba(12,16,36,.82)'; g.beginPath(); g.roundRect ? g.roundRect(4, 8, 504, 80, 16) : g.rect(4, 8, 504, 80); g.fill();
  g.fillStyle = '#ffffff'; g.beginPath(); g.roundRect ? g.roundRect(22, 22, 52, 52, 8) : g.rect(22, 22, 52, 52); g.fill();
  g.fillStyle = '#0c1024'; g.font = 'bold 38px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(LABEL_KEY, 48, 49);
  g.fillStyle = '#ffffff'; g.font = 'bold 34px sans-serif'; g.textAlign = 'left'; g.fillText('Press ' + LABEL_KEY + ' ' + LABEL_TEXT, 92, 49);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t;
}

// Wraps the scene smoke renderer (native: the game's own vf result for the other agents, may be null) and adds the
// cages from props. spec(node) gives the node's smoke spec (aimSmokeSpec in CnrSARj_.js).
export function withCages(native, props, spec) {
  const nodes = (props ?? []).filter((p) => p.kind === 'smoke' && p.agent === 'cypher' && !p.wire); // wires: cypher-wire.mjs
  if (!nodes.length) return native;
  const scene = new T.Scene();
  const geometry = new T.CylinderGeometry(1, 1, 1, 128, 1, true); // unit, open-ended; scaled per frame
  geometry.translate(0, .5, 0); // base at y 0 so scale.y is the height
  // the device at the activation point: a hexagonal puck with a glowing ring (also the F target while dormant)
  const markerBase = new T.CylinderGeometry(.2, .24, .08, 6);
  const markerRing = new T.TorusGeometry(.34, .025, 8, 40).rotateX(Math.PI / 2);
  const markerBaseMat = new T.MeshBasicMaterial({ color: 0x2a3440, toneMapped: false });
  // activation burst: a flat ring of light running out to the wall
  const burstGeo = new T.RingGeometry(.92, 1, 128).rotateX(-Math.PI / 2);
  // cypher-cage-icon-v1: shared icon / label textures, made only when the drill has F cages
  const anyUse = nodes.some((n) => n.trigger === 'use');
  const iconTex = anyUse ? [iconTexture(false), iconTexture(true)] : null, labelTex = anyUse ? labelTexture() : null;
  const sprite = (map, w, h) => {
    const m = new T.SpriteMaterial({ map, transparent: true, depthTest: false, depthWrite: false, sizeAttenuation: false, toneMapped: false });
    const sp = new T.Sprite(m); sp.scale.set(w, h, 1); sp.renderOrder = 20; sp.frustumCulled = false; sp.visible = false;
    return sp;
  };
  let time = 0, warmed = false, lastTime = 0;
  const cages = nodes.map((node) => {
    const uniforms = {
      uTime: { value: 0 }, uHeight: { value: 1 }, uAge: { value: 99 }, uRadius: { value: CAGE_RADIUS },
      uOpacity: { value: WALL_OPACITY }, uFlicker: { value: 0 },
      uRip: { value: Array.from({ length: RIPPLES }, () => new T.Vector4(0, 0, 0, 0)) },
    };
    const wall = (side, order) => {
      const material = new T.ShaderMaterial({
        vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms, side, transparent: true, depthWrite: false, toneMapped: false,
      });
      const mesh = new T.Mesh(geometry, material);
      mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = order; mesh.name = 'cypher-cage:' + node.id;
      scene.add(mesh);
      return mesh;
    };
    const back = wall(T.BackSide, 1), front = wall(T.FrontSide, 2); // far side first, then near side
    const s = spec(node) ?? CAGE_SPEC;
    const cage = { node, back, front, uniforms, spec: s, cy: node.position.y + (s.lift ?? 0), on: false, ended: false, lastT: -Infinity };
    const marker = new T.Group();
    marker.add(new T.Mesh(markerBase, markerBaseMat), new T.Mesh(markerRing, cage.ringMat = new T.MeshBasicMaterial({ color: 0x9fdcff, transparent: true, opacity: .8, depthWrite: false, toneMapped: false })));
    marker.position.set(node.position.x, cage.cy, node.position.z);
    marker.frustumCulled = false; marker.visible = false; marker.renderOrder = 3; marker.name = 'cypher-cage-device:' + node.id;
    scene.add(marker);
    cage.marker = marker;
    if (node.trigger === 'use') { // cypher-cage-icon-v1
      cage.icon = sprite(iconTex[0], ICON_SIZE, ICON_SIZE);
      cage.label = sprite(labelTex, LABEL_HEIGHT * 512 / 96, LABEL_HEIGHT);
      cage.label.center.set(-.12 * ICON_SIZE / (LABEL_HEIGHT * 512 / 96) - .05, .5); // to the right of the icon
      for (const sp of [cage.icon, cage.label]) { sp.position.set(node.position.x, cage.cy + .35, node.position.z); scene.add(sp); }
    }
    cage.burstMat = new T.MeshBasicMaterial({ color: 0xbfefff, transparent: true, opacity: 0, depthWrite: false, toneMapped: false, blending: T.AdditiveBlending, side: T.DoubleSide });
    cage.burst = new T.Mesh(burstGeo, cage.burstMat);
    cage.burst.position.set(node.position.x, cage.cy + .03, node.position.z);
    cage.burst.frustumCulled = false; cage.burst.visible = false; cage.burst.renderOrder = 4;
    scene.add(cage.burst);
    return cage;
  });
  const update = (camera) => {
    let any = false;
    const e = camera?.matrixWorld?.elements;
    const eye = e ? { x: e[12], y: e[13], z: e[14] } : null, dir = e ? { x: -e[8], y: -e[9], z: -e[10] } : null;
    let aimed = null, aimedScore = -Infinity;
    const nowLive = [], sounds = [];
    if (time < lastTime - .05) { ripples.clear(); for (const c of cages) { c.on = false; c.ended = false; } } // went back
    lastTime = time;
    for (const c of cages) {
      const isUse = c.node.trigger === 'use';
      const activatedAt = isUse ? globalThis.__aimCageActive?.get(c.node.id) : undefined;
      const span = cageSpan(c.spec);
      const dormant = isUse && (activatedAt === undefined || (c.node.reuse === true && time - activatedAt >= span)); // reuse: back after collapsing
      const start = isUse ? (activatedAt ?? Infinity) : c.node.at + (c.spec.delay ?? 0);
      const t = time - start, r = c.spec.radius ?? CAGE_RADIUS, life = c.spec.life ?? CAGE_FORM + CAGE_FULL;
      const band = cageBand(c.spec, t, c.cy);
      const p = { x: c.node.position.x, y: c.cy, z: c.node.position.z };
      // sounds: once when it comes up (not when joining late), once when it starts to collapse
      if (t < c.lastT - .05) { c.on = false; c.ended = false; }
      c.lastT = t;
      if (band && !c.on) { c.on = true; if (t < .4) sounds.push({ s: 'activate', ...p }); }
      if (band && !c.ended && t >= life) { c.ended = true; if (t < life + .3) sounds.push({ s: 'end', ...p }); }
      if (!band && t < 0) { c.on = false; c.ended = false; }
      // device: dormant (F target, ring pulses, white when aimed at) or active (steady glow, pulse on activation)
      c.marker.visible = dormant || !!band;
      if (c.icon) { c.icon.visible = dormant; c.icon.material.map = iconTex[0]; c.label.visible = false; } // aimed one below
      if (c.marker.visible) {
        any = true;
        if (dormant) {
          c.ringMat.color.setHex(0x9fdcff); c.ringMat.opacity = .55 + .25 * Math.sin(time * 4);
          const k = eye ? aimScore(eye, dir, p) : -Infinity;
          if (k > aimedScore) { aimedScore = k; aimed = c; }
        } else {
          c.ringMat.color.setHex(0xbfefff); c.ringMat.opacity = .7 + .3 * Math.exp(-t * 3);
        }
      }
      // burst ring: runs from the device to the wall in 0.35 s, fades by 0.6 s
      const bt = t;
      c.burst.visible = bt >= 0 && bt < .6;
      if (c.burst.visible) {
        const s = r * (1 - (1 - Math.min(1, bt / .35)) ** 3);
        c.burst.scale.set(Math.max(.01, s), 1, Math.max(.01, s));
        c.burstMat.opacity = .9 * (1 - bt / .6);
        any = true;
      }
      c.back.visible = c.front.visible = !!band;
      if (!band) continue;
      any = true;
      const height = band.y1 - band.y0;
      for (const mesh of [c.back, c.front]) { mesh.position.set(p.x, band.y0, p.z); mesh.scale.set(r, height, r); }
      const u = c.uniforms;
      u.uTime.value = time; u.uHeight.value = height; u.uAge.value = Math.max(0, t); u.uRadius.value = r;
      // ripples from enemies crossing (cageFx), newest last; the wall flickers once on each
      const list = (ripples.get(c.node.id) ?? []).filter((q) => time - q.t0 < 1.6 && time >= q.t0);
      ripples.set(c.node.id, list);
      let flicker = 0;
      for (let i = 0; i < RIPPLES; i++) {
        const q = list[i];
        if (q) { u.uRip.value[i].set(q.u, q.y, time - q.t0, 1); flicker = Math.max(flicker, Math.exp(-(time - q.t0) * 8)); }
        else u.uRip.value[i].set(0, 0, 0, 0);
      }
      u.uFlicker.value = flicker;
      nowLive.push({ id: c.node.id, x: p.x, z: p.z, r, y0: band.y0, y1: band.y1 });
    }
    live = nowLive;
    if (aimed) {
      aimed.ringMat.color.setHex(0xffffff); aimed.ringMat.opacity = 1;
      if (aimed.icon && aimedScore > -Infinity) { aimed.icon.material.map = iconTex[1]; aimed.label.visible = true; } // cypher-cage-icon-v1
    }
    if (sounds.length) sound(globalThis.__aimGameAudioRef, sounds, e);
    return any;
  };
  const draw = (renderer, camera) => {
    if (!update(camera)) return;
    const clear = renderer.autoClear;
    renderer.autoClear = false;
    try { renderer.render(scene, camera); } finally { renderer.autoClear = clear; }
  };
  return {
    smokePoolStats: () => native?.smokePoolStats?.() ?? null,
    get ready() { return native ? native.ready : true; },
    setNodes(n) { native?.setNodes?.(n); },
    prepare(renderer, camera) {
      if (!warmed) { warmed = true; try { renderer.compile(scene, camera); } catch {} }
      return native?.prepare?.(renderer, camera) ?? Promise.resolve();
    },
    setTime(t) { time = renderTime = t; native?.setTime?.(t); },
    render(renderer, camera) { native?.render?.(renderer, camera); draw(renderer, camera); },
    reset() {
      native?.reset?.();
      live = []; ripples.clear(); crossing.clear();
      for (const c of cages) { c.back.visible = c.front.visible = c.marker.visible = c.burst.visible = false; if (c.icon) c.icon.visible = c.label.visible = false; c.on = c.ended = false; c.lastT = -Infinity; }
    },
    dispose() {
      native?.dispose?.();
      live = []; ripples.clear(); crossing.clear();
      for (const c of cages) { c.back.material.dispose(); c.front.material.dispose(); c.ringMat.dispose(); c.burstMat.dispose(); c.icon?.material.dispose(); c.label?.material.dispose(); }
      for (const t of [...(iconTex || []), labelTex]) t?.dispose();
      geometry.dispose(); markerBase.dispose(); markerRing.dispose(); markerBaseMat.dispose(); burstGeo.dispose(); scene.clear();
    },
  };
}
