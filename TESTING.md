# TESTING.md - Final live tests

Checklist of the tests to run live, with real hardware, before the first release (1.0.0). It lists what has been built so far and is updated at the end of every phase or sub-phase. Automated checks run during development do not replace these tests: here the point is the real devices, the real network and a real show.

How to use it:

- check an item (`- [x]`) when it works as described;
- when something fails, leave it unchecked and add a short note under it (what happened, on which system and device);
- "Proposed" choices recorded in `MEMORY.md` (tuning, colors, defaults) are reviewed during the same session.

## Setup for the tests

- At least two computers, ideally with different systems (Windows, macOS, Linux).
- One or more Art-Net nodes, a USB DMX interface (Enttec DMX USB Pro or compatible, and an Open DMX USB if available).
- Real fixtures: dimmers or pars (RGB), at least one moving head (pan and tilt 16 bit), an LED pixel matrix or a pixel controller.
- A second display or a projector, a webcam or a capture card, an external audio interface.
- A touch screen (or a tablet connected as a monitor) for the grid and the drag and drop.

## 1. Installation and launch

- [ ] The application starts on Windows, macOS and Linux with no errors.
- [ ] It works offline (network cable removed, no Wi-Fi): no missing icons, fonts or styles.
- [ ] Interface in English and Italian; switching language updates every section.
- [ ] A language pack installed by the user appears in the settings and is applied.
- [ ] The About window shows version, license and the Aptec Studio credit.
- [ ] The fullscreen key of the top bar enters and leaves fullscreen; the icon follows the system shortcut too.
- [ ] With the application open and no input for longer than the screen and sleep timeouts of the system, the screen stays on and the computer does not sleep, on Windows, macOS and Linux (also on battery); after quitting, the timeouts work again.

## 2. Shows, templates and media

- [ ] Start page: recent shows with name, date and folder; a moved or deleted show is marked.
- [ ] New show from the "Empty show" template and from a user template; open, save, save as, rename, close.
- [ ] New show from the "Demo show" template: everything opens (fixtures, LED wall, scenes, chasers, cues, grid, audio, video, timeline) with no missing fixtures; with the video output enabled, the timeline plays lights, audio and video together.
- [ ] Unsaved changes: closing the show or the window asks to save; every answer behaves as expected.
- [ ] Autosave: kill the application during work (task manager) and reopen the show: the recovery is offered and restores the changes.
- [ ] History: after several saves the older versions are kept in `history/` (at most 10).
- [ ] Save as template, rename and delete user templates; included templates are read only.
- [ ] Export a show as `.bshow` and import it on the other computer: patch, scenes, media and settings are intact.
- [ ] Export and import a template as `.btemplate`.
- [ ] Media: import audio, video and image files (also large videos), show in the folder, delete.
- [ ] A show copied to another computer (USB stick, other system) opens with all its media: paths are portable.
- [ ] Show settings: description, notes, timecode frame rate, default fades are saved with the show.
- [ ] Default shows folder changed in the settings: new shows are created there.

## 3. Fixtures and patch

- [ ] The included library has the common models; search and categories work.
- [ ] Custom fixture editor: create a fixture with channels, ranges, modes and physical data; export and import it.
- [ ] A show with a definition missing on this computer reports it at opening and lets you import it.
- [ ] Patch on several universes; overlapping addresses are refused with a clear message.
- [ ] List view and DMX map view agree; fixture type icons are right.
- [ ] Fixture groups: create, change, delete; they work on the console and on the grid.
- [ ] LED matrix patched on several universes (for example 32 x 16 RGB): the segments match the real controller.

## 4. DMX output

