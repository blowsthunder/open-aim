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
// both wired by tools/patch-cypher-cage.cjs. Runs where the game runs (the worker in Worker mode).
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

// Simulation: right after SP() builds the scene smokes. F cages start dormant (never born).
export function cageArm(smokes) {
  for (const s of smokes) {
    if (!s.spec?.cage || s.trigger !== 'use') continue;
    s.dormant = 1; s.castTick = s.bornTick = Infinity;
    active().delete(s.id);
  }
}
// Simulation: the use key was pressed on this tick. Activates the dormant cage the player aims at best.
export function cageUse(smokes, eye, yaw, pitch, tick, dt) {
  const dir = look(yaw, pitch);
  let best = null, score = -Infinity;
  for (const s of smokes) {
    if (s.dormant !== 1 || s.bornTick !== Infinity) continue;
    const k = aimScore(eye, dir, s);
    if (k > score) { score = k; best = s; }
  }
  if (!best) return false;
  best.castTick = best.bornTick = tick;
  active().set(best.id, tick * dt);
  return true;
}
// Simulation: a checkpoint was restored to this tick. Cages activated after it are dormant again.
export function cageRewind(smokes, tick) {
  for (const s of smokes) {
    if (s.dormant !== 1 || s.bornTick === Infinity || s.bornTick <= tick) continue;
    s.castTick = s.bornTick = Infinity;
    active().delete(s.id);
  }
}

