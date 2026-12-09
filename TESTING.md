# TESTING.md - Final live tests

Checklist of the tests to run live, with real hardware, before the first release (1.0.0). It lists what has been built so far and is updated at the end of every phase or sub-phase. Automated checks run during development do not replace these tests: here the point is the real devices, the real network and a real show.

The interface says "project" for what this list and the code call a show.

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
- [ ] New projects go to Documents/Backshade/Projects; a default folder chosen before is kept.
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
- [ ] External audio interface unplugged while the player and a timeline play: the sound goes on from the default output; plugged in again, it goes back to the interface by itself; the I/O section shows it as missing meanwhile.
- [ ] Audio taken away from the contexts of a project while it plays: player and audio tracks stop, timeline mixer tracks recall nothing; put back, playing works again.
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
- [ ] Recording over a loop adds a pass for every turn; recording with real controllers (MIDI faders, when available) gives smooth curves.
- [ ] Markers panel: Go continues to the next stop, a second Go while playing does nothing; Back goes to the previous marker, playing or paused; a row moves the playhead; the next stop and the current marker follow the playhead during a whole show.

## 11. Drag and drop

- [ ] Every reorderable list (tracks, folders, cues, playlist, video layers and the others) moves by mouse and by touch, with the preview of the drop place and the animation of the neighbors.
- [ ] Dropping a track into a folder works; long press starts the drag on touch without blocking scrolling.

## 11a. Contexts of a project

- [ ] A new show asks which contexts it covers: the demo template checks Lights, Audio, Video and Direction, the empty one none; creating without any is refused; Gobo and Redundancy cannot be chosen yet.
- [ ] Changed in the show settings, the tabs, I/O panels and blackout key follow at once in the windows and browsers; a context taken away keeps its data when added back.
- [ ] Without Lights nothing is sent on Art-Net and USB; without Video the output windows close.
- [ ] A show saved before this version opens as Lights, Audio and Video.

## 11b. Hardware map

- [ ] A project opened on another computer asks to assign screens, audio devices, universes and mixers before going on; confirmed, it does not ask again; closing from the dialog leaves the project.
- [ ] I/O section: changing screen, window, audio device, universe destination or mixer address takes effect at once on real hardware and does not mark the project unsaved; a saved device not connected is shown as missing.
- [ ] The same project copied on two computers keeps two different maps.

## 11c. Scenes and grid by context

- [ ] In a project without Audio or Video a scene plays only its lights (and what the other contexts allow); recorded again, its song and video program are kept and play once the context is back.
- [ ] Grid widgets of other contexts are dimmed and do nothing with touch and mouse; in edit mode they can be moved or removed.
- [ ] Without Direction no timecode is shown, in the top bar and in the settings.

## 12. Operators

- [ ] A new show always asks for its first operator and their PIN; it asks for the PIN at every opening, on the computer and in every tab of a browser.
- [ ] A show without operators (older show, archive) asks for the first operator before anything works, also from the grid and MIDI controllers; saved, it asks for the PIN at the next opening.
- [ ] Every operator sees and edits every section, manages the operators and the show settings; names and PINs cannot be repeated (also "anna" and "Anna").
- [ ] Change operator from the top bar key; the last section opens again after the PIN. Leaving on the computer leaves the tabs of the browsers as they are, and the other way round.
- [ ] Wrong PIN: message; after 5 wrong PINs the keypad of the computer is locked for 30 seconds, a device on the network for 5 minutes.
- [ ] The operator who entered here and the last operator cannot be deleted; deleting an operator, or changing its PIN, puts out the clients that used it.
- [ ] A protected show moved to another computer keeps its operators; templates never carry operators, new shows have only their first operator.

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
- [ ] A protected source asks for the PIN of one of its operators; no PIN when the same operator (same name and PIN) entered the open show.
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

