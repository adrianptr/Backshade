# ROADMAP.md - Backshade roadmap

Project progress. Completed items are checked with `- [x]`.

Versioning rules (see `AGENTS.md`):

- no versions are assigned during development, even when the application already runs;
- **1.0.0** is the first release, published when all the planned features are implemented and the application is ready for distribution and testing (decided by the human on 2026-11-23, replacing "end of Phase 1");
- from then on, at the end of each phase or sub-phase a new version is proposed with a changelog.

---

Development order from 2026-11-28 (decided by the human): Phase 13, Phase 14, Phase 15, 16.3, 10.3, then Phase 11 and finally Phase 12. Changed the same day: Phase 14 comes before 13.9, which is then done as a whole, mapping preview included. Also on 2026-11-28: Phase 17 (movement effects) comes right after Phase 15. On 2026-11-29: Phase 18 (detachable sections) comes first, before the rest of Phase 15; then Phase 19 (core and clients), and after it the rest of Phase 15 revised for the core. Changed again on 2026-11-29: the core and the master and nodes model are dropped; Phases 20 to 27 (project contexts: foundations, Lights, Audio, Video, Gobo, Direction, Redundancy, checks) replace Phase 19 and the open items of Phase 15; after them Phase 17 (in the Lights client), 16.3, 13.10, 10.3, then Phase 11 and finally Phase 12. Also decided on 2026-11-29: the definitions given to the Direction (21.5, 22.3, 23.7, 24.4) are built together at the start of Phase 25, with one common format.

---

## Phase 0 - Project initialization

- [x] 0.1 `AGENTS.md` with the rules for AI agents
- [x] 0.2 `ROADMAP.md` and `MEMORY.md`
- [x] 0.3 GPL-3.0 license, `README.md`, `.gitignore`, `.editorconfig`
- [x] 0.4 Distribution proposal
- [x] 0.5 Interface design draft (artifact)
- [ ] 0.6 Confirmation of the choices proposed in `MEMORY.md` (architecture, dependencies, show format, design system; dependencies and design system confirmed on 2026-12-09, the minor choices are listed in `docs/proposed-choices.md` for the human to review)
  - [x] Distribution
  - [x] Icon library (Lucide)
  - [x] `.md` files in English
  - [x] Only alphanumeric characters, ASCII punctuation and accented letters (no glyphs or emoji)
  - [x] Brand: Backshade is a product of Aptec Studio
  - [x] Official Backshade logo and derived icons in `docs/logo`
  - [x] 3D stage with three.js (see Phase 13)
  - [x] TypeScript and SCSS with internal frameworks in `app/src/shared/framework/ts` and `app/src/shared/framework/scss` (replace JavaScript, jQuery and Tailwind)
- [x] 0.7 Design draft revised as a hybrid with the hardware skeuomorphism reference (superseded)
- [x] 0.8 New design direction defined (dark theme, flat panels, realistic controls)
- [x] 0.9 Design draft redone and reference renderings published in `docs/design`

## Phase 1 - Runnable base

- [x] 1.1 `/app` folder with `package.json`, Electron, start scripts
- [x] 1.2 Main process, secure `preload`, main window
- [x] 1.3 TypeScript and SCSS build pipeline, base of the internal frameworks (`app/src/shared/framework/ts`, `app/src/shared/framework/scss`)
- [x] 1.3.1 Lucide icons as individual SVG files, with the sprite and the icon names generated at build
- [x] 1.4 Design system: spacing tokens, palette, typography, base skeuomorphic components (panel, key, fader, knob, display), with the component catalog
  - [x] 1.4.1 Value input controls: time field with a time picker and jog wheel, color wheel for RGB values, typed values for faders and knobs
  - [x] 1.4.2 Display of fader and knob values as percentage or 0-255, chosen separately in the settings
- [x] 1.5 Application layout: top bar, section navigation, status bar, settings section with the language choice
- [x] 1.6 Localization system: English default, Italian included, language packs installable by the user
- [x] 1.7 Single transport layer between interface and engine (IPC), with typed contract and shared protocol
- [x] 1.8 About window: version, license and Aptec Studio credit with the wordmark
- [x] 1.9 While the application is open the screen does not turn off and the system does not go to sleep (requested by the human on 2026-11-26)

## Phase 2 - Shows and projects

Development order: the first block is 2.1, 2.2, 2.5, 2.8, 2.9.1 to 2.9.3 and 2.9.5 together, so the start page is born working with real shows and templates; 2.9.4 follows the archive export (2.6).

- [x] 2.1 Show folder format and `show.json` with `formatVersion`
- [x] 2.2 New, open, save, save as, with autosave recovery and history of saved versions
- [x] 2.3 Show cloning (save as: copy of the folder with a new name and identifier)
- [x] 2.4 Internal media management with relative paths (Media section: import, list, show in folder, delete)
- [x] 2.5 Recent shows list and default shows folder, chosen in the settings
- [x] 2.6 Export and import as a single archive for transport (`.bshow`, internal ZIP with Zip64)
- [x] 2.7 Global application settings separate from show settings (description and notes, timecode frame rate, default fades)
- [x] 2.8 Start page at launch, as in Studio One (see `MEMORY.md`, Start page)
  - [x] 2.8.1 Full page in the main window, shown at launch and when a show is closed; reopened with a "Start" key in the top bar
  - [x] 2.8.2 Recent shows with name, last modified date and folder; one click opens the show; moved or deleted shows are marked
  - [x] 2.8.3 New show (name and folder) and open show from a folder
  - [x] 2.8.4 Choice of the template for a new show, among the included templates and those created by the user