- [ ] Art-Net broadcast: a real node receives every universe in use; the lights follow without flicker.
- [ ] Art-Net unicast to one or more addresses per universe; Port-Address per universe.
- [ ] ArtPoll finds the nodes on the network.
- [ ] Choice of the network interface; with the cable unplugged nothing is sent on a wrong network, and sending resumes when the cable is back.
- [ ] Output on or off per workstation.
- [ ] Frame rate of the show changed: the output follows (check with a node or a DMX tester).
- [ ] USB DMX: Enttec DMX USB Pro, Open DMX USB; one universe per interface; unplug and plug back during output.
- [ ] HTP on intensity and LTP on the other channels when several sources (desk, scenes, grid, timeline) control the same fixture.
- [ ] Grand master, blackout and full on from the top bar and from the grid.
- [ ] DMX monitor shows the real values sent, per universe.
- [ ] 16 bit channels (pan and tilt): smooth movement on a real moving head.

## 5. Simple console

- [ ] Preset A and B rows: faders move the right channels, named after the patched fixtures.
- [ ] Banks of channels and universe choice; A/B mode and single 24 channel mode.
- [ ] Flash keys; masters A and B in crossfade; grand master; home; blind (the output does not change while editing).
- [ ] Attributes panel: select one or more fixtures, their channels on the faders; pan and tilt on the jog wheels; RGB on the color wheel on a real RGB fixture.
- [ ] Scenes: record from the desk and the attributes, two banks of 12, recall with the saved fade times; non-intensity channels follow the fade.
- [ ] Several scenes on together; scene master.
- [ ] Chasers: steps from scenes, step and fade time, bpm and tap tempo, loop, back and forth, random, one shot.
- [ ] Live cues: Go, Back, Pause, current and next cue, fade progress, follow time; reordering by drag and drop renumbers as expected.
- [ ] Values shown as percentage or 0-255, chosen separately for faders and knobs.

## 6. LED matrices

- [ ] Matrix preview in the Matrices section matches the real wall (pixel order, start corner, snake).
- [ ] Basic effects (solid, gradient, scroll, text) and preset animations (rainbow, wave, sparkle, fire, pulse, plasma, chase) with chosen colors, live on the real wall.
- [ ] Image effect from the show media (fit, fill, stretch).
- [ ] Effects recorded in scenes and recalled with the scene.
- [ ] Frame rate and smoothness of the effects on a large matrix spread over several universes.

## 7. Virtual console grid

- [ ] Pages with their columns and rows; cells adapt to the window and to a small screen.
- [ ] Widgets: key, fader, knob, color picker, XY pad, label, monitor; edit mode and run mode.
- [ ] Links: scenes, chasers, groups, cues, masters, DMX channels, desk commands, audio player, timers.
- [ ] Touch screen: several faders and keys at the same time with multi-touch, no wrong presses.
- [ ] Widgets moved and resized in edit mode, also by touch.

## 8. Audio

- [ ] Audio devices listed; output on an external audio interface.
- [ ] Playlist: play, pause, stop, next, previous, auto advance, volume.
- [ ] Items with start and end time, fade in and fade out, loop.
- [ ] A scene with an audio item starts it with the fades of the scene; cues and grid keys start audio.
- [ ] Audio stays in sync with lights and video over a long show (no drift).

## 9. Video

- [ ] Displays listed; output fullscreen on a second display or a projector; window output with position and size.
- [ ] Stacking order of several outputs on the same display.
- [ ] Layers: video, image, opacity, fit; transitions; preview and program with Take and transition time.
- [ ] Video inputs: webcam and capture card as layer sources, quality and frame rate per layer; latency acceptable for a live show.
- [ ] Program recorded in scenes and recalled with the scene.
- [ ] Text gobos: text, font, size, outline, mask (circle and image), soft edge, focus, rotation, prism, animations, dynamic texts (song, timecode, clock, countdown).
- [ ] Timer screens: clock, countdown, countdown to a time, stopwatch; behavior at zero; control from the Video section and grid keys.
- [ ] Long videos play smoothly in fullscreen (no dropped frames, no tearing) on every system.

## 10. Timelines

