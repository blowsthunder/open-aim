// Cypher Trapwire (cypher-wire-v1, 10 Dec 2026): a Studio item, a wire between two anchors placed before the round.
//
// Numbers (wiki.playvalorant.com/en-us/Trapwire, PC): wire up to 15 m, anchors up to 20 m from Cypher (not used
// here: it is placed in the Studio), 0.7 s windup before it is active, a tripped enemy is slowed for 1.25 s and
// revealed, the wire re-arms 2 s after a trip, it stays until destroyed (bots never destroy it here, user: "it lasts
// infinitely if not destroyed", "no need to make the bot destroy the wire, he just has to be slowed").
// How much it slows is NOT published: WIRE_SLOW below is a guess (the bot moves at that fraction of its speed).
// Tether (pulled back to the anchor) is left out on purpose (user: just slowed).
//
// Reveal (user: "when an enemy crosses the tripwire it's revealed in red, even if there is a smoke in front of you"):
// the bot's own model is drawn in red on top of everything (smokes, cages and walls) for REVEAL seconds.
// Alert: a synthesized two-tone alarm (./cypher-cage-audio.mjs, 'wire').
//
// Data: a smoke prop { kind: 'smoke', agent: 'cypher', id, position: anchor A, wire: anchor B, at: when it is placed }
// (Studio item "Cypher trapwire", app/studio/drill.js). The simulation leaves it out of the smokes (no sight block).
// Wired by tools/patch-cypher-cage.cjs (cypher-wire-v1): CnrSARj_.js (wireArm, wireSlow in the bot move loop,
// wireRewind on checkpoint restore, drawing in the scene smoke renderer), OkAdunfX.js (wireFx in the game loop).
import * as T from '/studio/vendor/three.module.js';

export const WIRE_MAX = 15, WIRE_ARM = .7, WIRE_REARM = 2, WIRE_SLOW_TIME = 1.25, WIRE_SLOW = .35, REVEAL = 1.25;
const BODY = 1.8; // a bot trips the wire when the wire is between its feet and this height above them

export const isWire = (p) => p?.kind === 'smoke' && p.agent === 'cypher' && !!p.wire;

// ---------- Simulation (same thread as the renderer and the game loop hook) ----------
let wires = []; // { id, a, b, armTick, trips: [tick] }
let tickSeconds = 1 / 64; // seconds per tick (from wireArm)
const prev = new Map(); // actor id -> { x, y, z }

// Right after the scene smokes are built (SP). dt: seconds per tick.
export function wireArm(props, dt) {
  prev.clear(); tickSeconds = dt;
  wires = (props ?? []).filter(isWire).map((p) => ({
    id: p.id, a: { ...p.position }, b: { ...p.wire },
    armTick: Math.round(((p.at ?? 0) + WIRE_ARM) / dt), trips: [],
  }));
  return wires.length;
}

// Does the move p0 -> p1 (on the floor plane) cross the wire a -> b? Returns the wire's height there, or null.
function cross(p0, p1, a, b) {
  const rx = p1.x - p0.x, rz = p1.z - p0.z, sx = b.x - a.x, sz = b.z - a.z;
  const den = rx * sz - rz * sx;
  if (Math.abs(den) < 1e-9) return null;
  const qx = a.x - p0.x, qz = a.z - p0.z;
  const t = (qx * sz - qz * sx) / den, u = (qx * rz - qz * rx) / den;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return a.y + (b.y - a.y) * u;
}

// Bot move loop, once per bot per tick, before it moves: trips the wire when the bot crossed it since last tick,
// and returns the speed factor (WIRE_SLOW while slowed, else 1). The trip is stored on the bot (aimWireTick) so it is
// saved in checkpoints and seen in the snapshots (wireFx, drawing).
export function wireSlow(bot, tick, dt) {
  if (!wires.length || !bot?.position) return 1;
  const p = { x: bot.position.x + (bot.offset?.x ?? 0), y: bot.position.y + (bot.offset?.y ?? 0), z: bot.position.z + (bot.offset?.z ?? 0) };
  const last = prev.get(bot.id);
  prev.set(bot.id, p);
  if (bot.alive !== false && last && Math.hypot(p.x - last.x, p.z - last.z) < 3) { // a jump of 3 m+ is a respawn, not a step
    for (const w of wires) {
      const lastTrip = w.trips.length ? w.trips[w.trips.length - 1] : -Infinity;
      if (tick < w.armTick || (tick - lastTrip) * dt < WIRE_REARM) continue;
      const y = cross(last, p, w.a, w.b);
      if (y === null || y < Math.min(last.y, p.y) - .05 || y > Math.max(last.y, p.y) + BODY) continue;
      w.trips.push(tick);
      bot.aimWireTick = tick; bot.aimWireId = w.id;
      break;
    }
  }
  return bot.aimWireTick !== undefined && bot.alive !== false && tick >= bot.aimWireTick && (tick - bot.aimWireTick) * dt < WIRE_SLOW_TIME ? WIRE_SLOW : 1;
}

