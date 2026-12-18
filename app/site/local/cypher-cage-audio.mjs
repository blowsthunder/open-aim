// Cypher cage sounds (cypher-cage-fx-v1, 10 Dec 2026). Page side: the game's audio object (class qp in OkAdunfX.js)
// calls playCypherCage(a, list, cam) from its playCypherCage method; in Worker mode the call is forwarded from the
// worker like playBotSounds. All sounds are synthesized here with Web Audio (no game files): they are cues in the
// spirit of the game, not copies of it.
//   activate  click, rising digital whoosh and a short hum (the cage forming)
//   cross     a harsh electric buzz (an enemy walked through the wall), loud even from far so you never miss it
//   end       a soft falling sweep (the cage collapsing)
//   wire      Trapwire tripped (cypher-wire-v1): a snap and a two-tone alarm, at full level wherever it is
// Your own files replace any of them (cypher-sounds-v1 below).
// list: [{ s: 'activate' | 'cross' | 'end' | 'wire', x, y, z, g }] (g: 0..1 level, distance already applied)
// cam: { p: [x, y, z], f: [x, y, z], u: [x, y, z] } listener position, forward and up
const LEVEL = { activate: .55, cross: .75, end: .3, wire: .7 };

// ---- cypher-sounds-v1 (18 Dec 2026, user): your own files instead of the synthesized sounds ----
// The player puts files in <profile>/AimTrainer/cypher-sounds (served by main.js at /api/local/cypher-sounds; nothing is
// shipped). A missing file, or one that fails to decode, keeps the synthesized sound below.
const FILE_OF = { activate: 'cage-activate', cross: 'cage-cross', end: 'cage-end', wire: 'wire-trip' };
const OWN_LEVEL = .8, OWN_MAX_SECONDS = 4;
// Decoded once when the page loads (an AudioBuffer can be played in any context), so even the first sound of a
// session is your file.
let ownLoading = null;
const own = new Map(); // name -> AudioBuffer
function loadOwn() {
  return (ownLoading ||= (async () => {
    try {
      const r = await fetch('/api/local/cypher-sounds', { cache: 'no-store' });
      if (!r.ok) return;
      const { sounds } = await r.json();
      const names = Object.entries(sounds || {}).filter(([, there]) => there).map(([n]) => n);
      if (!names.length || typeof OfflineAudioContext === 'undefined') return;
      const decoder = new OfflineAudioContext(1, 1, 48000);
      for (const name of names) {
        try {
          const f = await fetch('/api/local/cypher-sounds/' + name, { cache: 'no-store' });
          if (f.ok) own.set(name, await decoder.decodeAudioData(await f.arrayBuffer()));
        } catch (e) { console.warn('Cypher sound', name, e); }
      }
    } catch {}
  })());
}
if (typeof fetch === 'function' && typeof window !== 'undefined') loadOwn();
const ownBuffer = (kind) => own.get(FILE_OF[kind]) || null;

const noises = new WeakMap();
let voices = 0;

function noise(ctx) {
  let b = noises.get(ctx);
  if (b) return b;
  b = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  noises.set(ctx, b);
  return b;
}
function env(g, t, attack, peak, decay) {
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(1e-4, t + attack + decay);
}
function noiseSrc(ctx, t, dur) {
  const s = ctx.createBufferSource();
  s.buffer = noise(ctx); s.loop = true;
  s.start(t, Math.random() * .5); s.stop(t + dur);
  return s;
}
function osc(ctx, type, f, t, dur) {
  const o = ctx.createOscillator();
  o.type = type; o.frequency.setValueAtTime(f, t);
  o.start(t); o.stop(t + dur);
  return o;
}

