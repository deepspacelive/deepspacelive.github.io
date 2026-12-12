# DeepSpaceLive

Procedural, cinematic deep-space scenes for the web, built as a live wallpaper. The first subject is a black hole; more imagined
objects are meant to follow. The picture is generated in shaders, with no textures or models, and the build is a single self-contained
`index.html` (~380 kB) that any web-wallpaper host can load.

The picture is framed as what an observer craft in orbit round its subject sees. Its
other instruments can be put on screen instead of the photograph, and a card shows
what the craft itself measures.

Live: https://deepspacelive.github.io/

- **Black hole** — photon paths integrated through a Schwarzschild field, so the
  accretion disk and the sky behind it are gravitationally lensed. The disk is a
  thin volumetric sheet of gas: the hot inner part glows, and the rest is lit by that
  core, its clumps catching the light and shadowing each other, blended part of the way
  towards the sheared turbulence such a disk should really show (`streaks`). Seen from
  outside and level with it, it is a line across the hole. Doppler beaming,
  gravitational redshift, spiral density waves, and a star, Vesper, in orbit round the hole,
  found along the same bent rays so that it is lensed like everything else. Twice an
  orbit it goes through the disk, and the gas it strikes flares.
- **Volumetric nebula** — ray-marched with self-shadowed in-scattering and dust absorption.
- **Film post chain** — HDR, multi-scale bloom, anamorphic streak, chromatic
  aberration, vignette, ACES tonemap, grain.
- **Observer craft** — two craft in orbit, one per framing, with a card of what the
  one on screen measures: attitude, clocks slowed by its orbit, a light curve, and
  the sound its sensors pick up.
- **Instrument views** — the same gas as a line-shift map, a temperature map and an
  X-ray map, each computed from the physics rather than painted.
- **Synthesised ambience** — no recording; a synth engine plays in the page.

## Run

```sh
npm install
npm run dev      # develop with hot reload
npm run build    # typecheck + bundle to dist/index.html
```

Open `dist/index.html` directly, or point a wallpaper host at the `dist` folder:

| Host | How |
| --- | --- |
| Wallpaper Engine | Editor → *Create Wallpaper* → pick `dist/index.html` (`project.json` is included) |
| Lively Wallpaper | Drag `dist/index.html` onto Lively |
| Plash (macOS) | Add `dist/index.html` as a local website |

### The Mac app