- [ ] Several timelines per show; tracks added, removed, moved, put in folders, muted, resized; zoom and scrolling.
- [ ] Light, audio, video and automation tracks play what they should, on the right outputs.
- [ ] Clips: move (also to another track), resize, fades, snap (bars, beats, seconds, frames), selection, duplicate, split, undo and redo.
- [ ] Playback with loop; the timecode display of the top bar follows the playhead.
- [ ] Lights, audio and video stay in sync during a whole song and over a long run.
- [ ] Audio clips show the waveform of the part of the file they play, also after trimming the start; long files (10 minutes and more) load without freezing the window.
- [ ] Markers: added with the Marker key, the M key and a double click on the ruler; moved by dragging with snap; a press moves the playhead to them; renamed, moved and deleted from their dialog; undo and redo.
- [ ] In go mode playback pauses exactly on a stop marker and Play continues from there.
- [ ] Recording: with tracks armed and the record key on, play and use memory keys, cues, master and group faders, the audio player and Take on the video outputs; every action becomes a clip or a curve on the right armed track, with the right times and fades, and plays back the same; Undo removes the whole pass.
- [ ] Recording over a loop adds a pass for every turn; recording with real controllers (MIDI faders, when available) gives smooth curves.
- [ ] Markers panel: Go continues to the next stop, a second Go while playing does nothing; Back goes to the previous marker, playing or paused; a row moves the playhead; the next stop and the current marker follow the playhead during a whole show.

## 11. Drag and drop

- [ ] Every reorderable list (tracks, folders, cues, playlist, video layers and the others) moves by mouse and by touch, with the preview of the drop place and the animation of the neighbors.
- [ ] Dropping a track into a folder works; long press starts the drag on touch without blocking scrolling.

## 12. Operators

- [ ] A new show always asks for the administrator and their PIN; it asks for the PIN at every opening, on every computer.
- [ ] A show without operators (older show, archive) asks for the administrator before anything works, also from the grid and MIDI controllers; saved, it asks for the PIN at the next opening.
- [ ] Operators with sections hidden, read only and editable: tabs and sections follow the profile.
- [ ] Read only: the section can be seen and played (scenes, cues, video take, timeline) but changes are refused.
- [ ] Change operator from the top bar key; the last section opens again after the PIN.
- [ ] Wrong PIN: message; after 5 wrong PINs the keypad is locked for 30 seconds.
- [ ] Several administrators; the last administrator cannot lose the role; the operator who entered cannot be deleted.
- [ ] Show settings available only to administrators.
- [ ] A protected show moved to another computer keeps its operators; templates never carry operators, new shows have only their administrator.

- [ ] An operator with read-only sections sees their editing controls dimmed and cannot use them (mouse, touch and keyboard), while faders, memory keys, cues, transport, Go and Take still work; the timeline cannot be recorded.

## 12a. Shared tempo

- [ ] A chaser with the shared tempo changes step exactly on the beats of the timeline playing (watch it against the audio of a song with a click), and goes back to its own bpm when the timeline stops; the top bar shows the right tempo.

## 12b. External mixers

- [ ] X32 or M32: a recall from the mixer dialog, from a scene, from a cue and from a mixer track loads the right scene of the show loaded on the mixer (check that the number shown on the mixer matches).
- [ ] X Air or MR (XR12, XR16, XR18, MR18): snapshots 1 to 64 are recalled.
- [ ] Wing: with a show loaded on the mixer, the right item of the show list is recalled.
- [ ] Generic OSC with another device or software (for example QLab or Reaper): the address with the number arrives as expected.
- [ ] A mixer that is off or unreachable never blocks the show; the test row reports the error.

- [ ] MIDI mixer (for example Allen & Heath SQ or Qu, Yamaha): scenes recalled by program change, with bank select above 128; check that the scene numbers match.

## 13. Import from another show