- [x] 2.9 Show templates (see `MEMORY.md`, Show templates)
  - [x] 2.9.1 A template is a complete show folder; a new show is a copy with a new name and identifier
  - [x] 2.9.2 Included templates: "Empty show" and "Demo show", a complete show to try every feature (requested by the human on 2026-11-26)
  - [x] 2.9.3 Save as template from the open show, with name and description, in the user data folder
  - [x] 2.9.4 Export and import of a template as a single archive, with the same format as the show export (2.6)
  - [x] 2.9.5 Template management screen, opened from the start page: list of included and user templates; rename, edit the description and delete user templates; included templates are read-only
- [x] 2.10 Show operators with a 4 digit PIN (see `MEMORY.md`, Show operators)
  - [x] 2.10.1 Operators saved in the show, PIN kept as a salted hash; the creator of the protection is an administrator, more administrators allowed
  - [x] 2.10.2 Access per working section: hidden, read only (see and play) or editable; checked by the engine before every method
  - [x] 2.10.3 PIN keypad when a show with operators opens, on every workstation; operator key in the top bar to change operator
  - [x] 2.10.4 Read-only sections disable their editing controls (the engine still refuses the change, the notice stays)
- [x] 2.11 Import from another show (see `MEMORY.md`, Import from another show)
  - [x] 2.11.1 Dialog in the show settings: source among the recent shows or from a folder; categories (scenes, chasers, fixtures, audio, video, images, operators) and single items with toggles
  - [x] 2.11.2 Dependencies imported with the items that need them (chaser -> scenes -> fixtures, matrices, audio, video, media)
  - [x] 2.11.3 Conflicts solved in the dialog: add elsewhere, replace or skip
  - [x] 2.11.4 PIN of a source administrator, unless the administrator who entered is one of them (same name and PIN)

## Phase 3 - DMX and Art-Net

Development order: the first block is 3.1, 3.2 and 3.3 together, so the Patch section is born working with real fixture definitions; the second block is 3.4, 3.5 and 3.6 together, so the output can be checked as soon as it is sent.

- [x] 3.1 Fixture data model (channels, modes, attributes, optional physical data for the 3D stage)
- [x] 3.2 Fixture library and custom fixture editor
  - [x] 3.2.1 Included library: generic fixtures and a selection of common models
  - [x] 3.2.2 User library with editor (general data, channels, value ranges, modes, physical data), import and export
  - [x] 3.2.3 Missing definitions reported when a show is opened, with import from the same dialog
- [x] 3.3 Multi-universe patch with address conflict checks
  - [x] 3.3.1 List view (tables per universe) and DMX map view (grid of the 512 channels), with fixture type icons
- [x] 3.4 Art-Net output (native UDP), node and universe configuration
  - [x] 3.4.1 Broadcast or unicast per universe, Port-Address per universe (default universe - 1), search of the nodes with ArtPoll
  - [x] 3.4.2 Network interface and output on or off per workstation
- [x] 3.5 Output engine: frame rate, HTP/LTP merge, blackout, grand master
- [x] 3.6 DMX channel monitor per universe
- [x] 3.7 USB DMX interfaces: Enttec DMX USB Pro and compatible, Open DMX USB (FTDI), one universe per interface, through `@serialport/bindings-cpp`

## Phase 4 - Simple console (live and programming)

A two-preset console (A/B) like the classic hardware desks, defined with the human on 2026-11-24 (see `MEMORY.md`, Simple console). Development order: 4.1 first (the faders send light at once), then 4.2, then 4.3 and 4.4 together, then 4.5.

- [x] 4.1 Preset surface: two rows of 12 faders (Preset A and B) on raw DMX channels, with flash keys
  - [x] 4.1.1 Channel banks (channels 1-12, 13-24 and on) and universe choice
  - [x] 4.1.2 Modes: A/B 2 x 12 (two scenes and crossfade) and single 24 channels
  - [x] 4.1.3 Masters A and B in crossfade (B reversed), grand master, full on, home, blind
- [x] 4.2 Attributes panel: a selected fixture gets its channels on the faders, with names; X and Y jog wheels for pan and tilt (16 bit), color wheel for RGB
- [x] 4.3 Scenes: record the output of the preset and of the attributes, two banks of 12 scenes (decided by the human on 2026-11-26, replacing three banks of 12 memories), recall with fade (fade times saved in the scene), scene master
- [x] 4.4 Chasers: one bank of 12 chasers, steps from scenes, step and fade time, speed in bpm with tap tempo, loop, back and forth, random and one shot
- [x] 4.5 Live cues: a list of scenes in order with Go, Back and Pause, current and next cue, fade progress, optional follow time

## Phase 5 - LED matrices

- [x] 5.1 Matrix definition (size, pixel order, universe mapping), patched on as many universes as its channels need
- [x] 5.2 Matrix preview, in the new Matrices section
- [x] 5.3 Basic effects (solid color, gradient, scroll, text) and preset animations with chosen colors (rainbow, wave, sparkle, fire, pulse, plasma, chase), set live and recorded in scenes
- [x] 5.4 Pixel mapping from image (image effect from the show media); pixel mapping from video moved to 14.5, with the video outputs of Phase 7 (decided by the human on 2026-11-26)

## Phase 6 - Virtual console on a grid

