# Cypher Cyber Cage (Studio)

A Studio smoke that behaves like Cypher's Cyber Cage: an open-ended cylinder, not a ball. Use it to practice
one-way cages: you see the bots' feet under the cage while they can't see you.

## The numbers

From the official VALORANT wiki (Cyber Cage page, values confirmed against game files, PC):

| | |
| --- | --- |
| Radius | 3.72 m (7.44 m across) |
| Forming | 0.75 s |
| At full size | 6 s |
| Deactivating | 0.5 s (the top falls down to the bottom) |
| Shape | hollow cylinder, open top and bottom, centred on the point where it is activated |
| Slow | none (removed in patch 0.50) |

**Height is not published anywhere I could find.** The Studio uses 4 m above the activation point and 4 m below
it (8 m in all), a figure from a third-party guide. If you measure something else in the game, change
`CAGE_HALF_HEIGHT` in `app/site/local/cypher-cage.mjs` and `halfHeight` in `SMOKE_SPECS.cypher` in
`app/studio/drill.js` (keep both the same).

## How it blocks sight

- A bot's line of sight is blocked when it crosses the cage's **wall** between its bottom and its top.
- Two people both inside the cage see each other. A line that goes in through the open top and out through the
  wall is blocked; one that misses the wall (under it, over it, beside it) is not.
- In a drill with at least one cage, a bot sees you if it can see your **head, chest or legs** (without cages,
  bots still check your head only, as before). So a one-way only works when no part of you shows under the cage,
  like against a real player.
- The cage is drawn as a thin grey veil (fine strands, wisps, a hairline of light on its edges), but opaque
  (`WALL_OPACITY` 1) and with hard edges, so what you see matches what blocks sight. At 0.95 a bot inside the cage
  showed through as a faint silhouette, which the game hides.

## Effects and sounds

All synthesized (no game files), in the spirit of the game's cues:

- **Activation**: the wall flashes white as it grows, a ring of light runs along the floor out to the wall, the
  device at the activation point pulses, and you hear a click, a rising whoosh and a short hum.
- **Enemy walks through the wall** (in or out, within the wall's height): a cyan ripple spreads on the wall where it
  crossed, the wall flickers once, and you hear an electric buzz from that spot. It stays audible from far away so
  you never miss it. Moving around inside the cage, or walking under a raised cage, gives no cue.
- **Collapse**: a soft falling sweep.
- **Your own sounds**: put audio files in `<profile>/AimTrainer/cypher-sounds` (the game creates the folder with a
  `README.txt`; on Windows the profile is `%APPDATA%`, on macOS `~/Library/Application Support`). Names:
  `cage-activate`, `cage-cross`, `cage-end`, `wire-trip`, as `.mp3`, `.ogg` or `.wav` (4 MB at most, played up to 4 s).
  Each file replaces that synthesized sound; a missing one keeps the synthesized sound. Nothing is shipped with the
  game: you choose and supply the files. Restart the drill after changing them (`app/main.js` cypher-sounds-v1).
- Sounds follow the game's master volume. The effects are in `cypher-cage.mjs` (Drawing part), the sounds in
  `app/site/local/cypher-cage-audio.mjs` (`LEVEL` sets each one's loudness).

## Making a one-way drill in the Studio

1. Open the Studio (Creator in the top bar), make a new drill and pick a map.
2. In drill settings turn on **I can walk around** (and **I can die** if you want bots to punish you when the
   one-way fails).
3. Add the bots that will push or hold (a **Peek** or **Cross** bot coming through where your cage will be), and
   give them a rank under **Shoots back**.
4. Add a **Smoke**, click where the cage goes, then in its panel pick **Cypher cage** under **Whose smoke**.
5. **Activates**:
   - **At a set time**: it pops on its own at **Pops at** (seconds after the round starts, 0 = right away).
   - **Press F on it**: the cage is placed before the round and stays off (it blocks nothing). In the round you
     see it as a small hexagonal marker with a ring at its activation point. Aim at it (the ring turns white on
     the cage that will pop) and press your Use key (F by default, it follows your keybind). Each press activates
     one cage, the one closest to your crosshair, and its 0.75 s / 6 s / 0.5 s timeline starts at that moment.
     A cage counts as aimed at within 8 degrees of the crosshair or 1 m of your line of sight, up to 80 m away
     (`AIM_DEG`, `AIM_NEAR`, `AIM_RANGE` in `cypher-cage.mjs`).
     **Uses**: **Once per round** (like the game: it comes back when the round restarts or a checkpoint from before
     the activation is restored) or **Reusable** (practice only: once it has collapsed its marker comes back and F
     activates it again, as often as you like).
     **Seeing where it is**: a cage waiting for F shows a round icon at its activation point that you see through
     walls and smokes, the same size at any distance. Aim at one (the one F would activate) and its icon turns white
     with "Press F to activate" next to it. The label always says F, even if you rebound the Use key.
6. **Height off the floor**: where the cage is activated. Because the wall goes 4 m up **and** 4 m down from
   there, a cage on the floor (0 m) has no gap at all. Raise it above 4 m to open a gap under it: at 4.5 m the
   gap is 0.5 m, enough to see feet. In 3D, drag the white dot on top of the cage up or down. The real spots are
   cages thrown onto ledges, boxes or rails: put the cage on that object with **Floor** and add height if needed.
7. **Lasts**: seconds at full size. Far left = the game's 6 s. Longer is fine for practice (up to 30 min).
8. Save and **Play**. Stand where you would hold the one-way, crouch or move until you see feet under the
   cage, and check that the bot doesn't shoot you before you shoot it.

Tips:

- The 2D map shows the cage at its real size (grey circle, 7.44 m across). The 3D view shows the full cylinder,
  including the part below the activation point.
- Try the same spot at several heights: too low and you see nothing, too high and the bot sees your legs and
  fires.
- At most 8 smokes per drill (cages count as smokes).

## Files

- `app/site/local/cypher-cage.mjs`: numbers, the sight test and the drawing.
- `tools/patch-cypher-cage.cjs`: wires it into the game files, including the F activation (Use key, aiming,
  checkpoint rollback) and the sounds / crossing effect (`CnrSARj_.js`, `D_iGclxB.js`, `OkAdunfX.js`, both copies).
- `app/site/local/cypher-cage-audio.mjs`: the synthesized sounds (page side).
  Run `node tools/patch-cypher-cage.cjs` again after replacing those game files (safe to run twice).
- `app/studio/drill.js`, `studio.js`, `view3d.js`: the Studio side (the Cypher cage choice, 2D and 3D drawing,
  panel help).