- [ ] From phones, tablets and another computer on the same network (Wi-Fi and cable): the address of the Application settings opens the interface; with a show open each tab asks the PIN of an operator and can be another operator than the computer; without a show open the first device uses the computer (projects, media, hardware settings) and the others wait until it leaves or a show is opened.
- [ ] Changes made on the browser and on the computer reach each other; media and video previews play on the browser.
- [ ] Changing or leaving the operator on the computer does not touch the tabs; reloading a tab asks its PIN again.
- [ ] Turning off the Wi-Fi of a phone while holding a flash key releases it within about 10 seconds; reconnecting brings the page back.
- [ ] From a browser: close the show, open or create another one and enter with its PIN; the computer asks its own PIN.
- [ ] Firewall of Windows and macOS: the first start asks to allow the network; the browser connects after allowing it.
- [ ] Safari on iPhone and iPad, Chrome on Android, Firefox: every section works.
- [ ] Remote control from the start page: instances on Windows, macOS and Linux find each other with their names (check the firewall asks to allow the network); the typed IP address works when the search finds nothing.
- [ ] Inside the application the controlled instance works as in a browser; Close brings back the start page and opening it again asks the PIN.
- [ ] Sending files from a phone (photos, videos from the gallery, audio) and a tablet into the media and into a folder: large videos over Wi-Fi, the progress, cancel, and a lost connection leaves nothing behind.
- [ ] Inside the application the remote control opens the system file window to send files of this computer.
- [ ] The QR code (start page and Application settings) is read by the camera of an iPhone and of an Android phone and opens the interface; with several networks the chosen address is the reachable one.
- [ ] In a browser the video section shows still pictures (no video playing, no camera), and I/O has no hardware map, network or USB panels.

## 19. 3D stage

- [ ] On Windows, macOS and Linux the key of the top bar opens the stage window; the models are drawn (WebGL available), also on computers with older or integrated graphics.
- [ ] Mouse: middle button orbits, with Shift pans, wheel zooms towards the pointer, double press centres; tools and keys O, H, Z, Space, Shift+Z; also with a trackpad. Touch screen of the computer: one finger orbits, two fingers pinch and pan.
- [ ] A phone or another computer connected to the show has no 3D stage, also when the address of its page is typed.
- [ ] Hanging on joints and tower sides matches how the fixtures are really clamped.
- [ ] Editor on a touch screen: a tap selects, the arrows and rings can be dragged with a finger without moving the camera.
- [ ] A stage built like a real one (truss, decks, hung fixtures) in a venue: the 20 cm grid is fine enough; heights and distances match the measures.
- [ ] Live view next to the real rig: colors, intensity, pan and tilt directions, travel and speed, zoom and strobe rate match the fixtures (moving heads hung and standing).
- [ ] Live view fluid on the show computer with the whole patch placed, at each quality level, while the engine keeps its timing (check the DMX output does not stutter).
- [ ] Operators: leaving or changing the operator updates the open stage window; without the Lights context there is no stage key.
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

## 19b. Video switcher