- [x] 6.1 Customizable grid per show (size, pages): columns x rows per page, square cells adapting to the window
- [x] 6.2 Widgets: key, fader, knob, color picker, XY pad, label, monitor
- [x] 6.3 Linking widgets to scenes, chasers, groups, cues, masters, DMX channels and desk commands, with the new fixture groups; media links come with Phase 7 (decided by the human on 2026-11-26)
- [x] 6.4 Edit mode and run mode
- [x] 6.5 MIDI mapping of widgets (with MIDI learn and feedback, see Phase 16); done with the shared MIDI layer of Phase 16 (decided by the human on 2026-11-26)
- [x] 6.6 Touch use of the grid: large hit areas, several faders and keys at the same time with multi-touch (see Phase 16)

## Phase 7 - Audio and video

- [x] 7.1 Detection and selection of external audio and video devices: audio outputs, displays and video inputs
- [x] 7.2 Audio playback: playlist, volume, fades, per-device output; items with start and end time and repeat, recorded in scenes and recalled by memory keys, cues and grid keys
- [x] 7.3 Video direction: outputs on external displays, fullscreen or windows with position and size, with an order of stacking
- [x] 7.4 Layers: video, overlay images, opacity, transitions
- [x] 7.5 Video inputs (webcams and capture cards) as layer sources, with quality and frame rate per layer, without sound
- [x] 7.6 Preview and program, with Take and transition time; the program of the outputs is recorded in scenes
- [x] 7.7 Text gobos: text layers on the video outputs and LED walls, with a gobo look
  - [x] 7.7.1 Text, font, size, weight, color, outline, alignment and position
  - [x] 7.7.2 Gobo look: shape mask (circle or custom) with soft edge, focus (blur), rotation, prism repeat
  - [x] 7.7.3 Animations: scroll, rotation, fade, type-on; speed and direction
  - [x] 7.7.4 Dynamic texts: cue or song name, timecode, clock, countdown (the timecode follows the shared clock of Phase 8.5)
  - [x] 7.7.5 Text gobos recallable from scenes, cues and the timeline, saved in `show.json` with their own presets (timeline with Phase 8)
  - [x] 7.7.6 Shown in the 3D stage on screens and LED walls (13.9), and usable in the pixel mapping (5.4, 14.5)
- [x] 7.8 Timer screens for live shows (requested by the human on 2026-11-26): current time, countdown for a duration, countdown to a time, stopwatch; controlled from the Video section and the grid

## Phase 8 - Pre-programmed shows (track timeline)

- [x] 8.1 DAW-style track editor: ruler, zoom, scrolling, playhead; several timelines per show; tracks added, removed, moved, grouped in folders, muted, with their height
- [x] 8.2 Light tracks (scenes, chasers), audio tracks with their output, video tracks (videos, images, gobos, timers) on an output layer, automation tracks (masters, groups, scenes)
- [x] 8.3 Clips: move (also to another track), resize, fades, snap to grid (bars, beats, seconds, frames), selection, duplicate, split, undo and redo
- [x] 8.4 Audio waveform and markers
- [x] 8.5 Shared clock and synchronized playback, with loop; the timecode display of the top bar follows it
- [x] 8.6 Cue list and go mode (manual advance): the markers are the cues of the timeline; markers panel beside the editor with the next stop, Go, Back and the list of the markers (decided by the human on 2026-11-27)
- 8.7 Recording of live actions on the timeline: removed on 2026-11-29 (decided by the human), the timeline is written by hand

## Phase 9 - Integrations

- [x] 9.1 Lights, audio and video integration: cross triggers and sync; defined by the human on 2026-11-27 as the shared tempo, with an option per chaser (scenes already carry audio, video and mixer scenes, and the timelines sync everything)
- [x] 9.2 External audio mixers via OSC (native UDP): recall of mixer scenes from scenes, cues and mixer tracks of the timelines (decided by the human on 2026-11-27)
- [x] 9.3 Mixers and controllers via MIDI (Web MIDI API), on the shared MIDI layer of Phase 16: controllers with the MIDI layer, mixers with a MIDI program change model (bank select optional)
- [x] 9.4 Profiles for the most common mixers: Behringer X32 and Midas M32, Behringer X Air and Midas MR, Behringer Wing, and generic OSC (decided by the human on 2026-11-27)
- [x] 9.5 External timecode (MIDI Timecode): the loaded timeline follows an incoming MTC

## Phase 10 - Remote web interface

Remote control works as an extension of the controlled instance (see `MEMORY.md`, Remote control; defined with the human on 2026-11-28). Development order: 10.0, 10.6, then 10.1, 10.2 and 10.4 together, then 10.7, then 10.8 and 10.5; 10.3 after the final tests.

- [x] 10.0 Mandatory show operators: every show has an administrator with a PIN, asked when a show is created and when a show without operators is opened
- [x] 10.1 Web server on the local network (native `http` module), always on while the application is open
- [x] 10.2 WebSocket transport with the same protocol as IPC (internal implementation, no dependency)
- [x] 10.3 Responsive layout for desktop and mobile (done on 2026-12-09: rules for tablet up to 1024 px and phone up to 720 px in `shell/_responsive.scss`, checked with screenshots at 390, 820 and 900 px)
- [x] 10.4 Access with the PIN of the operator entered on the controlled instance; the remote client acts as that operator
- [x] 10.5 Connection address and QR code shown in the application (internal QR code generator, no dependency)
- [x] 10.6 Internal file manager replacing the system file dialogs: browse home and external drives, file and media types, new folder, copy, move, rename, move to trash, delete
- [x] 10.7 Instance name per computer, discovery of the instances on the network and "Remote control" from the start page, opened inside the application
- [x] 10.8 Full control from remote: host files through the internal file manager, media sent from the remote device

