// Cypher Cyber Cage as a Studio smoke (9 Dec 2026, cypher-cage-v1). Safe to run again.
// The cage itself (numbers, sight test, drawing) is app/site/local/cypher-cage.mjs. This wires it into
// CnrSARj_.js (simulation + scene smoke renderer):
//  1. import the module
//  2. JQ (smoke specs): add cypher, an open-ended cylinder instead of a ball
//  3. aimSmokeSpec: a Studio "Lasts" on a cage is its time at full size (forming time added on top)
//  4. cC (scene smokes block a bot's sight): a cage blocks a line only where it crosses the cage's wall
//  5. + 6. bots' canSee (tE): in a drill with a cage, a bot sees you if it sees your head, chest OR legs, so a
//     one-way only works when no part of you shows under the cage (without cages: head only, as before)
//  7. vf (scene smoke renderer): cages are drawn by the module, the other agents' smokes by the game as before
//  8. D_iGclxB.js (scene checker): "cypher" is an allowed smoke agent
// Usage: node tools/patch-cypher-cage.cjs   (patches app/site/next/js and app/site/_assets/r20261021-1/next/js)
const fs = require("fs"), path = require("path");
const ROOT = path.join(__dirname, "..", "app", "site");
const DIRS = ["next/js", "_assets/r20261021-1/next/js"];
const MARK = "/* cypher-cage-v1 */";
const EDITS = [
  ["/* player-smoke-pool-v1 */",
    MARK + "import {CAGE_SPEC as aimCageSpec,cageBlocks as aimCageBlocks,withCages as aimWithCages} from '/local/cypher-cage.mjs';/* player-smoke-pool-v1 */"],
  ["expandCurve:iQ,contractCurve:rQ,contractInTelegraph:!0}},xg=",
    "expandCurve:iQ,contractCurve:rQ,contractInTelegraph:!0},cypher:aimCageSpec},xg="],
  ["return s&&n.life>0?{...s,life:Math.min(1800,n.life)/* studio-30min */}:s",
    "return s&&n.life>0?{...s,life:Math.min(1800,n.life)+(s.cage?s.expand:0)/* studio-30min */}:s"],
  ["function cC(A,g,D,w){for(const B of A){const C=B.radius*VP(B,g);",
    "function cC(A,g,D,w){for(const B of A){if(B.spec.cage){if(aimCageBlocks(B.spec,(g-B.bornTick)/XA,B.x,B.y,B.z,D,w))return!0;continue}const C=B.radius*VP(B,g);"],
  ["W=SP(A.props),nA=W.length>0;",
    "W=SP(A.props),nA=W.length>0,__aimCageOn=W.some(s=>s.spec.cage);"],
  ["tE=c=>{const G=OA(n,a),x=G.x-c.x,",
    "tE=c=>{if(__aimCageOn){for(const p of[OA(n,a),ME(\"body\"),ME(\"legs\")])if(__aimTE(c,p))return!0;return!1}return __aimTE(c,OA(n,a))},__aimTE=(c,G)=>{const x=G.x-c.x,"],
  ["function vf(A,g){const D=Df(A);if(D.length===0)return null;",
    "function vf(A,g){return aimWithCages(__aimVfNative(A,g),A,aimSmokeSpec)}function __aimVfNative(A,g){const D=Df(A).filter(t=>t.agent!==\"cypher\");if(D.length===0)return null;"],
];
for (const dir of DIRS) {
  const file = path.join(ROOT, dir, "CnrSARj_.js");
  let s = fs.readFileSync(file, "utf8");
  if (s.includes(MARK)) { console.log(`${dir}/CnrSARj_.js: already patched`); continue; }
  for (const [from, to] of EDITS) {
    const n = s.split(from).length - 1;
    if (n !== 1) throw new Error(`${dir}/CnrSARj_.js: found ${n} times instead of once: ${from.slice(0, 60)}`);
    s = s.replace(from, () => to);
  }
  fs.writeFileSync(file, s);
  console.log(`${dir}/CnrSARj_.js: patched`);
}
// 8. D_iGclxB.js (scene checker, also used by the Studio before saving): allow agent "cypher" on smoke props.
const LIST_FROM = 'Q=["brimstone","omen","astra","clove","miks","jett"]';
const LIST_TO = 'Q=["brimstone","omen","astra","clove","miks","jett","cypher"/* cypher-cage-v1 */]';
for (const dir of DIRS) {
  const file = path.join(ROOT, dir, "D_iGclxB.js");
  const s = fs.readFileSync(file, "utf8");
  if (s.includes(LIST_TO)) { console.log(`${dir}/D_iGclxB.js: already patched`); continue; }
  if (s.split(LIST_FROM).length !== 2) throw new Error(`${dir}/D_iGclxB.js: smoke agent list not found exactly once`);
  fs.writeFileSync(file, s.replace(LIST_FROM, LIST_TO));
  console.log(`${dir}/D_iGclxB.js: patched`);
}

