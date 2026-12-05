---
kind: game
engine: three.js
---

# Small Magic

Touchscreen edition of **Small Magic by Blendi / Patch**, based on the MIT-licensed v2.2.1 release.
[Original game](https://patch.gg/play/blendi/small-magic) · [Upstream source](https://git.patch.gg/blendi/small-magic) · [Play this version](https://LouisYang841.github.io/small-magic-touch/)

Staff magic in a painted meadow, in two ways.

- **The duel:** one wizard against one, with another player on Patch (a friend by a link, or a quick match) or
  against a rival the game makes. Lightning, fire, a ward, a wall of stone, an explosion, frost and a dash; best of
  three rounds.
- **The sandbox:** alone, with nine spells, from a fire bolt to a tornado, a black hole, the stopping and winding
  back of time, and the Cleave, a line drawn across the view that cuts everything along it; a hamlet whose
  buildings and trees really come apart; and ground that breaks with them: an explosion leaves a crater that stones come to rest in, the Cleave
  leaves a small ravine where it meets the meadow, and on the hill at the north end it takes the whole top off:
  that slides away with its grass still on it and breaks into blocks that can be climbed,
  cut again and blasted. R puts it all back.

The world is drawn by code: there are no models or textures in it. What is painted or recorded: the spell
medallions and the frame of the life bar, the wizard every player is seen as, the title's music, and recordings laid
over the sound. **The wizard and the recordings are not in this repo** (below); without the wizard a copy of it is
the sandbox alone.

![The explosion being gathered over the keep](docs/rune-circles.jpg)

## Touchscreen version

This repository starts from **v2.2.1** (commit `5a8fc4bbdfa75313a2bbb36ab4ffc66a2df4c1a7`), the MIT-licensed release.
Later upstream releases use the Patch licence and are not part of this repository.

Run `npm ci`, `npm run build`, then `npm run serve:lan`. On a phone using the same Wi-Fi, open port 5551 at your computer's Wi-Fi IPv4 address. Turn the phone sideways to play. Returning to portrait pauses the game and closes the camera. Touch controls release on touch cancellation, focus loss, pause and rotation.

The included source runs the sandbox without the separately licensed wizard and additional sound recordings
(see MISSING_ASSETS.md). Those assets have not been fetched for this version.

`npm run test:touch` checks simultaneous touch actions and interrupted gestures in a DOM simulation.
A physical phone playthrough is still needed to assess GPU support, performance and control placement.

The included GitHub Actions workflow tests, builds and publishes to GitHub Pages on pushes to `main`.
For manual hosting, publish the contents of `dist/`; the build uses relative paths, including under a repository subpath.
Preserve LICENSE.txt, LICENCE-NOTES.md, the library notices, and asset credits in that folder.
This permission applies to this MIT release and these changes, not later Patch-licensed upstream code.

## Language and graphics

Use the **中文 / English** button to switch language during loading or play. The interface, spell names,
controls, loading messages, help and graphics settings support Simplified Chinese and English. Your choice is saved.

Tap **Graphics / 画面** to choose Low, Medium or High. The selection applies immediately and persists across visits. Opening graphics while playing pauses the game. Tap **Fullscreen** in the toolbar to hide the browser bar on supported browsers.

| Setting | Low | Medium | High |
| --- | --- | --- | --- |
| Render scale | 40% | 60% | 80% |
| Maximum landscape resolution | 640×360 | 960×540 | 1280×720 |
| Particle density | 15% | 30% | 50% |
| Frame-rate limit | 30 FPS | 45 FPS | 60 FPS |
| Grass / flower density | 0% | 10% | 30% |
| Shadow map | Off | Off | 1024 |
| MSAA | Off | Off | 2× |
| Sun rays | Off | Off | On |
| Bloom | Off | Off | Off |

On iPhone, if native fullscreen is unavailable, use Safari → Share → Add to Home Screen and launch the web app from its icon.

Touch devices start on Low. Other devices start on High.
Render scale applies to the 3D view. Interface controls stay at the browser's normal resolution.
The frame limit applies to rendering. Gameplay updates use a separate schedule.

Run `npm run test:options` to check language switching, preset persistence, vegetation density and
frame scheduling on simulated 30–240 Hz displays. Build and DOM checks do not replace a physical GPU playthrough.

## Playing on a phone

Tap **Tap to begin**. Drag the left joystick to move and swipe the scene to aim. Tap **Choose spell** to open the list and select a spell. Hold **Cast** to charge or channel it. Tap **Jump** to jump or use **Dash / sprint** to move faster.

For **Cleave**, tap Cast once to stop time. Hold Cast and swipe the scene to draw a cut, then release Cast. Use **Cancel cut** to exit or **Reset** to rebuild the meadow.

Tap **Camera** to select Cleave and enable hand gestures. Hold an open palm to aim, pinch thumb and index finger and move to draw a cut, then release the pinch to strike. Hold a fist for about a second to reset the meadow. Use the HTTPS site on a phone. Camera frames are processed locally. **Close camera** stops the stream.

Use **Pause** to open touch instructions or settings. Select an option to adjust sound or swipe sensitivity. Graphics and language have their own controls on the game screen.

## For agents: read this before changing or publishing it

**Two things the published game has are not in this repo: the wizard, and recordings laid over the sound.**
`MISSING_ASSETS.md` has both in full; in short:

- **The wizard** (`public/people/`): a figure and 16 recorded moves from Mixamo, free to use in a game but not to
  pass on as files. **Without him there is no duel:** the page opens as the sandbox and says so at the foot of its
  first screen. To get him the person must sign in to Mixamo themselves and download 17 files; then
  `blender -b --factory-startup -P tools/wizard.py -- mixamo/raw public/people` makes the game's file. Never commit
  `mixamo/` or `public/people/`.

**The sound has two parts, and only one of them is in this repo.**

- **In the repo:** every sound is built in layers in `src/sound.js`, and each has a part made in code. Five footsteps
  on grass (`public/sfx`, CC0) are here too. So a fresh copy plays and sounds, with nothing added.
- **Not in the repo:** the published game also plays 68 recordings from the Sonniss GDC Game Audio Bundles, which make
  it sound far fuller. Their licence lets a game use them but does not let anyone pass the files on, so they are left
  out, and `.gitignore` keeps them out.

To get them, **ask the person first** (it downloads about 900 MB from Sonniss's official mirror), then:

```sh
node tools/sounds.mjs fetch    # downloads the 68 recordings and cuts them into public/audio (needs ffmpeg)
node tools/sounds.mjs check    # lists every sound file as ok or MISSING; exits 0 when all are there
npm run build
```

Rules: never commit `public/audio/*.ogg` or `sonniss/` to a repo others can read; a game you publish may play them;
say so in its credits and don't call its sound CC0 or CC BY. `MISSING_ASSETS.md` has the reasons, every recording by
name with what it is for, and how to swap in your own. Open the game with `?bare` to hear it without them.

## Building and running

```sh
npm install
npm run build      # writes dist/, with the licence files and the list of recordings that are there
npm run serve      # serves dist/ at http://127.0.0.1:5550/
```

Node 20 or later. `dist/` is what is published: `index.html` at its top, every path relative, nothing from other hosts.

## How it is made

| Where | What |
| --- | --- |
| `src/main.js` | the page: loading, the title and its menus, the one clock, pause, what is drawn each frame |
| `src/duel.js`, `src/duel-hud.js`, `src/net.js` | the duel: its rules, both wizards and the rival's mind; what is shown of it; another player over Patch's rooms |
| `src/wizard.js`, `src/wall.js`, `src/stroke.js` | the figure and how his moves are mixed; the wall of stone; lightning |
| `src/menu.js`, `src/touch.js`, `src/music.js` | the menus, touch input, and the title music |
| `src/meadow/world.js`, `src/structures.js` | the meadow, its trees, and the hamlet built piece by piece; `world.dig`, `gash` and `cap` are the ground being dug, a ravine cut and a hilltop taken off; `world.slide` moves what was taken off, as blocks worked out by hand, not by the engine; grass rides them (`PLACE` in `src/grass.js`) |
| `src/spells.js` | casting; `blast.js`, `hole.js`, `twister.js`, `cleave.js`, `giant.js` are the explosion, the singularity, the tornado, the Cleave, and the Colossus (a tenth spell, not finished: a giant who brings his staff down; only with `?colossus` in the address) |
| `src/time.js` | the spell of time: what is written down as the world runs, and how it is put back |
| `src/fire.js`, `src/flames.js`, `src/billows.js`, `src/fx.js` | fire that spreads, its flames, an explosion's billows, and every particle |
| `src/ruin.js`, `src/physics/`, `vendor/three-avbd` | destruction: what breaks, the engine that works it out, and what rests until it is touched; where the ground is dug its solid floor is laid again as tiles (`relay`), and sods and clods are thrown out as pieces (`heave`) |
| `src/sound.js` | all sound: spells, fire, footsteps, the place, and how it answers what is done to it |
| `src/staff.js`, `src/sigil.js`, `src/page.js`, `src/hud.js` | the staff, the rune circles, the finishing pass over the picture, and the spell bar |

Address flags, for looking at one thing: `?sandbox`, `?bot=0..1` (the rival's skill), `?asleep` (he stands still),
`?rules=<name>` (`SETS` in `src/duel.js`), `?first` (first person), `?bare` (no recordings), `?nosound`, `?noruin` (nothing to break),
`?shot` (nothing drawn over the picture), `?capture` (no clock: `window.lab.step(dt, n)` advances it).

## Tools

All run the built page in a headless, muted browser that never takes the mouse (`CHROME` names the browser to use).

| | |
| --- | --- |
| `tools/cast.mjs` | casts spells with the clock stepped by hand, for stills and films; `--sound` puts the sound on the film |
| `tools/hear.mjs` | writes down what would be heard, with no sound card: a WAV, a picture of it, loudness by the second |
| `tools/gaps.mjs` | plays in real time and reports any frame slower than 30 ms, and any error |
| `tools/screens.mjs` | a still of each screen: loading, title, playing, paused |
| `tools/scene.mjs` | plays a list of casts and writes down every change of state (what fell, what broke): for checking a sequence, above all time wound back and let go. Needs `npm run serve` |
| `tools/firebench.mjs` | keeps one patch alight and takes stills from 45 m to inside it: where fire is judged. Needs `npm run serve` |
| `tools/sounds.mjs` | the recordings: `fetch`, `check`, `cut`, `list` |
| `tools/wizard.py`, `tools/portrait.mjs` | make the wizard's file from Mixamo's (Blender), and take his portrait |
| `tools/duel-check.mjs`, `rules-check.mjs`, `wall-check.mjs`, `move-check.mjs` | play the duel by its rules, headless, and say what happened. Need `npm run serve` |
| `tools/rig.mjs`, `tools/duel-net-check.mjs` | two players on one PC, and a check of a whole match between them. Only for those with a checkout of Patch's own game host (`PATCH_REPO`) |

## Licence

Code MIT (`LICENSE`). What everything is and where it came from: `LICENCE-NOTES.md`. Credits: `public/CREDITS.md`.