## Phase 11 - Distribution

Done at the end, after every other phase (decided by the human on 2026-11-28).

- [ ] 11.1 Packaging configuration
- [ ] 11.2 Windows build
- [ ] 11.3 macOS build
- [ ] 11.4 Linux build
- [ ] 11.5 Local build scripts and manual publishing on GitHub Releases
- [ ] 11.6 Update available notification

### Distribution plan

Packaging tool: **electron-builder** (a single development dependency for all three platforms). Publishing on the repository's **GitHub Releases**.

| Platform | Formats | Architectures | Notes |
| --- | --- | --- | --- |
| Windows | NSIS installer (`.exe`) and portable version (`.exe`) | x64, arm64 | Code signing (Authenticode certificate) is optional but avoids SmartScreen warnings. Later: publishing on winget. |
| macOS | Disk image (`.dmg`) and archive (`.zip`) | Universal (Apple Silicon and Intel) | Developer ID signing and Apple notarization are required to avoid Gatekeeper blocking; they require the Apple Developer Program. Unsigned, the app opens only through a manual procedure. |
| Linux | AppImage (universal) and `.deb` package (Debian, Ubuntu, Mint) | x64, arm64 | AppImage runs without installation. Optional later: `.rpm` and Flatpak. arm64 allows using a Raspberry Pi 4/5 as a dedicated station. |

- **Builds:** local, through npm scripts, **without GitHub Actions**. The macOS build must run on a Mac (also required for signing and notarization); Windows and Linux builds can be produced on their respective machines.
- **Updates:** check for the latest version through the GitHub Releases API and notify the user, without automatic updates, to avoid extra dependencies. Automatic updates (`electron-updater`) remain an option.
- **Show portability:** show folders are independent of the installation, so they work with any distribution format.

Status: Confirmed (no use of GitHub Actions).

## Phase 12 - Landing site

Static website presenting Backshade, in English and Italian. It lives in `/landing`, separate from the Electron application in `/app`.

- [ ] 12.1 Astro project in `/landing` with Tailwind CSS and TypeScript, static output only
- [ ] 12.2 Bilingual structure (English and Italian) with Astro i18n routing and a language switch
- [ ] 12.3 Layout and components consistent with the application design system (hardware skeuomorphism, spacing scale, palette, Lucide icons)
  - [ ] 12.3.1 Footer with the Aptec Studio credit, wordmark and copyright, as in the WooJam landing
- [ ] 12.4 Pages: home, features, download, documentation, license
- [ ] 12.5 Download page linking the platform builds on GitHub Releases
- [ ] 12.6 SEO basics: titles, descriptions, `hreflang`, sitemap, favicon
- [ ] 12.7 Local build script and deploy procedure (hosting to be defined, no GitHub Actions)

## Phase 13 - 3D stage

3D modeling of the stage with three.js, and a live visualizer that emulates the fixtures from the DMX output. It depends on the fixture model and the output engine (Phase 3) and on the simple console (Phase 4). It is numbered after the existing phases to avoid renumbering them; its position in the development order can be decided later.

- [x] 13.1 three.js vendored locally and imported as native ES modules (see `MEMORY.md`, Dependencies and Code style)
- [x] 13.2 Bundled `.obj` model library, ready to use:
  - [x] 13.2.1 Truss: straight sections of common lengths, corners, T and cross joints, base plates, towers
  - [x] 13.2.2 Stage: modular decks, risers, stairs
  - [x] 13.2.3 Most used fixtures: moving head spot, moving head wash, moving head beam, PAR, LED bar, blinder, strobe, follow spot
  - [x] 13.2.4 Moving fixtures split into separate parts (base, yoke, head) with defined pivot points, so pan and tilt can be animated
  - [x] 13.2.5 Musicians with their instrument: drummer (with drum kit), guitarist, bassist, pianist (with piano or keyboard), singer (with microphone and stand); neutral figures, to visualize the band on stage and aim the lights
  - [x] 13.2.6 Stage elements: guitar and bass amplifiers and cabinets, drum riser, risers and platforms, floor wedge monitors, PA speakers and subwoofers, microphone stands, keyboard stands, instrument stands, cases and flight cases, DJ booth
- [x] 13.3 Link between fixture definitions and 3D models: model, beam angle and zoom range, pan and tilt range, light output
- [x] 13.4 Stage editor: place, move, rotate and snap truss, decks and fixtures; hang fixtures on truss; camera views (front, top, side, free)
- [x] 13.5 Placed fixtures linked to the patch; stage layout saved in `show.json`
- [x] 13.6 Live emulation from the DMX output:
  - [x] 13.6.1 Brightness: intensity, dimmer curve, strobe
  - [x] 13.6.2 Colors: RGB/RGBW mixing, CMY, color wheel, color temperature
  - [x] 13.6.3 Movements: pan and tilt with realistic speed, zoom
  - [x] 13.6.4 Visible beams (volumetric cones) and light on the stage surfaces, with an optional haze level
- [x] 13.7 Performance: frame rate limit, quality levels, beam on/off switch
- [x] 13.8 Import of custom `.obj` models into the show folder
- [x] 13.9 Video outputs in the 3D stage, to pre-program the whole show (lights and video together) without the real hardware:
  - [x] 13.9.1 Screens and LED walls: flat or curved surfaces, sized in meters and pixels, showing the real program output of the linked video output as a live texture
  - 13.9.2 Virtual projectors: dropped (decided by the human on 2026-11-28); the video projector is only an object of the stage, done
  - 13.9.3 Preview of the videomapping in the 3D stage: dropped (decided by the human on 2026-11-28); videomapping exists only in the real world
  - [x] 13.9.4 Screens and LED walls placed in the stage editor and linked to the video outputs of Phase 7; layout saved in `show.json`