const BUILD = {
  activate(ctx, out, t) {
    // click of the device opening
    const c = noiseSrc(ctx, t, .04), ch = ctx.createBiquadFilter(), cg = ctx.createGain();
    ch.type = 'highpass'; ch.frequency.value = 3500; env(cg, t, .002, .5, .035);
    c.connect(ch).connect(cg).connect(out);
    // whoosh rising as the wall grows
    const w = noiseSrc(ctx, t, .9), bp = ctx.createBiquadFilter(), wg = ctx.createGain();
    bp.type = 'bandpass'; bp.Q.value = 1.4;
    bp.frequency.setValueAtTime(260, t); bp.frequency.exponentialRampToValueAtTime(2600, t + .6);
    env(wg, t + .02, .08, .55, .75);
    w.connect(bp).connect(wg).connect(out);
    // digital hum, two detuned saws through a closing low-pass
    const lp = ctx.createBiquadFilter(), hg = ctx.createGain();
    lp.type = 'lowpass'; lp.frequency.setValueAtTime(1400, t); lp.frequency.exponentialRampToValueAtTime(300, t + 1);
    env(hg, t, .06, .22, 1);
    for (const f of [97, 146.5]) osc(ctx, 'sawtooth', f, t, 1.1).connect(lp);
    lp.connect(hg).connect(out);
    // short high shimmer on top
    const sh = osc(ctx, 'sine', 1180, t + .05, .3), sg = ctx.createGain();
    sh.frequency.exponentialRampToValueAtTime(1760, t + .25);
    env(sg, t + .05, .01, .08, .22);
    sh.connect(sg).connect(out);
    return 1.2;
  },
  cross(ctx, out, t) {
    // buzz: detuned saws, clipped, band-passed, chopped by a fast tremolo
    const shaper = ctx.createWaveShaper(), curve = new Float32Array(1024);
    for (let i = 0; i < curve.length; i++) { const x = i / 511.5 - 1; curve[i] = Math.tanh(x * 4); }
    shaper.curve = curve;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1300; bp.Q.value = .8;
    const trem = ctx.createGain(), lfo = osc(ctx, 'square', 38, t, .6), depth = ctx.createGain();
    trem.gain.value = .6; depth.gain.value = .4; lfo.connect(depth).connect(trem.gain);
    const g = ctx.createGain(); env(g, t, .004, .7, .5);
    for (const f of [174, 177.5, 349]) osc(ctx, 'sawtooth', f, t, .6).connect(shaper);
    shaper.connect(bp).connect(trem).connect(g).connect(out);
    // crackle
    const n = noiseSrc(ctx, t, .25), hp = ctx.createBiquadFilter(), ng = ctx.createGain();
    hp.type = 'highpass'; hp.frequency.value = 4200; env(ng, t, .002, .35, .2);
    n.connect(hp).connect(ng).connect(out);
    return .7;
  },
  wire(ctx, out, t) {
    // the wire snapping taut: a short bright noise tick
    const n = noiseSrc(ctx, t, .05), hp = ctx.createBiquadFilter(), ng = ctx.createGain();
    hp.type = 'highpass'; hp.frequency.value = 2500; env(ng, t, .001, .5, .045);
    n.connect(hp).connect(ng).connect(out);
    // two-tone alarm, twice: square waves through a soft low-pass
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3200; lp.connect(out);
    [[0, 1046], [.11, 784], [.24, 1046], [.35, 784]].forEach(([d, f]) => {
      const o = osc(ctx, 'square', f, t + .03 + d, .1), g = ctx.createGain();
      env(g, t + .03 + d, .005, .22, .09);
      o.connect(g).connect(lp);
    });
    return .6;
  },
  end(ctx, out, t) {
    const o = osc(ctx, 'triangle', 620, t, .5), g = ctx.createGain();
    o.frequency.exponentialRampToValueAtTime(170, t + .45);
    env(g, t, .02, .3, .45);
    o.connect(g).connect(out);
    const n = noiseSrc(ctx, t, .5), lp = ctx.createBiquadFilter(), ng = ctx.createGain();
    lp.type = 'lowpass'; lp.frequency.setValueAtTime(2400, t); lp.frequency.exponentialRampToValueAtTime(300, t + .45);
    env(ng, t, .02, .25, .45);
    n.connect(lp).connect(ng).connect(out);
    return .6;
  },
};

export function playCypherCage(a, list, cam) {
  if (!a?.context || !Array.isArray(list)) return;
  const ctx = a.context;
  if (ctx.state === 'closed') return;
  const L = ctx.listener, set = (q, v) => q.setTargetAtTime(v, ctx.currentTime, .005);
  if (cam?.p) {
    if (L.positionX) { set(L.positionX, cam.p[0]); set(L.positionY, cam.p[1]); set(L.positionZ, cam.p[2]); set(L.forwardX, cam.f[0]); set(L.forwardY, cam.f[1]); set(L.forwardZ, cam.f[2]); set(L.upX, cam.u[0]); set(L.upY, cam.u[1]); set(L.upZ, cam.u[2]); }
    else { L.setPosition(...cam.p); L.setOrientation(...cam.f, ...cam.u); }
  }
  for (const s of list) {
    const build = BUILD[s.s];
    if (!build || voices >= 8) continue;
    const t = ctx.currentTime + .005;
    const g = ctx.createGain();
    g.gain.value = (LEVEL[s.s] ?? .5) * Math.max(0, Math.min(1, s.g ?? 1));
    const pn = ctx.createPanner();
    pn.panningModel = 'HRTF'; pn.distanceModel = 'linear'; pn.rolloffFactor = 0; pn.refDistance = 1; pn.maxDistance = 1e4;
    if (pn.positionX) { pn.positionX.value = s.x; pn.positionY.value = s.y; pn.positionZ.value = s.z; } else pn.setPosition(s.x, s.y, s.z);
    g.connect(pn).connect(a.master);
    const mine = ownBuffer(s.s);
    let dur;
    if (mine) { // your file (cypher-sounds-v1)
      const src = ctx.createBufferSource();
      src.buffer = mine;
      g.gain.value = OWN_LEVEL * Math.max(0, Math.min(1, s.g ?? 1));
      dur = Math.min(mine.duration, OWN_MAX_SECONDS);
      if (mine.duration > OWN_MAX_SECONDS) g.gain.setTargetAtTime(0, t + OWN_MAX_SECONDS - .3, .08);
      src.connect(g); src.start(t); src.stop(t + dur);
    } else dur = build(ctx, g, t);
    voices++;
    setTimeout(() => { voices--; g.disconnect(); pn.disconnect(); }, (dur + .2) * 1000);
  }
}