// ---- Drawing ----
// An original look (no game assets): a pale grey-white wall, solid so what you see is exactly what blocks sight,
// with slow moving vertical streaks, a brighter rim at the top and bottom edges and a darker inside face.
const VERTEX = `
varying vec2 vUv;
varying vec3 vN;
varying vec3 vView;
void main(){
  vUv = uv;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vN = normalize(mat3(modelMatrix) * normal);
  vView = cameraPosition - world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;
const FRAGMENT = `
uniform float uTime;
uniform float uHeight;
varying vec2 vUv;
varying vec3 vN;
varying vec3 vView;
float hash(float n){ return fract(sin(n) * 43758.5453); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  float n = i.x + i.y * 57.0;
  return mix(mix(hash(n), hash(n + 1.0), f.x), mix(hash(n + 57.0), hash(n + 58.0), f.x), f.y);
}
void main(){
  vec2 p = vec2(vUv.x * 48.0, vUv.y * uHeight * 1.5);
  float streak = noise(vec2(p.x, p.y * 0.15 - uTime * 0.35));
  float fine = noise(p * vec2(1.0, 0.6) + vec2(0.0, uTime * 0.8));
  float edge = vUv.y * uHeight, top = uHeight - edge;
  float rim = exp(-min(edge, top) * 3.0);
  vec3 base = mix(vec3(0.70, 0.74, 0.78), vec3(0.90, 0.93, 0.95), streak * 0.7 + fine * 0.3);
  float facing = abs(dot(normalize(vN), normalize(vView)));
  base *= 0.82 + 0.18 * facing;
  if (!gl_FrontFacing) base *= 0.72;
  base = mix(base, vec3(1.0), rim * 0.65);
  gl_FragColor = vec4(base, 1.0);
}`;

// Wraps the scene smoke renderer (native: the game's own vf result for the other agents, may be null) and adds the
// cages from props. spec(node) gives the node's smoke spec (aimSmokeSpec in CnrSARj_.js).
export function withCages(native, props, spec) {
  const nodes = (props ?? []).filter((p) => p.kind === 'smoke' && p.agent === 'cypher');
  if (!nodes.length) return native;
  const scene = new T.Scene();
  const geometry = new T.CylinderGeometry(1, 1, 1, 96, 1, true); // unit, open-ended; scaled per frame
  geometry.translate(0, .5, 0); // base at y 0 so scale.y is the height
  const markerBase = new T.CylinderGeometry(.2, .24, .08, 6); // dormant F cage
  const markerRing = new T.TorusGeometry(.34, .025, 8, 40).rotateX(Math.PI / 2);
  const markerBaseMat = new T.MeshBasicMaterial({ color: 0x2a3440, toneMapped: false });
  let time = 0, warmed = false;
  const cages = nodes.map((node) => {
    const material = new T.ShaderMaterial({
      vertexShader: VERTEX, fragmentShader: FRAGMENT, side: T.DoubleSide, toneMapped: false,
      uniforms: { uTime: { value: 0 }, uHeight: { value: 1 } },
    });
    const mesh = new T.Mesh(geometry, material);
    mesh.frustumCulled = false; mesh.visible = false; mesh.name = 'cypher-cage:' + node.id;
    scene.add(mesh);
    const s = spec(node) ?? CAGE_SPEC;
    const cage = { node, mesh, material, spec: s, cy: node.position.y + (s.lift ?? 0), marker: null };
    if (node.trigger === 'use') { // cypher-cage-use-v1: the dormant cage, a small device you aim at and press F
      const marker = new T.Group();
      marker.add(new T.Mesh(markerBase, markerBaseMat), new T.Mesh(markerRing, cage.ringMat = new T.MeshBasicMaterial({ color: 0x9fdcff, transparent: true, opacity: .8, depthWrite: false, toneMapped: false })));
      marker.position.set(node.position.x, cage.cy, node.position.z);
      marker.frustumCulled = false; marker.visible = false; marker.name = 'cypher-cage-dormant:' + node.id;
      scene.add(marker);
      cage.marker = marker;
    }
    return cage;
  });
  // cypher-cage-use-v1: dormant cages show as a hexagonal puck with a glowing ring at the activation point; the ring
  // turns white on the cage F would activate (same aim test as the simulation).
  const update = (camera) => {
    let any = false;
    const e = camera?.matrixWorld?.elements;
    const eye = e ? { x: e[12], y: e[13], z: e[14] } : null, dir = e ? { x: -e[8], y: -e[9], z: -e[10] } : null;
    let aimed = null, aimedScore = -Infinity;
    for (const c of cages) {
      const activatedAt = c.marker ? globalThis.__aimCageActive?.get(c.node.id) : undefined;
      const start = c.marker ? (activatedAt ?? Infinity) : c.node.at + (c.spec.delay ?? 0);
      if (c.marker) {
        c.marker.visible = activatedAt === undefined;
        if (c.marker.visible) {
          any = true;
          c.ringMat.color.setHex(0x9fdcff); c.ringMat.opacity = .55 + .25 * Math.sin(time * 4);
          const k = eye ? aimScore(eye, dir, { x: c.node.position.x, y: c.cy, z: c.node.position.z }) : -Infinity;
          if (k > aimedScore) { aimedScore = k; aimed = c; }
        }
      }
      const band = cageBand(c.spec, time - start, c.cy);
      c.mesh.visible = !!band;
      if (!band) continue;
      any = true;
      const r = c.spec.radius ?? CAGE_RADIUS, height = band.y1 - band.y0;
      c.mesh.position.set(c.node.position.x, band.y0, c.node.position.z);
      c.mesh.scale.set(r, height, r);
      c.material.uniforms.uTime.value = time;
      c.material.uniforms.uHeight.value = height;
    }
    if (aimed) { aimed.ringMat.color.setHex(0xffffff); aimed.ringMat.opacity = 1; }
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
    setTime(t) { time = t; native?.setTime?.(t); },
    render(renderer, camera) { native?.render?.(renderer, camera); draw(renderer, camera); },
    reset() { native?.reset?.(); for (const c of cages) { c.mesh.visible = false; if (c.marker) c.marker.visible = false; } },
    dispose() {
      native?.dispose?.();
      for (const c of cages) { c.material.dispose(); c.ringMat?.dispose(); }
      geometry.dispose(); markerBase.dispose(); markerRing.dispose(); markerBaseMat.dispose(); scene.clear();
    },
  };
}