- [ ] "Add screen" on a real second monitor and a projector: right proportions at once, fullscreen; changing its resolution, unplugging it and choosing another screen update the surface without marking the project unsaved; the same project on a computer with a different screen.
- [ ] A surface shared by two or three real screens: measures and densities give the right pixels; pictures and wipes cross the screens as one; gaps and overlaps look as laid out; an LED wall fed by its processor in a window of its own pixels, also on a scaled desktop.
- [ ] A project saved before the surfaces opens with one surface for each output, scenes, timeline and MIDI still working, on the same screens.
- [ ] Presets per surface: the Presets panel shows only the presets of the chosen surface, with the picture in its proportions (tall, wide, square) and the handles on it; a new preset belongs to the chosen surface; "Copy to surface" makes a copy on another one; the keys under the monitors, the clip dialog of a video track and scenes offer only presets of their surface; deleting a surface deletes its presets.
- [ ] Layout editor (Video section, measured surfaces only): the surface is drawn in its proportions with its outputs; dragging a box moves it, the corner resizes it, edges and middles catch those of the surface and of the other outputs; an output can go partly outside and overlap another; arrows move by 1 cm (Shift 10 cm); the line below shows place, size in cm and pixels; the change is saved at the end of the drag and the output windows follow; pressing a box chooses the output for Settings and Mapping; with a read-only operator nothing moves; touch on a tablet; a simple surface shows no editor.
- [ ] Multiview: the key in the top bar (Video projects, desktop only) opens a window of the system with the program of every surface in its proportions, name and preset on air under each; it can be moved to another screen, resized and put in fullscreen with its key; cuts, crossfades, wipes, the T-bar, scenes, timeline clips and timers show in it as on the outputs; surfaces added, removed or renamed update it; closing the main window closes it; a browser client has no key.
- [ ] Gobo context: a project with only Gobo shows the Gobo, Media and I/O sections; Gobo has only simple screens ("Add screen"), no layout, no mapping key, presets whose sources are colors, text gobos and timers; text gobos and timer screens are edited there and show at once in the monitors and on the outputs; transitions, Take, T-bar and MIDI work as in Video; the multiview key and the hardware map (screen, fullscreen) are there; a project with Video and Gobo has both sections, text gobos are sources in Video too; a Video-only project offers no text gobos.
- [ ] Project files in BSON: a new project saves `show.bsd` (no show.json); a project still in JSON (an old one, or a copy of the demo) opens as before and after saving has `show.bsd` only; undo copies in `history/`, recovery after a forced stop (`autosave/`), "save as template" and a project made from it, export and import of a project archive (.bshow) all work; a damaged `show.bsd` says so and does not open.
- [ ] Definitions: "Export definitions" on the start page makes a .bdefs file that the file manager shows as Definitions; a project with each context exports only its parts (Lights: scenes, chasers, cues, groups; Audio: playlist items with their durations and mixers; Video: surfaces, outputs, presets, timers; Gobo alone: simple screens and text gobos); an old project with a playlist gets the lengths of its files measured when it opens (and becomes unsaved once); a file of another version or damaged is refused.
- [ ] Directed client (needs the Direction side of 25.2.2 for the real test; until then a script can connect to `ws://client:4747/api/direction` and send `{"type":"hello","direction":{"id":"x","name":"Test"},"pin":"1234"}`): a wrong PIN is refused and five of them lock that address for five minutes; a right one gets `welcome` and the definitions, and the top bar of the client (also in a browser) shows "Directed by Test" until the connection ends; a second Direction is refused while the first is linked; closing the project or opening another ends the link; a web page in a browser cannot open the channel.
- [ ] Direction on two real computers (a project with the Direction context, and a client project with Lights, Audio or Video): the Clients key of the Timeline section lists the instances found; Direct with the PIN of an operator of the client links it ("Directed by ..." on the client, also in a browser) and the Direction gets its definitions (the Direction project becomes unsaved); a wrong PIN says so; a second Direction is refused as busy; stopping and starting the client brings the link back by itself; with the same project open on two computers (a client and its copy) the Direction asks which one; Unlink keeps the definitions; Import definitions of a .bdefs makes a project that shows "No client on the network" until its client appears, and then links by itself once its PIN is known; Remove takes it away; the Direction keeps all this after saving and reopening.
- [ ] Timeline of a Direction: with a client directed, a track can be given to it in its settings ("Client"); its clips offer the scenes, chasers, playlist items (the clip takes the length of the item), presets of the chosen surface and mixer scenes that the client told; names on the clips and the header of the track show the client; changing the client of a track clears its surface, mixer and target; the tracks of a client do not play on the Direction computer, those of the Direction project do; the timeline keeps these tracks after saving and reopening, and while the client is away the definitions last known are used.
- [ ] Commands to the clients (25.4, two real computers): the Clients dialog shows a latency of a few milliseconds for a linked client; on a client track, a scene clip lights the scene on the client at the clip start and releases it at the end, a playlist item clip plays the item, a video clip puts the preset on the surface with its fade, a mixer clip recalls the scene; two clients on two clips at the same instant start together within a few milliseconds; Pause and Stop of the timeline release what is on air and clips already sent do not start later; Locate in the middle of a clip starts it at once; unplugging the network cable of a client for ten seconds makes the Direction say "Client lost: name" and the client say "Direction lost: name. Go on by hand.", and the client can be played by its operator; when the cable comes back the link returns by itself and the notice disappears.
- [ ] One Direction per network (25.5): with a Direction already linked to a client, a second Direction on the same network shows in its Clients dialog "... is already directing on this network" and Direct says so instead of linking; when the first one is closed or loses its clients, the second one links its projects by itself within a few seconds.
- [ ] Redundancy (26.1, two real computers): a new project with the Redundancy context (choosing it clears the other contexts and the reverse) has a Redundancy section; Search lists the instances with a project open; Follow with the PIN of an operator of the client links it ("Linked to ..., dormant" with the latency), a wrong PIN says so; stopping and starting the client brings the link back by itself; Leave forgets the client and its PIN; the project keeps the client after saving and reopening; a Direction does not list a redundancy project and a redundancy refuses a Direction.
- [ ] Redundancy sync (26.2, two real computers): once linked, the Redundancy section says "Copying the project: file x of y" and then "Copy of the project up to date - live state received"; `Documents/Backshade/Sessions/<project id>` on the redundancy holds the project and its media; saving the client's project, or adding a media file, updates the copy within seconds and the replaced files go to its history folder (last 10 kept); a copy cut halfway by pulling the cable goes on from the bytes already taken; unsaved changes of the client are not in the copy; a full disk says so.
- [ ] Redundancy takeover (26.3.2, two real computers): with a Direction, a client and its redundancy linked and the redundancy copy up to date, switch the client off (or pull its cable): after about 9 seconds the redundancy windows reload with the project of the client (as an ordinary project, editable and savable), lights and mixers are driven by it with the scenes and levels the client had, the Direction links to it by itself with its known PIN, and tells nothing worse than the lost link of the client; USB DMX, sound output and video windows start on the redundancy; sounds playing on the client do not resume (known limit).
- [ ] Client coming back (26.3.3, two real computers): after the takeover, start the client again and open its project: within about 10 seconds its project becomes a Redundancy (Redundancy section, linked to the instance that took over, copying) and it drives nothing; the Direction keeps directing the other instance. If the client comes back before the Direction has linked the other instance, it stays a client.
- [ ] Ordered redundancies (26.3.4, three real computers): link two redundancies to a client (the Redundancy sections of the client lists them in order); switch the client off: the first takes over after about 9 seconds and the second does not, it links to the first as its redundancy; switch the first off too: the second takes over.
- [ ] Redundancy of the Direction (26.4, three real computers): a redundancy follows the Direction (project of its Redundancy section), the Direction directs a client; switch the Direction off: the redundancy takes over as a Direction with the same timeline paused where it was, links the client by itself (no PIN asked) and the clients go on by hand in the meantime and say so; play on the new Direction commands the client again.
- [ ] Network demos (27.2, 2 to 6 real computers): on each computer make a new project from one of Demo Lights, Audio, Video, Gobo, Direction or Redundancy (the dialog asks only for the name, the operator is Demo with PIN 0000); on the Direction open Clients, link the others with PIN 0000 (they are matched by themselves, no second project appears), play the timeline: lights fade, the playlist plays, the video preset and the gobo screen change; stop and start the Redundancy on a client and switch the client off.
- [ ] Fades and automation on clients (25.4.1, two real computers): a light client track with a scene clip with fade in and fade out fades the scene on the client in time with the timeline, also after a jump into the middle of a fade; an automation track of a client (a master, a group or a scene level) moves it with the curve; pause and stop leave the curve where it was and stop the scene clips; the "By hand" dialog of the Timeline lists the linked clients and its keys act on them at once (scenes, chasers, cues, audio, video preset and take, mixer scene).
- [ ] A project saved before presets had a surface: each preset is on the surface where scenes and clips use it, a preset used on two surfaces is copied (scenes and clips point at the copies), one not used is on the first surface.
- [ ] Compose presets with videos, images, cameras, solid color, text gobos and timers; changing the preset on air leaves the output as it is until the next Take; Take all moves every output; nothing in preview takes the output to black.
- [ ] Every transition (cut, crossfade, through black and a color, wipe and slide in all directions) with videos and cameras on a real screen and through a projector mapping: smooth, no black frames when the new picture starts; the pixel mapping follows.
- [ ] T-bar with mouse, finger and a MIDI fader: it moves the picture without jerks, commits at the far end and works back the other way; Take and Take all from MIDI.
- [ ] Placing a layer with mouse, pen and finger: move, resize and rotate on the preview; crop and corrections; chroma key on a real camera with a green backdrop (edges, shadows, tolerance).
- [ ] Several placed and keyed videos at once stay smooth at 1080p on the project computer, also during a transition and through a projector mapping.
- [ ] Scenes and cues send their presets to several outputs and give back what was there; a timeline with preset clips, also adjacent ones and with fades, switches at the right instants during a long run.
- [ ] A project saved before the presets opens with presets made from its scenes and video clips, looking as before.