- [x] 13.10 Overcome the limits of the live emulation (requested by the human on 2026-11-28):
  - [x] 13.10.1 Beams stopped by the objects they meet
  - [x] 13.10.2 Focus, frost and iris
  - [x] 13.10.3 Dimmer curve in the fixture definitions: ready curves or drawn in the fixture editor
  - [x] 13.10.4 Counter of the frames really drawn and quality lowered automatically
  - [x] 13.10.5 Shadows of the brightest fixtures, that can be turned on or off
  - [x] 13.10.6 Prisms and rotating gobos; the fixture editor takes black and white masks for the gobos (white is the lit part)
  - [x] 13.10.7 Color macros, where the definition gives their colors
  - [x] 13.10.8 Precise beam occlusion and gobos visible in the haze: already covered by 13.10.1 (beams stopped by the objects) and 13.10.6 (prisms and gobos as streaks in the haze); no longer a limit (confirmed by the human on 2026-12-09)
  - [x] 13.10.9 Blackout and grand master stop lasers and strobe LEDs without a dimmer (safety)
  - [x] 13.10.10 Derby effects: several beams and their rotation
  - [x] 13.10.11 Laser in the live view
  - [x] 13.10.12 Strobe and UV LEDs of multi effect fixtures in the live view
  - [x] 13.10.13 Automatic programmes of the fixtures shown in some way instead of off
- [x] 13.11 Requested by the human on 2026-11-28: Stairville Stage Quad LED Bundle RGB WW and LED BossFx-1 Pro Bundle as fixtures with their own 3D models, and a wind-up stand of adjustable height (inspired by the Manfrotto 087NW) to mount fixtures on
- [x] 13.12 Limits of the stage editor and of the model library:
  - [x] 13.12.1 Categories of the "Add" column that open and close
  - [x] 13.12.2 Mouse controls of the view with tools for orbit, pan and zoom; no 3D stage on mobile or other connected devices
  - [x] 13.12.3 The follow spot also as scenery without DMX
  - [x] 13.12.4 Hanging also on truss joints and towers
  - [x] 13.12.5 Lighter model files (from 13 to 7.5 MB)
  - [x] 13.12.6 String trio of men and women together
  - [x] 13.12.7 Stage included in the import from another show
  - [x] 13.12.8 README features list updated with the 3D stage

## Phase 14 - Videomapping

Mapping of the video outputs on real surfaces: screens, projection surfaces, scenery and LED walls. It depends on the video outputs and layers (Phase 7). Rendering runs on the GPU with WebGL in the output windows.

- [x] 14.1 Output model: each video output has a canvas (resolution) split into one or more mapping surfaces, each showing the whole program or one layer (decided by the human on 2026-11-28)
- [x] 14.2 2D warp on the output:
  - [x] 14.2.1 Corner pin (four corners)
  - [x] 14.2.2 Mesh warp with an editable grid of points (smooth curves through the points)
  - [x] 14.2.3 Masks: polygons and bezier shapes, with feather and inversion, over the whole output
  - [x] 14.2.4 Input crop: the part of the source shown on each surface
- [x] 14.3 Edge blending between overlapping projectors: blend width, curve and gamma per edge, black level compensation
- 14.4 3D mapping on models (with 14.4.1, 14.4.2 and 14.4.3): dropped (decided by the human on 2026-11-28)
- [x] 14.5 Pixel mapping of the video on LED walls and LED matrices (extends Phase 5.4): pixel area, pixel order, output on Art-Net universes or on a video output
- [x] 14.6 Mapping editor: live editing from the Video section, test patterns with grid, colors and numbers, snap and zoom
- [x] 14.7 Mapping presets saved in `show.json`, recallable from cues and from the timeline (Phase 8)
- [x] 14.8 Rear projection (requested by the human on 2026-11-28): mirrored video outputs; tulle in the 3D stage
- [x] 14.9 Video projectors in the 3D stage (requested by the human on 2026-11-28): they carry the video output, light a projection screen on a rectangle of it (several per screen, with mapping, masks and edge blending), ask to mirror or turn the output when they pass behind or upside down, and show their rectangular cones on request, as a placement guide

## Phase 15 - Multi-device (superseded)

Several machines on the same show as a master and nodes. Superseded on 2026-11-29 by the project contexts (Phases 20 to 27, decided by the human); the details stay in git and in `MEMORY.md`. Done: session with discovery and PIN, mirror of the show, edit locks (15.5), network clock and latency (15.6), outputs computed by the nodes, versioned copy of the files (15.8), monitoring and rejoining. Reused: edit locks, network clock, versioned copy of the files, discovery; the rest is removed with Phase 20.

## Phase 16 - Touch and external controllers

Requirements that apply to the whole interface: every new component is designed to work with touch screens and to be controlled from external MIDI hardware. This phase collects the shared parts; each phase applies them to its own components.