`mac/` holds a desktop app of its own: the page drawn behind the desktop icons on every display, with a menu
bar item (the app icon's ringed planet) to pick the system, the craft and its camera (the imager, an instrument's
false-colour map, or the chase view of the craft from outside: the page's `view`), the frame rate and the
quality, to show or hide the panels, to pause, and to open it at login. With the chase view, *Frame the Craft…*
opens a window on the picture, the shape of the display, in which dragging goes round the craft and scrolling or
pinching comes nearer; *Use This View* keeps that place for the system (the page's `eye`), and *Back to the Usual
View* forgets it.
It draws with the system's WebKit and has no window or Dock icon of its own. Its panels (*Show Panels*, on by
default) are the page's title bar and the craft's card, laid out for a desktop (`wall=1`): clear of the menu bar
and the Dock, which the app passes as `inset` and keeps up to date, and with nothing on them to press.

```sh
mac/build.sh             # builds the page and the app: mac/build/DeepSpaceLive.app
mac/build.sh universal   # for Apple silicon and Intel both
open mac/build/DeepSpaceLive.app
```

`build.sh` signs the app for the Mac that built it only. `mac/release.sh` makes the copy to hand out: it signs
the app with a Developer ID, has Apple notarize it, and packs it as `mac/build/DeepSpaceLive-<version>.dmg`, which
opens on any Mac running macOS 13 or later without a warning. It reads the signing materials from a folder,
`SIGNING_DIR` (default `~/.secrets`): a *Developer ID Application* certificate and key as
`apple-developer-id/developer-id.p12` (its password beside it in `developer-id.p12.password`, the certificate as
`developer-id.pem`), and an App Store Connect API key, `AuthKey_<key id>.p8` (Developer role), to notarize with.
The certificate goes into a keychain of the script's own, deleted after.

```sh
APPLE_API_ISSUER=<issuer ID> mac/release.sh
gh release create mac-v1.1.0 mac/build/DeepSpaceLive-1.1.0.dmg mac/build/DeepSpaceLive-1.1.0.dmg.sha256 \
  --title "DeepSpaceLive for Mac 1.1.0"
```

The version is `CFBundleShortVersionString` in `mac/Info.plist`; the page reads it from there for the sheet that
offers the app (*mac app* in the title bar, or `#mac` on the address). That sheet's button downloads
`releases/download/mac-v<version>/DeepSpaceLive-<version>.dmg`, so the release must be out before the page that
names its version is deployed. (Not the newest release's image: the Mac and Android apps are released apart.)

A display's picture stops at once where no one can see it: while windows cover all of it, while the displays
sleep and while the screen is locked. Where it can still be seen it comes to rest instead, slowing to a
standstill over a few seconds, and later gets going again the same way, taking up where it stopped: while
windows cover nine tenths of it or more (*Pause When Covered*, on by default), once the Mac has been left alone
for three minutes (*Pause When Idle*), and when paused from the menu. On battery or in Low Power Mode it draws
half as many frames, and on *Auto* at *Low* quality (*Save Power on Battery*, on by default).

A frame costs the drawing, and about as much again in the window server, which puts the desktop back together
for each new one. On an M-series MacBook's built-in display the black hole at 15 fps takes the app 85 to 200 ms
of GPU time a second (the count moves with the GPU's clock), a tenth to a fifth of the GPU; 10 fps takes about
a third off both, *Low* quality a third off the drawing alone, and a picture at rest costs nothing.

`mac/build/DeepSpaceLive.app/Contents/MacOS/DeepSpaceLive --snapshot out.png --query "scene=ring&shot=wall"` loads
the page as the app does, prints what it reports (errors, GPU, size) and saves a picture: a check that the page
works in WebKit. `--web <folder>` or `--url <address>` loads the page from elsewhere, such as `dist` or the dev
server.

### The Android app

`android/` is a wallpaper app for Android 8.0 and later, with one screen of choices opened from the launcher (or
from the wallpaper picker): still or live, the system, the craft and its camera, and the title bar. With the chase
camera, *Frame the craft* shows the picture over the whole screen, moving: one finger goes round the craft, two
pinch it nearer or further, and *Use this view* keeps that place for the system (the page's `eye`); *Usual view*
then *Use this view* goes back to the system's usual place (the page says it as `data-eye-home`). It shows the
page, from inside the app, in a web view, in one of two ways:

- **Still**, the default. The page is drawn once out of sight at the screen's full size, and the picture is set as
  an ordinary wallpaper; then nothing of the app runs. The web view sits in a window on a display of the app's own
  whose frames go to an image reader; once the page says its picture has settled (`data-settled` on the root
  element, after the sky is baked and a few frames have built up), the newest frame is kept. It is drawn again on a
  schedule (only when set, every 6 hours or every day, by JobScheduler, while the battery is not low). The home
  screen's still has the title bar under the status bar, with a shade behind the status bar (`scrim`); the lock
  screen's has neither, for the clock's sake.
- **Live**, moving. A wallpaper service makes a private display out of the surface the system hands a wallpaper
  and puts the web view in a window on it, so the page draws straight onto the wallpaper with the phone's GPU,
  only while it can be seen (paused otherwise; the orbits keep to the real clock). Frame rate and quality are
  chosen, and in Battery Saver it draws half as many frames, and on *Auto* at *Low* quality.

It is built with the SDK's own tools, without Gradle:

```sh
android/build.sh                      # android/build/DeepSpaceLive-debug.apk
adb install -r android/build/DeepSpaceLive-debug.apk
```

A debug build's page can be looked into from `chrome://inspect`. On an emulator, run it with
`-gpu swiftshader_indirect` (with the host GPU, a headless emulator's web views draw nothing), and force a redraw
with `adb shell cmd jobscheduler run -f io.github.deepspacelive.android 1`. The emulator's wallpaper service also
crops a still to 9:16, the size it takes its screen to be, which cuts the title bar off. A phone keeps the still
whole: on a 1080 × 2340 Galaxy (Android 17) it is set about 3 s after the tap, and the lock screen's copy under a
second later. Installing there takes `adb install -r --user 0` where the phone has a second profile.

`android/build.sh release` makes the copy to hand out, `android/build/DeepSpaceLive-<version>.apk`, signed with
the release key (`DSL_KEYSTORE`, `DSL_KEY_ALIAS`; apksigner asks for the password). Every version must be signed
with the same key, or it will not install over the last. The version is `android:versionName` in
`android/AndroidManifest.xml` (and `android:versionCode` goes up by one each release); the page reads it for the
sheet that offers the app (*android app* in the title bar, a phone on a narrow screen, or `#android`), whose
button downloads `releases/download/android-v<version>/DeepSpaceLive-<version>.apk`.

```sh
DSL_KEYSTORE=<keystore> DSL_KEY_ALIAS=<alias> android/build.sh release
gh release create android-v1.0.0 android/build/DeepSpaceLive-1.0.0.apk --title "DeepSpaceLive for Android 1.0.0"
```

Wallpaper Engine's Android app is not a way in: it plays only the scene and video wallpapers of its Windows app,
not web ones.

## Options

Set through the host's property panel or the query string, e.g. `index.html?quality=high&fps=30`.

| Param | Default | Meaning |
| --- | --- | --- |
| `quality` | `ultra` | `low` / `medium` / `high` / `ultra`, or `auto` to pick from the GPU name |
| `theme` | `abyss` | `abyss` / `orchid` / `ember`: the nebula's colours. The panels are always amber |
| `seed` | `0` | Nebula layout |
| `nebula` | `0` | How much of the nebula's glow shows; `1` is the full glow. Off by default: see *How bright the sky is* |
| `stars` | `0.03` | How much of the stars' light shows; `1` is a long-exposure sky. The default leaves a few faint points |
| `fps` | `60` | Frame cap; `0` follows the display |
| `exposure` | `3.67` | Overall brightness |
| `speed` | `0.05` | Animation speed multiplier (the gas's drift); the orbits run on the real clock regardless |
| `scale` | `0` | Fixed scene render scale (0–1]; `0` = dynamic resolution |
| `shot` | `limb` | Whose picture is shown: `arc` or `limb`, the two craft low over the disk |
| `view` | `wfi` | Which view: `wfi` photograph, `spm` line-shift map, `tir` temperature map, `xrm` X-ray map, or `chase`, the craft itself seen from outside (drag to go round it, scroll or pinch to come closer; `V` steps out and back) |
| `orbit` | `1` | The sky turns as the craft goes round its orbit, in real time, and the other craft shows in the `limb` picture when it is in frame; `0` holds the sky still |
| `ahead` | `0` | Hours to look ahead of the real clock (negative looks back): every orbit moves with it. `view=xrm&ahead=<n>` set just after one of Vesper's passages shows the flare |
| `parallax` | `0` | Camera reacts to the pointer |
| `doppler` | `1` | Doppler/redshift asymmetry of the disk: `0` = film look (symmetric), `1` = fully physical |
| `amber` | `0` | Extra reddening of the lit gas, as dust would add. Dust cannot survive this close in, so `0` is physical: the gas already shows the colour of its own temperature, near white at the inner edge and a deep orange at the rim; `1` is the amber look of v0.1.0 |
| `streaks` | `0.7` | The gas's texture. `0` is billowing clouds lit by the core and casting shadows. That is how dust clouds look, not how this gas would, but the shadows are what give the deck its scale. `1` is closer to what such a disk should show: turbulence sheared into fine streaks along the orbit, eddies the size of the disk's thickness drawn out along it, which slide past each other because the inner gas goes round faster, a surface that rises and falls by about a third, and brightness that follows density and temperature, with no shadows. In between blends the two; the default was set by eye for the thin disk: mostly streaks and eddies, with enough of the clumps and their shadows left for relief |
| `thick` | `0.15` | The disk's thickness, against the billowing deck the picture was first composed with (`1`, about 1.6% of the radius). Gas at a few thousand kelvin cannot hold itself up that far: its own pressure supports about a ten-thousandth of the radius, a sheet thinner in proportion than paper. Lower is thinner and also faster to draw |
| `motion` | `1` | What the craft's own orbital speed does to the view: everything is squeezed towards its direction of travel, and brightened and blued ahead, dimmed and reddened behind; `0` treats the craft as standing still |
| `flare` | `0.9` | Lens flare strength (veiling glow, anamorphic streak, ghosts); `0` disables |
| `glow` | `0.45` | Faint cold rim at the photon sphere (artistic, not physical); `0` disables |
| `shadow` | `0.07` | Lens flare kept out of the hole's shadow: `0` = physical lens, `1` = pure black |
| `dust` | `0.37` | Detail filter for the gas: lower is crisper but shimmers in motion, higher is smoother and steadier |
| `grain` | `2.34` | Film grain strength; `0` disables |
| `chroma` | `2.68` | Chromatic aberration (colour fringing towards the frame edges); `0` disables |
| `dof` | `0` | Depth-of-field blur on gas right in front of the camera; `0` disables |
| `sound` | `1` | Background ambience (starts after the first click or key press, as browsers require) |
| `scopes` | `1` | Spectrum and stereo phase scope of the ambience, on the observer card |
| `volume` | `0.6` | Ambience volume, 0–1 |
| `hdr` | `auto` | HDR display output: `auto` / `on` / `off` (see below) |
| `hdrpeak` | `11.6` | Brightest HDR highlight as a multiple of SDR white |
| `ui` | `1` | All panels: title bar with the craft and instrument tabs (top left), observer card (bottom left), control panel (top right, see `controls`), copyright line. `0` leaves only the picture. `H` hides them; `1` / `2` pick arc or limb |
| `probe` | `1` | The observer card |
| `controls` | `0` | The control panel (top right). On by default only when running the development server |
| `fade` | `8` | Seconds without pointer movement before the panels fade out; `0` keeps them |
| `wall` | `0` | The page is a desktop picture (the Mac and Android apps set it): the panels show what is on screen, nothing in them can be pressed, and they never fade |
| `inset` | `0,0,0,0` | With `wall`: how much of each edge (top, right, bottom, left, in CSS pixels) the system's own bars take, such as the menu bar and the Dock; the panels keep clear of it |
| `scrim` | `0` | With `wall`: a shade along the top, behind a phone's status bar, so that its icons read over a bright picture |
| `fadein` | `3.5` | Seconds the picture takes to fade in from black; `0` shows it at once, as a still wants |
| `eye` | | With `view=chase`: where the eye stands round the craft, as `yaw,pitch,metres` (radians, radians, 11–400 m); the page reports the current place as `data-eye` on the root element, for an app to read back |
| `debug` | `0` | Stats panel: fps, GPU ms, render scale, audio level |

Capture aids: `t=<sec>` start time, `still=1` freeze, `syncbake=1` bake the nebula in one
frame (the root element gets `data-settled="1"` once the picture has faded in and built up), `phase=<deg>` an offset to where the craft is on its orbit, `look=hole|star` + `zoom=<n>`
to frame a subject. For profiling, `p_<presetKey>=<n>` overrides one value of the
quality preset (for example `p_bhSteps=60`).

## The observer craft

The camera is the imager of a craft called Kestrel. Two of them fly, SLV-1 and SLV-2:

| Craft | Orbit | Tab |
| --- | --- | --- |
| SLV-1 | Circular, 9.6 Schwarzschild radii out | `arc` |
| SLV-2 | Circular, 11.8 radii out, a little more inclined | `limb` |

They orbit because nothing could hover at this range: holding still ten radii from
even a very heavy hole takes over a hundred g. The picture is drawn in the craft's own
co-moving frame, so the hole and the disk keep their place and the sky turns slowly
behind them. From SLV-2, SLV-1 shows as a glint on the inner orbit with a marker that
follows it when it is in frame. The star, Vesper, carries a marker with its name
in either craft's picture whenever it is above the disk and clear of the hole.

The setting is written up in the page itself, as two sheets of notes that lead to each
other. **The system** opens from the mark in the title bar: the hole, the disk, Vesper,
how the page keeps time, which parts are physics and which are picture, and a plan of the
system to scale with every body where it is now. **Kestrel** opens from `Design notes` on
the card: how the craft is built and flown, what it carries, and the real craft each idea
is borrowed from.

The card along the bottom left reads everything off the camera and the scene:

- **Craft and orbit plan** — an isometric drawing of the craft, and a plan of its orbit
  with the wedge of sky that is in frame. The drawing is the same model the design notes
  turn: a ball of small mirror tiles, with a belt round its middle that carries the
  cameras and the engines, and a flat radiator sunk into its top.
- **Attitude** — the disk's plane as the imager sees it, with roll and pitch.
- **Clocks** — time since deployment far from the hole, and on the craft, which runs
  slow by `sqrt(1 - 3 rs / 2r)`. The gap is the same for everyone who opens the page
  and keeps growing between visits.
- **Orbit figures** — range, elevation, speed (about 0.21 to 0.24 c), period, phase.
- **Disk light** — the picture's mean brightness over the last 30 seconds, and the
  power that gives the cells behind the craft's mirror. Each craft keeps its own record.
- **Plasma wave** — the spectrum and stereo phase of the ambience, which is framed as
  what the two whiskers on the craft's mast pick up.

The orbits run on the real clock. The hole is taken to weigh a hundred million suns,
which makes its radius about two astronomical units, and each craft's place on its
orbit is worked out from the time since deployment (6 December 2026, 03:40 UTC) with
nothing sped up: one orbit takes about 72 hours for SLV-1 and 99 for SLV-2, and the
sky turns behind the picture at that rate, 4 to 5 degrees an hour. Everyone who opens
the page sees the craft in the same places. SLV-1 gains on SLV-2 by about 1.4 degrees
an hour, lapping it every eleven days: it is in SLV-2's frame for about four of them.

The gas goes round faster the nearer the hole it is, as `r^-3/2`, and it is drawn
from the craft's seat: gas on the craft's own orbit keeps pace with it and stands
still in the picture, the inner gas runs ahead (five times the craft's own rate at
the inner edge) and the outer gas falls behind. A pattern turned by a different
amount at every radius would wind up into rings within a few orbits, so the disk is
cut into rings 8% of their radius wide, each turning whole at its own rate and
blended into its neighbours; real turbulence avoids the same fate by making its
pattern afresh every orbit.

What is simplified: the ratio between radii is the real one, but the rate as a whole
is tuned by eye and sped up (`speed`), and there is no shear inside a ring. The
picture shows everything where it is now, not where it was when its light left
(light takes about eight hours to cross the disk). The hole does not spin.

### How bright the sky is

The exposure is set for the gas deck, which is lit by the inner disk. Against that,
almost nothing else in the sky registers, and the defaults follow the arithmetic
rather than the look:

- **Stars.** A star's light lands in about one pixel (4.7 × 10⁻⁷ sr at this field of
  view), so a star of flux F reads like a surface of brightness F / 4.7 × 10⁻⁷. The
  deck is around 6 × 10⁴ to 10⁵ W/m²/sr. A star as bright as Sirius comes to about
  0.2, some five orders of magnitude short. Only in the densest star clusters, a
  million stars per cubic parsec, do the handful of nearest stars in the frame reach
  magnitude −10 or so, which is about one per cent of white. A `stars` value of 0.01
  puts the brightest star in the frame there; the default is 0.03, three times that,
  so that a few more points show and the turning of the sky can be seen.
- **Nebula.** A bright emission nebula has a surface brightness around 10⁻⁵ W/m²/sr,
  ten orders of magnitude below the deck. `nebula` defaults to 0.
- **Vesper, the orbiting star.** A star like the sun survives 6.8 radii out (the hole would
  only pull one apart inside about 1.1), but at this hole's size it is 0.4 of a pixel
  across: a point. It shines by itself, so in that one pixel it outshines the deck
  about a hundredfold; the picture carries a tenth of that. It goes round in about 43
  hours at 0.29 c on an orbit tilted 17 degrees, in real time like the craft, brighter
  and bluer coming towards the camera and dimmer and redder going away. For about half
  of each orbit it is under the disk and hidden. Nothing with a visible disc of its
  own could be there: a body that large would be torn apart unless it weighed
  hundreds of suns.
- **Its passage through the disk.** An orbit tilted to the disk goes through it twice a
  turn, here every 21 hours, at tens of thousands of kilometres a second. A star is
  heavy enough to come out the other side; the gas it strikes is shock-heated and
  flares, brightest in X-rays, then fades over an hour or two as the patch spreads and
  is carried round. Repeating X-ray outbursts seen from the centres of some galaxies
  are thought to be this. The size, brightness and lifetime of the patch here are set
  by eye.
- **Which craft could really be there.** An orbit lies in a plane through the hole, so
  anything above the disk now is below it half an orbit later. SLV-1 and SLV-2 fly low over the disk inside its rim, and could only cross
  through the gas, at about five thousand kilometres a second: an opaque disk is tens
  of kilograms of gas over every square metre, and that much at that speed is tens of
  kilotons of TNT per square metre. Nothing built survives it, and no thrust could
  hold a craft above the disk instead (it takes nine gravities). Those two are held at
  the top of their orbits, as art: they are where the best pictures are. For the same
  reason there is no rock or planet in the system; an earlier version had one.
- **The other craft.** Its glint is the one thing deliberately brighter than it
  should be: disk light off a four-metre mirror ball two astronomical units away would
  be around magnitude 22. It is shown as a small star, about as bright as the
  brightest real one in the frame, shimmering slowly as its tiles catch the light.

Both options go up to 1 for a sky that looks like space rather than like a photograph.

### What the picture gets right, and what it does not

Computed: the bending of every ray; the Doppler and gravitational shift of the gas
and of the star, at the speeds general relativity gives; what the craft's own speed
does to the view; one temperature law for the disk (6000 K at the inner edge, the
last stable orbit at 3 radii, falling as `r^-3/4`); orbits and clocks in real time.

Assumed: the hole's mass, and that it does not spin; the inner temperature, which
makes this a nearly starved hole (one this heavy and well fed would run near
100 000 K); a thin flat disk, where so starved a hole would more likely have a
puffed-up haze; the corona.

Art: the gas's clumps, lanes and drift, and what is left of its thickness (`thick`):
at the default it stands a quarter of a percent of its radius high, still some twenty
times what cool gas could hold up. Real gas this hot would show sheared streaks
and thickness-sized eddies, a few tens of percent apart in brightness, with no shadows;
`streaks=1` draws that, from noise and not from a simulation. The default sits between
the two, because the billows' shadows are what make the deck read as vast. Also art: the cold
rim at the photon sphere (`glow`); bloom, flare, chromatic aberration and grain.
Setting `thick=1&streaks=0&amber=1&doppler=0.67&motion=0&dust=0.41` gives the earlier, more film-like
look, tagged `v0.1.0`.

## Instrument views

The second group of tabs in the title bar chooses whose picture is on screen. The
maps use the full physical shift whatever the `doppler` option says, and skip the
lens effects; a key under the title bar explains the colours.

| View | Shows | Physics |
| --- | --- | --- |
| `wfi` | The photograph | Visible light, with the film look |
| `spm` | How far a spectral line has moved | Blue where gas approaches, red where it leaves, and red everywhere close in, where light loses energy climbing away. A shift can only be read off a line bright enough to record, so the map is as bright as the line: strong close in and on the approaching side, fading out to nothing towards the rim |
| `tir` | The gas's own temperature | A thin disk cools outwards as `r^-3/4`. Brightness is proportional to temperature at these wavelengths, so the outer gas is still a third as bright as the core and stays in the picture where the other instruments lose it. It shows the disk's surface, as the photograph does: hot gas gets more opaque towards the infrared, not less |
| `xrm` | The energy of the iron line | The corona, a compact cloud of very hot gas over the inner disk, and its light reflected off the surface of the innermost gas (about `r^-3`), so the outer disk goes dark. Cool gas stops X-rays of this energy at least as well as it stops light: nothing shows through the disk |

Hawking radiation is not shown in any of them: for a hole this heavy it is about
6 × 10⁻¹⁶ K, at wavelengths longer than the hole is wide. The inner temperature
(6000 K) is an assumption, not a derived value.

The star shows in `spm` in the colour of its own shift and in `tir` as a hot point,
and not at all in `xrm`. The other craft looks different to each instrument: a glint in `wfi`, the same light
tinted by the two craft's closing speed in `spm`, a faint cold point in `tir`, and
nothing in `xrm`.

## HDR output

Rendering is always HDR internally (half-float buffers, filmic tonemap). On an HDR
display the final image can also be *shown* in HDR: the backbuffer becomes `RGBA16F`
with extended tone mapping, and highlights such as the inner disk, photon ring and
bright stars rise above SDR white while shadows and midtones keep the SDR grade.

This needs the WebGL `drawingBufferStorage` + `drawingBufferToneMapping` APIs. In
Chrome 158 the second one is still behind
`chrome://flags/#enable-experimental-web-platform-features`; without it (and in hosts
that lack the API) the wallpaper falls back to SDR automatically. The debug HUD shows
`HDR out` or `SDR out`.

## Sound

The background ambience is synthesised live, not played from a recording. The audio
engine of [Loopromeda](https://github.com/loopromeda/loopromeda.github.io) (a browser
synthesizer by the same author, MIT) runs in an AudioWorklet and plays a Loopromeda project,
`audio/jupiter.loopromeda.json`: low sine tones, a slowly swelling rumble and narrow
flickering noise bands under a long reverb, in the manner of the "Jupiter sounds" made
from Voyager's plasma-wave recordings. Its levels were set by measuring such a
recording (band energy, loudness, stereo width) and matching the synth's offline render
to it; no recorded audio is included.

The tone follows the craft. On the inner orbit the gas is denser and the field
stronger, so the sound is a little brighter and louder (highs +5 dB, lows −3 dB, level
+1.5 dB). This tilts the spectrum and does not shift
the pitch, because the engine plays a session prepared ahead of time.

```sh
npm run audio   # needs the Loopromeda repository next to this one (or $LOOPROMEDA)
```

regenerates the project file from `scripts/audio/jupiter.mjs`, converts it to the
engine's messages (`src/audio/jupiter.session.json`) and bundles the engine
(`src/audio/loopromeda-processor.js`). Both outputs are committed, so a normal build
does not need Loopromeda. The project file also opens in Loopromeda itself.

## How it stays fast

- **Baked sky.** The volumetric nebula march is the most expensive thing in the
  project, and the nebula is effectively at infinity. It is rendered once into an HDR
  cubemap (time-sliced into tiles so start-up never stalls); the realtime pass then
  needs a single fetch along the lensed ray.
- **Work follows the ray.** Integration steps grow with distance from the hole, the
  disk is only sampled where a step actually crosses its slab, and a ray stops as
  soon as the gas in front of it is opaque.
- **Dynamic resolution.** The scene pass scales along a fixed ladder to hold the
  frame budget (GPU timer queries when available, missed-frame detection otherwise),
  while post-processing and grain stay at display resolution.
- **Resolution-independent stars.** Stars are hashed per sky cell and drawn through
  the inverse screen-space Jacobian, so they stay sharp points at any render scale and
  under lensing, with no star texture.
- **Baked noise for the disk.** The disk volume samples a tileable 3D gradient-noise
  texture (one fetch per octave instead of eight hashes). Octaves are faded by the
  sample spacing and by the pixel's grazing-angle footprint, so lensed arcs do not
  alias; the vertical falloff is integrated analytically; each octave orbits rigidly
  at its own rate, so the field never winds up and needs no cross-faded second copy.
- **Second-order geodesics.** Leapfrog integration keeps neighbouring pixels on the
  same bent path at the same step budget, which removes stair-steps on lensed edges.
- **Cheap post.** Bloom is a 13-tap/tent mip chain in packed `R11F_G11F_B10F`.
- **Brightness without a stall.** The light curve reads the smallest bloom level into
  a pixel buffer and collects it a few frames later, behind a fence, and only while
  the card is shown.
- The instrument maps cost more than the photograph, because rays travel further
  before the gas turns opaque: about 7 ms (`wfi`), 9 ms (`tir`) and 12 ms (`xrm`) a
  frame at 1920×1080 on the development machine.
- Rendering pauses while the page is hidden or the host reports it paused. A host can ask for the picture to
  come to rest over some seconds instead, `wallpaperPropertyListener.setPaused(true, seconds)`: everything that
  moves slows together, the orbits too, and drawing stops once it is still. `setPaused(false, seconds)` starts it
  the same way. A picture its host paused takes up where it stopped; its orbits then run behind the real clock
  by as long as it was paused.

## Layout

```
src/main.ts              frame loop, input, wallpaper-host hooks
src/config.ts            presets, themes, query-string options
src/render/renderer.ts   pass orchestration
src/render/nebula.ts     cubemap baker
src/render/noiseTexture.ts  baked 3D noise for the disk
src/render/dynres.ts     dynamic resolution controller
src/scene/               camera, framings and the orbit model
src/shaders/             GLSL (scene, nebula bake, bloom, streak, fringe, composite)
src/audio/               ambience player, scopes and the bundled synth engine
src/brand.ts             title bar: craft and instrument tabs, map key
src/probe.ts             observer card and the markers on the other craft and the star
src/telemetry.ts         stats panel
src/ui.ts                control panel
src/dossier.ts           the craft's design notes, opened from the observer card
src/macApp.ts            the sheet that offers the Mac app (`#mac`)
src/androidApp.ts        the sheet that offers the Android app (`#android`)
src/craft3d.ts           the craft as a line model that can be turned by dragging
src/idle.ts              fading the panels when the pointer rests
mac/                     the Mac app: the page as the desktop picture, and its menu bar item
android/                 the Android app: the page as a still or live wallpaper, and its screen of choices
```

## Licence

© 2026 ashon. All rights reserved; see [LICENSE](LICENSE). Bundled software and its licences: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