- [ ] Import dialog: source among the recent shows and from a folder; categories and single items with toggles.
- [ ] A protected source asks for the PIN of its administrator; no PIN when the same administrator (same name and PIN) entered the open show.
- [ ] Dependencies: choosing a chaser brings its scenes, and the scenes bring their fixtures, matrices, audio, video and media.
- [ ] Conflicts: add, replace and skip for occupied slots, overlapping addresses, different files with the same name, operator names; imported scenes drive the moved fixtures on the real rig.
- [ ] Two operators with the same PIN after an import: the keypad offers their names.

## 14. Stability

- [ ] A whole show run (several hours) with lights, audio, video and timeline: no slowdowns, memory and CPU stay stable.
- [ ] Quit and restart during a show: everything comes back as saved.
- [ ] Two instances on the same network do not disturb each other's Art-Net output when configured on different universes.

## 15. MIDI controllers

- [ ] Plugging and unplugging a USB MIDI controller updates the list in the MIDI panel of the show settings, while the application runs.
- [ ] The MIDI key turns learn on only after a long press (the ring fills); a short press does nothing, and a short press turns learn off.
- [ ] MIDI learn with a real controller: faders on masters and Preset A channels, buttons on memory keys, cues, blackout, audio and timeline transport, grid widgets; the mappings work after saving and reopening the show.
- [ ] Pickup: a fader without motor does not move its target until it reaches the current level.
- [ ] The same show on two workstations with different controllers keeps the mappings of both.
- [ ] Feedback: LEDs of pads follow scenes, chasers, blackout and transport; motorized faders follow masters moved from the interface and do not fight the hand; LED rings of encoders follow their level.
- [ ] Endless encoders in both relative encodings move their level in small steps in the right direction.
- [ ] MIDI Show Control from a show controller (for example QLab): Go with and without a cue number, Stop, Resume, Reset; other device IDs are ignored.
- [ ] The monitor shows what the controller sends and what Backshade sends back.
- [ ] Guided profiles with each real controller (APC mini and mk2, Launchpad, Launch Control XL, nanoKONTROL2, X-Touch Mini): every asked control is learned, LEDs light in the documented colors.
- [ ] Mackie Control profile with a real surface (X-Touch, X-Touch One, iCON): faders, motorized feedback, V-Pots, Select, Mute, Solo and transport do what the MIDI panel says.
- [ ] MIDI timecode from a DAW or a timecode generator at 25 and 30 fps: the timeline starts, follows, locates after a jump of the DAW and pauses when it stops; the start timecode works with 01:00:00:00.

## 16. Touch screens

- [ ] On a touch screen the automatic touch mode turns on; keys, fields and rows are easy to hit; it can be forced on or off per device.
- [ ] Several faders and keys moved and pressed together with several fingers (console, grid).
- [ ] Long press in the timeline: opens a clip, adds a clip, opens or adds a marker, removes an automation point; the system menu never appears.
- [ ] Pinch zoom in the timeline follows the fingers and lands on the right point; scrolling with one or two fingers works; the page never zooms.
- [ ] Small square keys and knobs can be hit with a finger also slightly outside their drawing.
- [ ] Compact layout: without the touch mode, keys and section tabs (40 px with a 48 px hit area) are still comfortable on a real screen; neighbouring keys are never hit by mistake.
- [ ] Compact layout on the real screens used live (laptop, small and large monitor): texts are readable, nothing overlaps, the compact faders are long enough.

## 17. File manager

- [ ] On Windows, macOS and Linux the home folder and external drives (USB sticks, other disks) are listed; a drive plugged in appears when the manager is opened again.
- [ ] Opening, importing and exporting shows and templates, fixtures and media; overwrite asks first.
- [ ] New folder, rename, copy and move large videos also between drives, and delete. Move to the trash inside a show: the item goes to the `trash` folder of that show (also on a network drive), the key is disabled outside a show; the trash is not in archives, templates, "save as" copies nor in the copies of the machines.
- [ ] The open show and its folders cannot be removed; a link cannot lead outside the places.

## 18. Remote control from a browser