// ---- cypher-cage-use-v1 (9 Dec 2026): cages placed before the round, activated with F while looking at them ----
//  9. import the activation helpers
// 10. SP: keep each smoke's prop id and trigger
// 11. right after SP: F cages start dormant (aimCageArm)
// 12. requestUse (the use key, F by default): also accepted while a dormant cage is left
// 13. step: on a use press, activate the dormant cage you aim at (before drops / ropes get the press)
// 14. restoreState (checkpoint rollback): cages activated after the restored tick are dormant again
// 15. D_iGclxB.js scene checker: smoke props may have trigger "use"
const MARK2 = "/* cypher-cage-use-v1 */";
const EDITS2 = [
  ["import {CAGE_SPEC as aimCageSpec,cageBlocks as aimCageBlocks,withCages as aimWithCages} from '/local/cypher-cage.mjs';",
    MARK2 + "import {CAGE_SPEC as aimCageSpec,cageBlocks as aimCageBlocks,withCages as aimWithCages,cageArm as aimCageArm,cageUse as aimCageUse,cageRewind as aimCageRewind} from '/local/cypher-cage.mjs';"],
  ["return{x:g.position.x,y:g.position.y+D.lift,z:g.position.z,castTick:w",
    "return{id:g.id,trigger:g.trigger,x:g.position.x,y:g.position.y+D.lift,z:g.position.z,castTick:w"],
  ["__aimCageOn=W.some(s=>s.spec.cage);",
    "__aimCageOn=W.some(s=>s.spec.cage),__aimCageArmed=aimCageArm(W);"],
  ["requestUse(){return l.length===0&&JA.length===0||_()?!1:(VA=!0,!0)}",
    "requestUse(){if(__aimCageOn&&!_()&&W.some(s=>s.dormant===1&&s.bornTick===1/0))return VA=!0,!0;return l.length===0&&JA.length===0||_()?!1:(VA=!0,!0)}"],
  ["b=q!==null&&(n.twPhase??0)===yg,wA=VA&&JA.length>0",
    "b=q!==null&&(n.twPhase??0)===yg,__aimCageHit=VA&&__aimCageOn&&!b&&aimCageUse(W,OA(n,a),n.yaw,n.pitch,U,AA)&&(VA=!1,!0),wA=VA&&JA.length>0"],
  ["U=G.tick,MD=G.nextActorId",
    "U=G.tick,aimCageRewind(W,G.tick),MD=G.nextActorId"],
];
const CHECK2 = [
  ['Tt=new Set(["kind","id","name","position","agent","at","team","life"])',
    'Tt=new Set(["kind","id","name","position","agent","at","team","life","trigger"/* cypher-cage-use-v1 */])'],
  [',Object.keys(t).some(s=>!Tt.has(s))&&n("Not a valid scene file")}',
    ',t.trigger!==void 0&&(t.trigger!=="use"||t.agent!=="cypher")&&n("Not a valid scene file"),Object.keys(t).some(s=>!Tt.has(s))&&n("Not a valid scene file")}'],
];
function apply(file, mark, edits) {
  let s = fs.readFileSync(file, "utf8");
  const name = path.relative(ROOT, file);
  if (s.includes(mark)) { console.log(`${name}: ${mark} already patched`); return; }
  for (const [from, to] of edits) {
    const n = s.split(from).length - 1;
    if (n !== 1) throw new Error(`${name}: found ${n} times instead of once: ${from.slice(0, 60)}`);
    s = s.replace(from, () => to);
  }
  fs.writeFileSync(file, s);
  console.log(`${name}: ${mark} patched`);
}
for (const dir of DIRS) {
  apply(path.join(ROOT, dir, "CnrSARj_.js"), MARK2, EDITS2);
  apply(path.join(ROOT, dir, "D_iGclxB.js"), "cypher-cage-use-v1", CHECK2);
}