## 20. Videomapping

- [ ] Kinds of output: a projector has the mapping key; changed to screen or LED wall it shows the program unmapped and, back to projector, finds its mapping; a virtual output opens no window, is not in the hardware map, takes layers, Take and scenes, and feeds the pixel mapping of a real LED wall at its resolution.
- [ ] A project saved before the kinds opens with its mapped outputs as projectors and the others as screens, on the same screens as before.
- [ ] On a real projector: corners, added vertices, rounded corners and inner points line up with the real shapes; arrow keys move by one pixel; editing from a phone or tablet.
- [ ] Videos through a warped grid stay smooth at the output resolution on the project computer, also with transitions, timers and text gobos; dragging a point with a video playing follows without jerks.
- [ ] Video inputs (cameras) through a warped grid.
- [ ] A real curved or irregular surface (column, dome, shaped scenery): outline vertices and inner points are enough; strong rounding and concave outlines show no folds; touch on a tablet.
- [ ] A project saved with surfaces: the first surface becomes the grid in the same place; its mapping presets and mapping tracks are gone.
- [ ] Masks on a real projector: shapes follow the scenery, soft edges look right, dragging points and curve handles is precise with mouse and finger.
- [ ] Edge blending with two overlapping projectors: with the same width on the facing sides no brighter or darker band appears with the right gamma, and the black level compensation hides the doubled black.
- [ ] Mapping editor on a real touch screen: two fingers zoom and move the picture, dragging points with a finger snaps as expected and can be turned off.
- [ ] Pixel mapping on a real LED wall over Art-Net: colors, pixel order and smoothness, delay from the projected picture, with the output on and off; several matrices on the same output; a video input as source.
- [ ] 3D stage: LED walls show the broadcast style test pattern with number and size, circles round on every wall shape, setting up and live; projection screens stay white; video projectors are scenery.
- [ ] Rear projection with a real fabric: the mirrored output reads right from the audience.