- [x] 16.1 Touch support in every component:
  - [x] 16.1.1 Pointer events only (mouse, pen, touch with the same code), no functions available only on hover
  - [x] 16.1.2 Hit areas of at least 48 px also for small controls (square keys, knobs), with the visual size unchanged
  - [x] 16.1.3 Multi-touch: several faders, knobs and keys moved or pressed at the same time
  - [x] 16.1.4 No accidental scrolling or zooming while a control is dragged; long press instead of right click
  - [x] 16.1.5 Gestures where useful: pinch zoom and two-finger pan in the timeline, the 3D stage and the mapping editor (the 3D stage: one finger orbits, two pinch and pan, set explicitly in `stage-view.ts`)
  - [x] 16.1.6 Touch mode with larger controls, chosen per device
- [x] 16.2 MIDI layer shared by the whole application (Web MIDI API, permission granted by the main process):
  - [x] 16.2.1 Detection of MIDI devices and hot plug, with status in the interface
  - [x] 16.2.2 MIDI learn on any control: faders, knobs, keys, go and back, scenes, chasers, cues, grid widgets (MIDI key of the top bar with a long press, decided by the human on 2026-11-27)
  - [x] 16.2.3 Feedback to the controller: LEDs, motorized faders, displays, rings of the encoders (displays of Mackie Control left out: no verified source of their messages yet)
  - [x] 16.2.4 Pickup (soft takeover) for faders and knobs without motors, to avoid jumps
  - [x] 16.2.5 Notes, control change, program change, pitch bend, relative encoders, MIDI Show Control
  - [x] 16.2.6 Mappings saved per show and per workstation (the same show on different hardware)
  - [x] 16.2.7 Ready-made profiles for common controllers (for example Akai APC, Novation Launchpad and Launch Control, Behringer X-Touch, Korg nanoKONTROL), also in Mackie Control mode: guided profiles and an automatic Mackie Control profile (decided by the human on 2026-11-27)
  - [x] 16.2.8 Monitor of the received and sent MIDI messages
- [x] 16.3 Other controllers:
  - [x] 16.3.1 OSC control surfaces (for example TouchOSC): a surface listens on a UDP port, its controls are mapped to the same targets as MIDI (learned with the MIDI learn of the top bar), the state goes back to its address (LEDs, faders), monitor of the messages (decided by the human on 2026-12-09; headless tested with real UDP)
  - [x] 16.3.2 Stream Deck (second generation: MK.2, original v2, XL, Neo) over WebHID with a protocol written by us, no dependency (decided by the human on 2026-12-09): keys mapped with the MIDI learn, the faces of the keys drawn from the names of the targets and lit when on. Protocol checked only with simulated tests: it must be tried on a real device (TESTING.md). Mini, original v1 (BMP images), Plus and pedal left out

## Phase 17 - Movement effects (EFX) for moving heads

Requested by the human on 2026-11-28: automatic pan and tilt movements, with ready shapes and shapes made by the user. They belong to the Lights client (decided by the human on 2026-11-29) and are built after Phase 27; usable in the grid and from the Direction.

Decided by the human on 2026-12-09: an EFX moves the fixtures it names (patched fixtures and/or groups, saved in the EFX); EFX are also clips of the light tracks of the timeline, so the Direction can start and stop them on the Lights client. Built in this order:

- [x] 17.1 EFX engine (headless tested; no editor UI yet, that is 17.6) and the ready shapes: the fixtures follow a closed path in pan and tilt (16-bit where available) with size, rotation, speed (also following the shared tempo), direction, loop, bounce or one shot, the offset between fixtures, and the centre (around where the fixtures already point, or a centre of its own); circle, eight, line, square, triangle, diamond and Lissajous curves (17.2 and 17.4 with it); saved in the show; started and stopped with a fade of the size
- [x] 17.3 Shapes of the user (closed path of points on a pan/tilt square, optionally a smooth curve) and presets of parameters, saved in the show and reused (data and engine headless tested; the drawing on the square is in the editor of 17.6)
- [x] 17.5 EFX started and stopped like scenes and chasers: grid keys and monitors, MIDI keys, EFX clips on the light tracks (also the tracks of the clients of a Direction, with the EFX listed in their definitions and the directed command `efx.setActive`), scenes that start EFX, and the picture of the running show for a redundancy (headless tested). The panel with the bank of 12 keys is part of the editor (17.6)
- [x] 17.6 Editor in the Console section: panel with the bank of 12 EFX keys (press turns on and off, Edit and empty keys open the dialog, Stop all), dialog with all the parameters, the fixtures and groups, presets and a preview of the path with the heads moving along it, and the dialog of the shapes of the user drawn on the square (`PathEditor` in the framework); the 3D stage follows the heads by itself because it reads the output frames (not yet tried by eye: see TESTING.md)
- [x] 17.7 Demo project and import from other shows: the demos have three EFX (wash circle, beams eight on the shared tempo, gobo heart drawn by the user), a preset, a scene that starts one and an EFX clip on the light track of the timeline (also on the Direction demo); the import dialog has an EFX category with their fixtures, groups and shape of the user (headless tested)

## Phase 18 - Detachable sections

Requested by the human on 2026-11-29, done before the rest of Phase 15: the working sections (console, grid, timeline, patch and the others of the status bar) can leave the main window and live in windows of their own, kept in sync with the show like the main one.

- [x] 18.1 A section is detached with a key in the top bar of the window or by dragging its tab out of the main window, and attached again with the key of its window or by closing it
- [x] 18.2 The tab of a detached section brings its window to the front; the main window shows another section meanwhile
- [x] 18.3 Every window has the full top bar and its own fullscreen key; detaching while the main window is fullscreen takes the main window out of fullscreen
- [x] 18.4 Detached sections remembered per computer, with position, size, screen and fullscreen, and opened again with the show

## Phase 19 - Core and clients (superseded)