// ---- cypher-cage-fx-v1 (10 Dec 2026): cage sounds and the enemy-crossing effect ----
// OkAdunfX.js (page and game loop glue, both copies):
// 16. import the page-side sound player (/local/cypher-cage-audio.mjs) and the game-loop hook (cageFx)
// 17. the game's audio object (class qp) gets playCypherCage(list, cam), next to playBotSounds; in Worker mode the
//     worker's audio proxy forwards any method, so the same call reaches the page
// 18. game loop, after the copycat sounds: cageFx (enemies walking through a cage wall: ripple + cross cue)
const MARK3 = "/* cypher-cage-fx-v1 */";
const EDITS3 = [
  ["import {copycatSoundEvents as __aimCcSounds,playCopycatSounds as __aimCcPlay} from '/local/copycat-audio.mjs';",
    MARK3 + "import {playCypherCage as __aimCagePlay} from '/local/cypher-cage-audio.mjs';import {cageFx as __aimCageFx} from '/local/cypher-cage.mjs';import {copycatSoundEvents as __aimCcSounds,playCopycatSounds as __aimCcPlay} from '/local/copycat-audio.mjs';"],
  ["playBotSounds(list,cam){/* copycat-jett-arms-v1 */",
    "playCypherCage(list,cam){const a=this.ensure();if(a)__aimCagePlay(a,list,cam)}playBotSounds(list,cam){/* copycat-jett-arms-v1 */"],
  ["__aimCcSounds(re,ce,Fe,r.camera.matrixWorld.elements)/* copycat-jett-arms-v1 */",
    "__aimCcSounds(re,ce,Fe,r.camera.matrixWorld.elements)/* copycat-jett-arms-v1 */,__aimCageFx(re,ce,Fe,r.camera.matrixWorld.elements)"],
];
for (const dir of DIRS) apply(path.join(ROOT, dir, "OkAdunfX.js"), MARK3, EDITS3);

// ---- cypher-cage-reuse-v1 (10 Dec 2026): Studio "Reusable" F cages (activate again after each collapse) ----
// 19. import cageReady
// 20. SP: keep the prop's reuse flag
// 21. requestUse: accept F while some cage can be activated (a dormant one, or a reusable one that has collapsed)
// 22. D_iGclxB.js scene checker: smoke props may have reuse: true, only with trigger "use"
const MARK4 = "/* cypher-cage-reuse-v1 */";
const EDITS4 = [
  ["cageRewind as aimCageRewind} from '/local/cypher-cage.mjs';",
    "cageRewind as aimCageRewind,cageReady as aimCageReady} from '/local/cypher-cage.mjs';" + MARK4],
  ["trigger:g.trigger,x:g.position.x", "trigger:g.trigger,reuse:g.reuse===!0,x:g.position.x"],
  ["W.some(s=>s.dormant===1&&s.bornTick===1/0)", "aimCageReady(W,U,AA)"],
];
const CHECK4 = [
  ['"trigger"/* cypher-cage-use-v1 */])', '"trigger"/* cypher-cage-use-v1 */,"reuse"/* cypher-cage-reuse-v1 */])'],
  [',t.trigger!==void 0&&(t.trigger!=="use"||t.agent!=="cypher")&&n("Not a valid scene file"),',
    ',t.trigger!==void 0&&(t.trigger!=="use"||t.agent!=="cypher")&&n("Not a valid scene file"),t.reuse!==void 0&&(t.reuse!==!0||t.trigger!=="use")&&n("Not a valid scene file"),'],
];
for (const dir of DIRS) {
  apply(path.join(ROOT, dir, "CnrSARj_.js"), MARK4, EDITS4);
  apply(path.join(ROOT, dir, "D_iGclxB.js"), "cypher-cage-reuse-v1", CHECK4);
}