- [ ] From phones, tablets and another computer on the same network (Wi-Fi and cable): the address of the Application settings opens the login; the PIN of the operator entered works, others and nobody entered are refused.
- [ ] Changes made on the browser and on the computer reach each other; media and video previews play on the browser.
- [ ] Changing or leaving the operator on the computer disconnects the browser, which asks again.
- [ ] Turning off the Wi-Fi of a phone while holding a flash key releases it within about 10 seconds; reconnecting brings the page back.
- [ ] From a browser: close the show, open another one and enter with its PIN; the computer shows the same operator. After the operator leaves on the computer, entering again from the browser asks the PIN.
- [ ] Firewall of Windows and macOS: the first start asks to allow the network; the browser connects after allowing it.
- [ ] Safari on iPhone and iPad, Chrome on Android, Firefox: every section works.
- [ ] Remote control from the start page: instances on Windows, macOS and Linux find each other with their names (check the firewall asks to allow the network); the typed IP address works when the search finds nothing.
- [ ] Inside the application the controlled instance works as in a browser; Close brings back the start page and opening it again asks the PIN.
- [ ] Sending files from a phone (photos, videos from the gallery, audio) and a tablet into the media and into a folder: large videos over Wi-Fi, the progress, cancel, and a lost connection leaves nothing behind.
- [ ] Inside the application the remote control opens the system file window to send files of this computer.
- [ ] The QR code (start page and Application settings) is read by the camera of an iPhone and of an Android phone and opens the login; with several networks the chosen address is the reachable one.

## 19. 3D stage

- [ ] On Windows, macOS and Linux the key of the top bar opens the stage window; the models are drawn (WebGL available), also on computers with older or integrated graphics.
- [ ] Mouse: middle button orbits, with Shift pans, wheel zooms towards the pointer, double press centres; tools and keys O, H, Z, Space, Shift+Z; also with a trackpad. Touch screen of the computer: one finger orbits, two fingers pinch and pan.
- [ ] A phone or another computer connected to the show has no 3D stage, also when the address of its page is typed.
- [ ] Hanging on joints and tower sides matches how the fixtures are really clamped.
- [ ] Editor on a touch screen: a tap selects, the arrows and rings can be dragged with a finger without moving the camera.
- [ ] A stage built like a real one (truss, decks, hung fixtures) in a venue: the 20 cm grid is fine enough; heights and distances match the measures.
- [ ] Live view next to the real rig: colors, intensity, pan and tilt directions, travel and speed, zoom and strobe rate match the fixtures (moving heads hung and standing).
- [ ] Live view fluid on the show computer with the whole patch placed, at each quality level, while the engine keeps its timing (check the DMX output does not stutter).
- [ ] Operators: stage hidden (no key in the top bar), read only (no handles) and editable; changing operator updates the open stage window.
- [ ] Save, close and reopen the show, also on another computer: the stage is the same.
- [ ] Moving the window to a second screen and resizing it keeps the view sharp and proportioned; closing the main window closes it.
- [ ] Model library: sizes of truss, towers, decks, stairs, risers and PA match the real ones used; a rig of a real show can be built with the available pieces.
- [ ] Placing the fixtures of a real patch gives the right model (spot, wash, beam, PAR, LED bar, blinder, strobe); LED bars, blinders and strobes light in the right direction in the live view.
- [ ] A large stage (full truss, many musicians) opens in a reasonable time and stays fluid on the show computer.
- [ ] Stairville Stage Quad LED RGB WW on the real unit, every mode (2, 4, 5, 8, 10, 18 channels): channels, spot order from left to right, strobe; the 3D stage shows the same colors on the same spots.
- [ ] Stairville LED BossFx-1 Pro on the real unit, every mode (3, 5, 10, 28 channels): derby and spot order, rotation, laser, strobe LEDs and UV. Check with care what stays on in blackout (laser and strobe LEDs are not stopped by it) and use the safety switch.
- [ ] Wind-up stand: the arrow on its top can be dragged with mouse and finger; mounted bars sit as on the real stand at the same height.
- [ ] Blackout and grand master at zero stop the laser and the strobe LEDs of the real BossFx in 3, 10 and 28 channel mode; raising them brings back what the desk sends.
- [ ] Automatic quality on the show computer settles on a level that keeps the frame rate; shadows stay usable.
- [ ] Effects against the real units: derby rotation way and speed, laser colors, strobe and UV LEDs, focus, frost, iris and color macros of the moving heads; a dimmer curve drawn from the real fixture matches what is seen.
- [ ] Curve editor of the fixture editor with a finger: add, drag and remove points.
- [ ] Gobo masks made from the real gobos of a fixture: choose them in the fixture editor, compare projection, rotation way and speed, and the prism pattern with the real fixture.
- [ ] Choosing a mask image from a remote client (sent with "Send from this device").
- [ ] Prism and gobo shake, rotation, indexing and zoom against the real fixtures: speeds, ways and the width of the movement.
- [ ] Many gobo fixtures projecting at once on the show computer: the frame rate holds with automatic quality.
- [ ] Import the 3D stage from a real previous show, adding to and replacing the one there.
- [ ] Import real `.obj` models of different origins (CAD, 3D editors): size, orientation, colors; large files open in a reasonable time.
- [ ] Copy a show with imported models to another computer: the models are there.
- [ ] Libraries across two computers: a show with its own fixtures and models opens complete on a computer that never had them.