A core holding the shows, with every interface as its client. Superseded on 2026-11-29 by the project contexts (Phases 20 to 27, decided by the human). Done and kept: the engine in `src/core`, free of Electron and checked by the build, with the hardware behind interfaces (19.1.1), the trash of the show, the media addresses with the show id. Done and removed with Phase 20: the core alone and the shows in threads (19.2); the open shows panel gives way to the project start page.

## Phase 20 - Foundations of the project contexts

Decided by the human on 2026-11-29 (see `MEMORY.md`, Project contexts and networked clients): every client (an Electron instance) keeps its own project, hardware and media; a project says which contexts it covers; the Direction client runs the timeline and drives the other clients; redundancy clients stand ready for a client. Phases 20 to 27 build it in this order, then come Phases 17, 16.3, 13.10, 10.3, 11 and 12.

- [x] 20.1 Removal of the core alone, of the show threads and open shows panel, of the master and node sessions (session panel, replicas, joining, copies of a node); kept: edit locks, remote clients, detachable windows, versioned copy of files, network clock, discovery
- [x] 20.2 Operators of a project: name, to be known on the network, and 4 digit PIN, all with the same permissions (no administrators, no access per section); a remote client enters with an operator of its own, per tab
- [x] 20.3 Contexts of a project, chosen with checkboxes when it is created and changed later in its settings: Lights, Audio, Video, Gobo, Direction, combinable; Redundancy alone; the sections follow the contexts, data of a context taken away is kept; older shows open as Lights, Audio and Video
- [x] 20.4 "Show" becomes "project" in the interface, start page with new, open and import
- [x] 20.5 Logical outputs and a hardware map per machine: the project uses logical outputs (universes, video outputs, audio buses, mixers) and each machine maps them to its own devices; what is missing is told
- [x] 20.6 Remote client (browser): an operator of its own, the same controls of the contexts, no 3D stage, no video preview, no hardware, one window
- [x] 20.7 Scenes hold the parts of the active contexts; grid in every context with the commands of the active contexts; MIDI controllers in every client, timecode in Direction
- [x] 20.8 Demo projects, `TESTING.md` and documentation updated

## Phase 21 - Lights client

- [x] 21.1 Lights context: patch, fixtures, matrices, basic console, groups, light hardware (USB DMX, Art-Net) and the 3D stage
- [x] 21.2 3D stage lights only: LED walls show their colored test image, projection screens stay white, video projectors are scenery without cones; nothing of the video in the 3D stage
- [x] 21.3 Pixel mapping from a video output only in projects that are both Lights and Video, from real or virtual outputs; pixel mapping from images stays
- [x] 21.4 Movement effects (EFX) of Phase 17 belong to this client
- [x] 21.5 Definitions given to the Direction: scenes, chasers, cues, groups (EFX join them with Phase 17.5)

## Phase 22 - Audio client

- [x] 22.1 Audio context: audio section, playlist, external mixers and audio hardware
- [x] 22.2 A device set for an output and not present falls back to the default device of the computer
- [x] 22.3 Definitions given to the Direction: playlist items with their durations, mixer scenes

## Phase 23 - Video client

- [x] 23.1 Video context: video section and video hardware, no 3D stage
- [x] 23.2 Kinds of video output: projector, screen, LED wall, virtual (no screen: multiview and pixel mapping); mirror and 180 degrees turn for all
- [x] 23.3 Video mapping of the projectors, fixed: polygonal grid starting as a rectangle, added vertices, rounded corners, moved inner points, picture warped live; masks and edge blending; test image, snap and zoom; no mapping presets (older ones and the mapping track removed); older surfaces converted
- [x] 23.4 Video switcher: presets of layers of sources (images, videos, video inputs, solid color, timers, countdowns, stopwatches, text gobos only with Gobo), sent to real or virtual outputs; program and preview per output; transitions cut, crossfade, through black or color, wipe, slide, with duration, key and manual T-bar (also MIDI)
- [x] 23.5 Sources placed with handles on the preview (position, size, rotation, fit), cropped and adjusted (opacity, brightness, contrast, saturation, chroma key)
- [x] 23.8 Output surfaces (decided by the human on 2026-11-29), done before 23.6:
  - [x] 23.8.1 Surfaces measured in cm or m, video outputs placed inside them, pixel density in the hardware map; older projects converted
  - [x] 23.8.2 Presets that belong to a surface, previews in its proportions
  - [x] 23.8.3 Layout editor: outputs dragged inside their surface
- [x] 23.6 Multiview window with the program of the surfaces, a window of the system on any screen, also fullscreen
- [x] 23.7 Definitions given to the Direction: presets and outputs

## Phase 24 - Gobo client

- [x] 24.1 Gobo context, combinable: text gobos on one or more video outputs, texts changed live
- [x] 24.2 Screens with timers, countdowns and stopwatches
- [x] 24.3 Reduced switcher: presets and transitions
- [x] 24.4 Definitions given to the Direction

## Phase 25 - Direction client

- [x] 25.0 Project data files in BSON with an extension of their own, our own encoder (decided by the human on 2026-11-29); old JSON projects are read and converted at the first save
- [x] 25.1 Definitions of a project (with its unique id) given live to an associated Direction and exported to a file for offline work
  - [x] 25.1.1 One format for every client, built from the project, `definitions.get` and `definitions.changed`, export to a .bdefs file of BSON and its reading (decided by the human on 2026-11-29); playlist items keep the length of their file
  - [x] 25.1.2 Given live to the associated Direction