// A checkpoint was restored to this tick: trips after it are undone (the bots' own aimWireTick comes back with them).
export function wireRewind(tick) {
  prev.clear();
  for (const w of wires) while (w.trips.length && w.trips[w.trips.length - 1] > tick) w.trips.pop();
}

// ---------- Game loop (OkAdunfX.js, next to the cage's cageFx): alert sound and who to reveal ----------
const reveal = new Map(); // actor id -> { x, y, z, until (render seconds), crouch }
const heard = new Map(); // actor id -> last aimWireTick we played the alert for
let fxTick = -1, now = 0;
// cypher-wire-mesh-v1: the game draws revealed bots with their own model in red (CnrSARj_.js __aimWireXray, fed by
// revealIds from the game loop). The red copy is drawn in the game's main pass, where the bots' shared bone texture
// works, and writes the nearest depth. The Omen smoke ignores depth, so the red parts are drawn again after the
// smokes here (wireParts).
// Once that runs, the capsule fallback below is not drawn.
let meshReveal = false;
let parts = []; // the revealed bots' red parts (game meshes), drawn again after the smokes
export function wireParts(list) { parts = list; }
export function revealIds() {
  meshReveal = true;
  const ids = [];
  for (const [id, r] of reveal) if (now <= r.until) ids.push(id);
  return ids.length ? ids : null;
}

export function wireFx(audio, snap, t, m) {
  if (!snap?.actors || !wires.length) { if (!wires.length) { reveal.clear(); heard.clear(); } return; }
  if (snap.tick === fxTick) return;
  if (snap.tick < fxTick) { reveal.clear(); heard.clear(); } // checkpoint / replay went back
  fxTick = snap.tick;
  const out = [];
  for (const a of snap.actors) {
    if (!a?.position) continue;
    const p = { x: a.position.x + (a.offset?.x ?? 0), y: a.position.y + (a.offset?.y ?? 0), z: a.position.z + (a.offset?.z ?? 0) };
    const k = a.aimWireTick;
    if (k !== undefined && heard.get(a.id) !== k && snap.tick - k < 30) {
      heard.set(a.id, k);
      out.push({ s: 'wire', ...p, y: p.y + 1 });
      reveal.set(a.id, { ...p, until: now + REVEAL });
    }
    const r = reveal.get(a.id);
    if (r) {
      if (a.alive === false || now > r.until) reveal.delete(a.id);
      else Object.assign(r, p);
    }
  }
  if (out.length && audio?.playCypherCage) {
    const cam = m ? { p: [m[12], m[13], m[14]], f: [-m[8], -m[9], -m[10]], u: [m[4], m[5], m[6]] } : null;
    for (const s of out) s.g = 1; // an alert: full level wherever it is
    try { audio.playCypherCage(out, cam); } catch {}
  }
}