## 20. Videomapping

- [ ] On a real projector: surfaces and corners line up with the real shapes; arrow keys move by one pixel; editing from a phone or tablet.
- [ ] Videos on several surfaces stay smooth at the output resolution on the show computer, also with transitions, timers and text gobos.
- [ ] Video inputs (cameras) mapped on a surface.
- [ ] Mesh warp on a real curved or irregular surface: 4 x 4 and finer grids are enough; dragging points with a finger on a tablet.
- [ ] Masks on a real projector: shapes follow the scenery, soft edges look right, dragging points and curve handles is precise with mouse and finger.
- [ ] Edge blending with two overlapping projectors: with the same width on the facing sides no brighter or darker band appears with the right gamma, and the black level compensation hides the doubled black.
- [ ] Mapping presets: recall from scenes, cues, grid keys and a mapping track during a show; the morph is smooth at the output resolution with videos playing, also with masks and edge blending changing.
- [ ] Mapping editor on a real touch screen: two fingers zoom and move the picture, dragging points with a finger snaps as expected and can be turned off.
- [ ] Pixel mapping on a real LED wall over Art-Net: colors, pixel order and smoothness, delay from the projected picture, with the output on and off; several matrices on the same output; a video input as source.
- [ ] 3D screens and LED walls on the show computer: frame rate of the live view with several large screens and moving lights (on the development PC about 28 frames a second with the demo screens), videos in step with the real output also after several minutes, long videos and videos with sound-less loops, camera inputs on a screen, a tulle screen looking sensible.
- [ ] Rear projection with a real fabric: the mirrored output reads right from the audience; a projector with its own mirror setting is left without the output option.
- [ ] Projectors of the 3D stage against the venue: rectangles and overlap matching the real projection, the question behind or upside down matching what the real projector needs (a projector hung upside down often turns its image by itself), frame rate with several projectors on a screen.

## 20a. Detached sections

- [ ] Two or three sections in their windows on separate screens: everything stays in sync with the main window (faders, memories, timeline playhead, patch changes), no lag worth noticing.
- [ ] Dragging a tab out of the main window on Windows, macOS and Linux (X11 and Wayland): the window opens where the tab was released, or near the main window when the system does not tell the position.
- [ ] Fullscreen of each window on its own screen; detaching from a fullscreen main window; closing and opening the application again: the windows come back on their screens, also with a screen unplugged meanwhile.

## 21. Multi-device session

