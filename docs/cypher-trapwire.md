# Cypher Trapwire (Studio)

A wire between two anchors, placed before the round. A bot that walks through it is slowed and its own model is
shown in red on top of everything (smokes, cages, walls), and you hear an alarm. It stays all round and re-arms after each trip.

## The numbers

From the official VALORANT wiki (Trapwire page, PC):

| | |
| --- | --- |
| Longest wire | 15 m |
| Windup before it is active | 0.7 s |
| Slow on trip | 1.25 s |
| Re-arms after a trip | 2 s |
| Lasts | until destroyed (bots never destroy it here) |

**Not published:** how much it slows. The trainer uses `WIRE_SLOW` 0.35 (the bot moves at 35% of its speed; measured
in a test run: 3.4 m/s down to about 1.6 m/s, the bot's own acceleration smooths it). The red reveal lasts `REVEAL`
1.25 s. Both are in `app/site/local/cypher-wire.mjs`. The tether (pulled back to the anchor) and the 3 m enemy
detection are left out.

## Making a drill

1. In the Studio add a **Smoke** and pick **Cypher trapwire** under **Whose smoke**. It starts as a 6 m wire.
2. In 2D, drag its two end squares to the anchors (a doorway, a choke). Dragging the wire's middle moves it whole.
3. **Arms at**: seconds after the round starts (active 0.7 s later). **Height at end 1** and **Height at end 2**: each
   anchor has its own height (0.3 m, ankle, by default), like in the game where each end sticks where you aim, so the
   wire can slope. A bot trips it when the wire is between its feet and its head where it crosses.
4. Give bots routes that go through it (**Runs across**, **Peek**, **Patrol**).
5. Play: when a bot trips it you hear the alarm, the wire turns red while it re-arms, and the bot's model is drawn
   in red, even behind a smoke or a wall, while it is slowed.

## Files

- `app/site/local/cypher-wire.mjs`: numbers, trip test, slow, red reveal and drawing.
- Red reveal: the bot's parts get a red clone of their own material (`__aimWireRedSet` in `CnrSARj_.js`, so the
  game's skinning still works), ignoring walls, and are drawn again after the smokes (the Omen smoke is blended over
  the scene without a depth test). A red capsule is the fallback if that part of the patch is missing.
- `app/site/local/cypher-cage-audio.mjs`: the alarm (`wire`), synthesized, no game files.
- `tools/patch-cypher-cage.cjs` (cypher-wire-v1): wires it into `CnrSARj_.js` (bot move loop, checkpoint rollback,
  drawing), `OkAdunfX.js` (alarm and reveal) and `D_iGclxB.js` (scene checker), both copies.
- `app/studio/drill.js`, `studio.js`, `view3d.js`: the Studio item.