// ---------- Drawing: the wires and the red reveal (wraps the scene smoke renderer, like withCages) ----------
export function withWires(native, props) {
  const nodes = (props ?? []).filter(isWire);
  if (!nodes.length) return native;
  const scene = new T.Scene();
  const wireMat = new T.MeshBasicMaterial({ color: 0xbfefff, transparent: true, opacity: .9, toneMapped: false });
  const trippedMat = new T.MeshBasicMaterial({ color: 0xff3b3b, transparent: true, opacity: .95, toneMapped: false });
  const anchorMat = new T.MeshBasicMaterial({ color: 0x2a3440, toneMapped: false });
  const lightMat = new T.MeshBasicMaterial({ color: 0x9fdcff, toneMapped: false });
  const thread = new T.CylinderGeometry(.008, .008, 1, 6, 1, true).rotateX(Math.PI / 2); // along z, scaled to length
  const anchorGeo = new T.BoxGeometry(.12, .12, .06), lightGeo = new T.SphereGeometry(.025, 8, 6);
  let time = 0;
  const items = nodes.map((n) => {
    const a = new T.Vector3(n.position.x, n.position.y, n.position.z), b = new T.Vector3(n.wire.x, n.wire.y, n.wire.z);
    const len = a.distanceTo(b);
    const line = new T.Mesh(thread, wireMat);
    line.position.copy(a).add(b).multiplyScalar(.5); line.scale.set(1, 1, Math.max(.01, len)); line.lookAt(b);
    line.frustumCulled = false; line.visible = false;
    scene.add(line);
    const ends = [a, b].map((p) => {
      const g = new T.Group();
      g.add(new T.Mesh(anchorGeo, anchorMat));
      const l = new T.Mesh(lightGeo, lightMat); l.position.z = .04; g.add(l);
      g.position.copy(p); g.lookAt(p.x === a.x && p.z === a.z ? b : a); g.frustumCulled = false; g.visible = false;
      scene.add(g);
      return g;
    });
    return { n, line, ends, at: (n.at ?? 0) + WIRE_ARM };
  });
  // Red reveal fallback (only if the game's red model reveal is not wired): body capsule + head, drawn over everything.
  const revealMat = new T.MeshBasicMaterial({ color: 0xff2a2a, transparent: true, opacity: .75, depthTest: false, depthWrite: false, toneMapped: false });
  const bodyGeo = new T.CapsuleGeometry(.26, .95, 4, 12), headGeo = new T.SphereGeometry(.15, 12, 10);
  const pool = [];
  const figure = (i) => {
    if (pool[i]) return pool[i];
    const g = new T.Group();
    const body = new T.Mesh(bodyGeo, revealMat); body.position.y = .26 + .95 / 2 + .05;
    const head = new T.Mesh(headGeo, revealMat); head.position.y = 1.62;
    body.renderOrder = head.renderOrder = 999;
    g.add(body, head); g.frustumCulled = false; g.visible = false;
    scene.add(g);
    return (pool[i] = g);
  };
  const update = () => {
    let any = false;
    for (const it of items) {
      const armed = time >= it.at;
      it.line.visible = armed; for (const e of it.ends) e.visible = time >= it.at - WIRE_ARM;
      if (!armed) continue;
      any = true;
      const w = wires.find((x) => x.id === it.n.id);
      const last = w?.trips.length ? w.trips[w.trips.length - 1] : null;
      const sinceTrip = last === null ? Infinity : time - last * tickSeconds;
      it.line.material = sinceTrip < WIRE_REARM ? trippedMat : wireMat; // red while it re-arms
    }
    let i = 0;
    for (const r of reveal.values()) {
      if (meshReveal || now > r.until) continue; // the real model is drawn red by the game
      const g = figure(i++);
      g.position.set(r.x, r.y, r.z); g.visible = true;
      any = true;
    }
    for (; i < pool.length; i++) pool[i].visible = false;
    if (parts.length) any = true;
    revealMat.opacity = .6 + .2 * Math.sin(time * 12);
    return any;
  };
  return {
    smokePoolStats: () => native?.smokePoolStats?.() ?? null,
    get ready() { return native ? native.ready : true; },
    setNodes(n) { native?.setNodes?.(n); },
    prepare(renderer, camera) { return native?.prepare?.(renderer, camera) ?? Promise.resolve(); },
    setTime(t) { time = now = t; native?.setTime?.(t); },
    render(renderer, camera) {
      native?.render?.(renderer, camera);
      if (!update()) return;
      const clear = renderer.autoClear;
      renderer.autoClear = false;
      try {
        renderer.render(scene, camera);
        for (const p of parts) renderer.render(p, camera); // the red bots again, over the smokes
      } finally { renderer.autoClear = clear; }
    },
    reset() { native?.reset?.(); reveal.clear(); heard.clear(); parts = []; for (const g of pool) g.visible = false; },
    dispose() {
      native?.dispose?.();
      for (const m of [wireMat, trippedMat, anchorMat, lightMat, revealMat]) m.dispose();
      for (const g of [thread, anchorGeo, lightGeo, bodyGeo, headGeo]) g.dispose();
      scene.clear();
    },
  };
}
