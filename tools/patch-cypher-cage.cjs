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