- [x] 25.2 List of the clients on the network, association of the chosen ones, import of definition files; association by project id, automatic or by hand when ambiguous; indicator for definitions without a client on the network
  - [x] 25.2.1 Client side: the announcement tells the project (id, name, contexts) and whether it is a Direction; a channel of its own on the web server that a Direction enters with the PIN of an operator and that gets the definitions live; one Direction at a time; the client shows that it is directed (decided by the human on 2026-11-29)
  - [x] 25.2.2 Direction side: the list of the clients, association (by hand, and by itself when the project id matches), the definition files imported, indicator for definitions without a client
- [x] 25.3 Timeline only here, with the tracks of the associated clients; the timelines of older shows are kept for projects with Direction
- [x] 25.4 Commands to the clients at instants of a common network clock (scenes, chasers, cues, playlist, video presets, mixer scenes; timeline clips of the client tracks sent one by one); a client that loses the Direction goes on by hand and says so
- [x] 25.4.1 Left over from 25.4: fades of light clips and automation tracks of clients (ramps sent as timed commands), buttons on the Direction to send commands by hand. Opening and closing projects on the clients from the Direction is NOT done: decided by the human on 2026-12-09, the clients open their projects themselves
- [x] 25.5 One Direction per network: a second one does not direct (the redundancy taking over comes with Phase 26)

## Phase 26 - Redundancy

- [x] 26.1 Redundancy client: dormant, associated to a client with the PIN of one of its operators, one or more in order, with its own hardware map (the hardware map was already per machine)
- [x] 26.2 Project, media (versioned copy) and live state kept in sync, outputs off (the copy is taken; the live state is stored and applied at the takeover, 26.3)
- [x] 26.3 Takeover without a break when the client stops, told to the Direction; the client coming back becomes the redundancy. Decided on 2026-12-09: no break, so the redundancy runs the copy in a second engine kept in standby. Steps:
  - [x] 26.3.1 Hardware given to an engine (not only the global one) and a standby mode: the second engine opens the copy of the project of the client, follows its live state (restored every second with its age) and drives nothing (DMX, Art-Net, mixers, sound, video windows off)
  - [x] 26.3.2 Detection of the silence of the client (a few seconds) and takeover: the standby engine gets the hardware and the outputs, the windows, the web server and the services of the machine move to it, the Direction finds it by the project id and links again
  - [x] 26.3.3 The client coming back finds the other instance already directing its project and becomes its redundancy
  - [x] 26.3.4 Several redundancies in order: the next one takes over if the first is lost
- [x] 26.4 Redundancy of the Direction, which takes back the connections of the clients (decided on 2026-12-09: the Direction sends it the PINs of its clients; at the takeover the timeline stays where it was and the clients go on by hand until the new Direction links them)

## Known limits (to review)

Collected on 2026-12-09 from Phases 25 and 26, to be reviewed together as soon as possible (a limit that is solved is ticked and removed from here).

Takeover (26.3):
- [ ] Sounds playing on the client do not resume at the takeover (the playback of the standby engine drops the commands).
- [ ] A client whose project is closed on purpose is also taken over: there is no goodbye message that tells the redundancy to stay dormant.
- [ ] The silence before the takeover is about 9 seconds (7 of heartbeat of the client, 2 of wait): the heartbeat of a redundancy link could be shorter.
- [ ] Audio devices and video windows open after the wake, not instantly.
- [ ] The copy is the last saved version of the client plus its live state of 1 second ago: changes not saved and not in the live picture are lost.
- [ ] The old engine of the machine is stopped before the takeover and its unsaved recovery copy is kept, but its project is not reachable until the application is restarted.

Direction (25):
- [ ] The lost-link notice waits 3 seconds to ignore the temporary link of an association.

Redundancy (26):
- [ ] The PINs of the clients of a Direction travel in clear on the local network to its redundancies, and are kept in clear in the data folder of the redundancy.
- [ ] A Direction that takes over leaves the timeline paused: the operator plays it again; the clips of the client tracks already running on the clients are not resent.
- [ ] A client that comes back becomes a redundancy only if the other instance already directs (the Direction has linked it again): if it comes back first, the Direction finds two instances and the operator chooses.
- [ ] The PIN of an operator is kept in clear in the data folder of the client (as the Direction and redundancy PINs already are), so that it can follow by itself when it comes back.
- [ ] The contexts the client had stay in the project but it opens as a redundancy: going back to client is a change of contexts by hand.
- [ ] The client does not show its redundancies in its interface.
- [ ] The second redundancy takes over 4 seconds after the first would have (so the first is up and found): a slower first one is passed.
- [ ] The client does not tell a redundancy of the places before it when it is gone: after a takeover the redundancies that were behind keep their place number until the new client tells them again.

Checks:
- [ ] Public API methods that nothing in the application calls, left because they may serve remote clients: `locks.list`, `fixtures.validate`; events emitted that nobody listens to: `definitions.changed`, `redundancy.linksChanged` (the second one waits for the client to show its redundancies). To be decided at the final review (0.6).
- [ ] The interfaces of Phases 25 and 26 were never opened by eye: the live tests in TESTING.md are all open, and nothing was tried on two real computers.

## Phase 27 - Checks of the new structure

- [ ] 27.1 Tests on several real computers: lights, audio, video, gobo and direction on separate machines, with redundancy
- [x] 27.2 Demo projects for each context and a demo of a whole networked show (templates Demo Lights, Audio, Video, Gobo, Direction and Redundancy, all keeping their identity; decided on 2026-12-09)
