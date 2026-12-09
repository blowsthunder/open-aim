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
    return { node, mesh, material, spec: s, cy: node.position.y + (s.lift ?? 0) };
  });
  const update = () => {
    let any = false;
    for (const c of cages) {
      const band = cageBand(c.spec, time - c.node.at - (c.spec.delay ?? 0), c.cy);
      c.mesh.visible = !!band;
      if (!band) continue;
      any = true;
      const r = c.spec.radius ?? CAGE_RADIUS, height = band.y1 - band.y0;
      c.mesh.position.set(c.node.position.x, band.y0, c.node.position.z);
      c.mesh.scale.set(r, height, r);
      c.material.uniforms.uTime.value = time;
      c.material.uniforms.uHeight.value = height;
    }
    return any;
  };
  const draw = (renderer, camera) => {
    if (!update()) return;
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
    reset() { native?.reset?.(); for (const c of cages) c.mesh.visible = false; },
    dispose() {
      native?.dispose?.();
      for (const c of cages) c.material.dispose();
      geometry.dispose(); scene.clear();
    },
  };
}