- [ ] Two or more computers on the same network: the session is found by the search and by typing the address; firewalls of Windows and macOS let it through.
- [ ] Joining with an operator PIN; refused for an operator already on another machine; closing the session and losing the network are shown on the nodes.
- [ ] Mirroring on two computers: faders, memories, cues and timeline follow without visible delay on a busy network; large videos copied the first time and only changes afterwards; the copy updated after the master changed the show while the node was off. The dialog on rejoining and the notices of the others' changes are readable and not too frequent with several operators editing; saving from a node writes the show on the master.
- [ ] Copy of a show with several gigabytes of media over Wi-Fi: the progress is understandable, the master stays responsive while it lists and sends the files, a dropped network resumes on the next join.
- [ ] Copy errors on real machines: pulled network cable, master switched off, node disk full or folder not writable: the reason in the dialog says what happened and what to do.
- [ ] Latency and clock difference on a wired network and on a busy Wi-Fi: values plausible and steady, the slow network notice only when it makes sense.
- [ ] Outputs on separate computers: pulling the power or the network cable of a node frees its outputs within about 10 s and raises the notice; a spare computer takes them; the node coming back is told which ones it could not take.
- [ ] Universes taken by a node with real fixtures and Art-Net or USB interfaces of that computer: no flicker or double signal when taking and leaving, fades and chasers in step with the master by eye, also over Wi-Fi; a long show without drift; pulled cable on the node holds the last look, and a spare computer or the master takes over.
- [ ] Crossfades pressed one over the other with moving heads (cues, scene keys, crossing light clips): pan, tilt and colors move straight, with no jump or shake.
- [ ] Video outputs taken by a node with real screens and projectors: right screen (automatic and chosen), fullscreen, no black gap worth noticing when passing from the master, videos in step with the master and with each other after a long time, camera inputs of the node, pixel mapping on a real LED wall from a node. A node with a single screen: the output covers its interface, as on the master.
- [ ] Sound on a node with real audio interfaces: right device for player and tracks (automatic and chosen), no click or gap when taking or leaving an output, in time with the lights and video of other machines by ear, long songs not drifting apart, mixer scenes recalled once (OSC and MIDI mixer on the node). Pulled network cable while a song plays: it goes on to its end.
- [ ] A node cut from the master goes on for a long time: chasers, cue follows, timeline with sound and video, playlist, all without a glitch at the moment of the cut.
- [ ] Master computer switched off hard (power) while a node runs lights, video and sound: nothing changes on the node; on restart the question appears, no flicker on the Art-Net fixtures while opening the show, the node comes back and goes on, aligning it works. With a node never coming back, closing the session (or "Drive everything here") gives the outputs back.
- [ ] Rejoining on real computers: network cable pulled and put back (node and master side), Wi-Fi dropping, master computer restarted, master with a new address: the node is back within some seconds, with no black frame on its screens, no restart of the song and no flicker of the lights; the notices on both are clear. With "Take back" pressed meanwhile, the node takes the output again.
- [ ] Section by section on a node: nothing offers what only the master can do without a clear message.
- [ ] Edit locks with two operators on two computers (and a phone as remote client of one of them): opening the same scene, cue, fixture, mapping, universe or mixer, the second sees who is editing it and cannot change it; the same timeline shown on both, the grid in edit mode and the 3D stage in setup are held by the first, and the second can edit as soon as the first leaves; closing the window, pulling the network of a node or locking the phone frees what it held within some seconds.

## 22. Core alone

- [ ] On Windows, macOS and Linux `npm run start:core` (later the executable of the core) starts without Electron, writes its data in "Backshade Core" in the data folder of the system (or the folder of `--data`), and stops cleanly with Ctrl+C and with the stop of a service.
- [ ] A browser on another device opens the address of the core and sees the interface and its languages.
- [ ] Several shows open on one core, each with its own clients and Art-Net universes; a show stays on air for 60 s when the network of its last client drops, then it ends and offers its recovery copy when opened again.
- [ ] A show thread stopped by force (killed from the system monitor, or hung): the clients get the notice, the show comes back with its unsaved changes and its scenes, cues and timeline where they were, the lights hardly move.