## 20a. Detached sections

- [ ] Two or three sections in their windows on separate screens: everything stays in sync with the main window (faders, memories, timeline playhead, patch changes), no lag worth noticing.
- [ ] Dragging a tab out of the main window on Windows, macOS and Linux (X11 and Wayland): the window opens where the tab was released, or near the main window when the system does not tell the position.
- [ ] Fullscreen of each window on its own screen; detaching from a fullscreen main window; closing and opening the application again: the windows come back on their screens, also with a screen unplugged meanwhile.

## 21. Edit locks

- [ ] Edit locks with two operators on the same computer and remote clients (a phone and a tablet): opening the same scene, cue, fixture, mapping, universe or mixer, the second sees who is editing it and cannot change it; the same timeline shown on both, the grid in edit mode and the 3D stage in setup are held by the first, and the second can edit as soon as the first leaves; closing the window or locking the phone frees what it held within some seconds.

## 22. EFX (17.1, engine only)

- [ ] With moving heads patched, start an EFX through the engine API: pan and tilt follow the chosen shape around the centre, the size grows with the fade in and shrinks with the fade out, then the fixtures return to the values of the other sources (the editor and the keys come with 17.5 and 17.6)
- [ ] Shape of the user and preset (17.3, with the editor of 17.6): draw a shape, smooth it, use it in an EFX, save a preset and apply it to another EFX: the fixtures follow the drawn path and the preset keeps speed, size and fades but not the fixtures
- [ ] EFX on the console (17.5): a grid key (and a MIDI key) linked to an EFX turns it on and off, the monitor says On or Off; an EFX clip on a light track starts at the start of the clip and stops at its end; a scene with an EFX chosen in its dialog starts it when it goes on and stops it when it goes off; a Direction adds an EFX clip to the light track of a client (listed from its definitions) and the client's heads move at the right time; on a takeover the EFX keep moving
- [ ] EFX editor (17.6): Console section shows the EFX panel with 12 keys; Edit then a key (or an empty key) opens the dialog; the preview shows the path and the dots of the heads moving at the chosen speed, changing with every field; a preset saved and applied to another EFX; a shape drawn (points added, moved, removed with a long press, smooth on and off) and chosen in an EFX; with a moving head patched and the 3D stage open the head follows the EFX; a second operator opening the same EFX sees who is editing it
- [ ] EFX in the demos and in the import (17.7): a new show from the Demo has the three EFX in the Console section, scene S3 starts the wash circle, the timeline plays the beams eight between 8 and 24 seconds; importing the EFX of another project brings their heads and groups, an occupied slot offers add, replace or skip, and a drawn shape comes along

## 23. OSC control surfaces (16.3.1)

- [ ] With TouchOSC (or any OSC app) on a tablet: add a surface in the show settings (port it sends to here, and its address and port for the feedback), turn on MIDI learn, choose a scene key and press a push button on the tablet, then a master and move a fader: they are tied; the scene follows the button, the master follows the fader, the LED of the button and the fader follow the show when it changes elsewhere; the monitor shows the messages; two surfaces with the same port keep one; a port already used by another program shows the error

## 24. Stream Deck (16.3.2)

- [ ] With a real Stream Deck (MK.2, XL or Neo) and the Elgato application closed: the device is listed in the show settings; MIDI learn, a scene, a key of the device: the key shows the name of the scene and lights when it is on; pressing it turns the scene on and off; the images are the right way up (if they are upside down or mirrored, tell me the model: the rotation of the Neo is unverified); a master or a group (momentary) works while the key is held; unplugging and plugging the device brings the faces back; the Elgato application open at the same time leaves the device unusable

## 25. Responsive layout (10.3)

- [ ] Open the web interface from a phone (or narrow the window below 720 px): the top bar and the section tabs scroll sideways, the Console shows the presets scrolling sideways with the masters below, memories in rows of 4 keys, cues in a column with the playback keys below; on a tablet (up to 1024 px) the status bar shows only the section tabs and the memory keys come in rows of 6; in the New project dialog the list of templates scrolls without overlapping rows

## 26. Redundancy follow-ups (limits reviewed on 2026-12-09, two real computers)

- [ ] A client that closes its project or quits the application on purpose does not make its redundancy take over; a client whose computer is switched off or whose cable is pulled does, in about 5 seconds
- [ ] A sound playing on the client goes on from about the right place after the takeover, on the redundancy
- [ ] A Direction playing its timeline is taken over by its redundancy: the timeline goes on, the clients already running their clips go on, and the next clips start on time once the clients are linked again
- [ ] The project settings of a client or a Direction list its redundancies in the order of takeover, and the list changes when one links or goes
- [ ] A client that came back and became a redundancy by itself has a key "Become a client again" in the Redundancy section, which gives it its contexts back
- [ ] After a takeover, the project that was open on the redundancy before can be opened again from the recent projects, with its recovery copy offered if it had unsaved changes
