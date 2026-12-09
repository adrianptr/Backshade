# MEMORY.md - Choices and conventions

Log of Backshade's technical decisions and conventions. Each entry shows its status:

- **Confirmed**: decided by the human or derived directly from the specifications.
- **Proposed**: chosen by the agent, awaiting confirmation; may change.

## General

| Topic | Decision | Status |
| --- | --- | --- |
| Name | Backshade | Confirmed |
| License | GPL-3.0 (`LICENSE`) | Confirmed |
| Branch | `main` only | Confirmed |
| Platforms | Windows, Linux, macOS | Confirmed |
| Runtime | Electron | Confirmed |
| Interface | HTML, TypeScript, SCSS, internal TypeScript and SCSS frameworks | Confirmed (TypeScript and SCSS replace JavaScript, jQuery and Tailwind on 2026-11-23) |
| Versioning | SemVer; 1.0.0 is the first release, when all planned features are implemented and the application is ready for distribution and testing; no versions before it (`app/package.json` stays at `0.0.0`) | Confirmed (changed on 2026-11-23, it was the first runnable version) |
| Live tests | `TESTING.md`: checklist of the final tests to run live with real hardware; the agent adds the new features to it at the end of every phase or sub-phase | Confirmed (requested by the human on 2026-11-26) |
| README screenshots | Only 6 screenshots in `README.md`, showing the most interesting features; updated when better features arrive | Confirmed (requested by the human on 2026-11-26; 6 since 2026-11-28, with the 3D stage) |
| Demo show | The included "Demo show" template (`app/templates/demo.backshade`) is updated with every new feature and committed and pushed with it | Confirmed (requested by the human on 2026-11-26) |

## Language

| Context | Language | Status |
| --- | --- | --- |
| Conversations with humans and polls | Italian | Confirmed |
| `.md` files | English (changed from Italian on 2026-11-21) | Confirmed |
| Source code and naming | English | Confirmed |
| Code comments, log and error messages in the code | English (changed from Italian on 2026-11-23) | Confirmed |
| Commit messages | English | Confirmed |

### Allowed characters

- Code, `.md` files and interface: only letters, digits, standard ASCII punctuation and whitespace; accented letters allowed.
- No special characters, glyphs, symbols or emoji (long dashes, typographic quotes, arrows, degree sign, multiplication sign, bullets, check marks).
- ASCII replacements: `-` for dashes, `->` for arrows, `deg` for degrees, `x` for dimensions.

Status: Confirmed (2026-11-21).

## Architecture

See also Transport layer below.


- **Engine in the main process (Node.js):** show management, DMX/Art-Net output, timeline clock, web server. The engine is the single source of truth for state.
- **Interface as a web client:** the same interface runs in the Electron window and in the browser of a networked device. It talks to the engine through a single transport layer:
  - in Electron: IPC through `preload` with `contextIsolation` enabled;
  - remotely: WebSocket served by the built-in web server.
- **Video outputs:** dedicated fullscreen Electron windows on external displays.
- **Audio:** Web Audio API and `<audio>`/`<video>` elements with output device selection (`setSinkId`).
- **No core, no separate backend** (decided by the human on 2026-11-29): every client is an Electron instance and the engine stays in `src/core`, free of Electron, inside the application. See Project contexts and networked clients below. (Confirmed)

Status: Confirmed (2026-11-23).

### Transport layer

Built in Phase 1.7. One protocol for every transport (IPC now, WebSocket for remote clients in Phase 10):

- **Messages** (`src/shared/transport/protocol.ts`, `PROTOCOL_VERSION` 1): `request` (`id`, `method`, `params`), `response` (same `id`, `ok` with `result` or `error` with a stable `code`), `event` (`event`, `payload`). All messages are JSON objects.
- **Contract** (`src/shared/transport/engine-api.ts`): `EngineMethods` (parameters and result of each method) and `EngineEvents` (payload of each event), shared by main and interface. Methods are named `area.action` (for example `app.getInfo`, `window.openAbout`), events `area.pastTense` (for example `locales.changed`).
- **Main process:** `RequestRouter` dispatches requests to the registered handlers and always returns a response (errors included); `EventBus` sends events to every transport; `ipc-transport.ts` connects both to IPC and accepts only messages from pages served by `app://`. Handlers receive `params` as `unknown` and validate them, because requests will also come from remote clients; the `RequestContext` tells which transport a request comes from.
- **Services** (`src/core/services/`): each service registers its methods or events; `src/core/engine/engine.ts` is the only place that creates router and bus and registers the services of the show, and the place where the engine runs adds its own (`src/main/engine/engine-host.ts` for the Electron application, `src/core/main.ts` for the core alone).
- **Preload:** exposes only `window.backshadeHost` with `platform` and a generic `transport` (`request`, `onEvent`), never `ipcRenderer`. The sandboxed preload cannot import other files: it repeats the IPC channel names of `src/shared/transport/ipc-channels.ts` and imports only types.
- **Interface:** `engine()` (`src/renderer/transport/engine.ts`) returns the typed `EngineClient` (`request(method, params)`, `on(event, listener)`), built on a `TransportChannel`; the IPC channel is the only one for now.
- **Shared code** (`src/shared/`) is compiled by both TypeScript configurations, so it must not use DOM or Node APIs; relative imports inside it use the `.js` extension.

Status: Confirmed (2026-11-23).

### Windows and menu

- About window (Phase 1.8): `src/main/window/about-window.ts`, fixed size, child of the main window, single instance, no menu; page `renderer/about.html` built from components, data from `app.getInfo`. It is opened from Settings (`window.openAbout`, available only through IPC).
- Application menu (`src/main/menu/app-menu.ts`): on macOS the standard menu with system roles (texts translated by the system) and the native About panel; on Windows and Linux no menu in packaged builds, Electron default menu during development (reload, developer tools).
- The application name and version shown in the interface come from `app/package.json` (`productName`, `version`).

Status: Confirmed (2026-11-23).

### Screen and sleep

Requested by the human on 2026-11-26: with the application open the screen must not turn off and the system must not go to sleep.

- `src/main/system/keep-awake.ts` starts `powerSaveBlocker.start('prevent-display-sleep')` when the application is ready and stops it at quit: native Electron API, no dependency. It prevents both the screen sleep and the system sleep (on Linux it registers an idle inhibitor with the session, checked on GNOME). (Confirmed)
- Always on while the application is open, with no setting. (Proposed)

## Start page

Requested by the human on 2026-11-23, after the Studio One start page. Developed as the first block of Phase 2, together with the show format (2.1), new, open and save (2.2) and recent shows (2.5).

- Full page inside the main window, in place of the sections: shown at launch and when a show is closed; reopened with a "Start" key in the top bar.
- Contents: recent shows (name, last modified date, folder; one click opens the show; shows moved or deleted are marked), the actions new show (name and folder) and open show from a folder, and the choice of the template for a new show.
- Not included for now: thumbnails, favorites and demo show.

Status: Confirmed (2026-11-23).

## Shows: implementation

Built in the first block of Phase 2 (2026-11-23).

- **Engine** (`src/core/shows/`): `ShowSession` holds the open show and is the only source of truth; `show-files.ts` reads and validates `show.json` (a newer `formatVersion` is refused), writes it atomically, keeps the last 10 saved versions in `history/` and writes the recovery copy in `autosave/` every 2 minutes when there are unsaved changes (and at quit). A show with unsaved changes is never replaced or closed silently: the engine answers `unsaved-changes`.
- **Recent shows:** `recent-shows.json` in the user data folder, at most 20 entries, updated on create, open, save and save as; missing folders are reported, never removed automatically.
- **Global settings:** `settings.json` in the user data folder (`defaultShowsFolder` for now).
- **Errors:** methods throw `EngineError` with a stable code (for example `unsaved-changes`, `invalid-name`, `show-not-found`); the interface translates codes in `errors.*` texts (`src/renderer/dialogs/show-error.ts`).
- **Names:** names chosen by the user become folder names without the characters forbidden on Windows, macOS or Linux; an existing folder gets a number (`Name 2.backshade`).
- **Interface:** `show-store.ts` mirrors the open show from the `show.changed` event; `show-commands.ts` runs the user operations (new, open, open recent, save, save as, rename, save as template, close) and asks to save unsaved changes before replacing or closing the show, and offers recovery when opening.
- **Start page:** it is the `start` section (key with the `house` icon). Without an open show it is the only reachable page besides the settings and the main section keys are disabled; when a show opens the last main section is restored.
- **Shortcuts:** Ctrl or Cmd + S save, + Shift + S save as, + N new show, + O open show.
- **Window close:** with unsaved changes the main window does not close; the engine sends `app.closeRequested`, the interface asks the user and then calls `app.confirmClose`.
- **Framework additions:** `TextField`, `TextArea`, `NumberField` (accepts comma or point as decimal separator, clamps to its limits), `ChoiceKeys`, `Dialog` (modal, Esc to cancel, focus kept inside), `ListItem`, `onShortcut`, `Key.setDisabled`; the base styles make the `hidden` attribute always win over component `display` rules and set `color-scheme: dark` for native controls.
- **Framework additions of Phase 3:** `SelectField` (native select styled as the text fields, with groups), compact `TextField` without a label (`ariaLabel`) and its `onChange` on confirmation, `Dialog` size `large` for editors, `TabBar` (flat tabs, 48 px high), `ChoiceKeys` without a label and with a `value` getter, `ListItem` `classes`, labels keep line breaks, palette color `warning` for functional indicators.
- **Desktop-only methods:** `requireDesktop()` (`src/core/transport/require-desktop.ts`) is the single guard used by every service.
- **Scrollbars** (`shared/framework/scss/base/_scrollbar.scss`, requested by the human on 2026-11-23): themed like the console, 8 px (`space(8)`), transparent track, thumb in the key grey with the key border and a lighter tone on hover and drag, no arrow buttons; browsers without the webkit selectors get `scrollbar-color` with the same colors.
- **Value input controls** (requested by the human on 2026-11-23), to be used everywhere:
  - **durations:** always a `TimeField`, a key showing the time ("2.5 s", "1:15.0") that opens the time picker: large readout, `JogWheel` turned by dragging around its center (one turn is 10 s, 1 s in fine mode), mouse wheel and arrow keys, step keys (-1, -0.1, +0.1, +1 s), zero key and direct entry of the seconds;
  - **RGB colors:** always a `ColorWheel`: hue around the wheel (red at the top, clockwise), saturation from the center, brightness on a `LinearSlider`, plus R, G, B (0 to 255) and hex fields;
  - **fader and knob values:** every fader and every knob (trimmer), small or large, has a `RangeInput` under it, so the value can always be typed on the keyboard (displayed range configurable, for example 0 to 100 % or 0 to 255); control and field stay in sync also when the engine changes the value (`RangeControl.onRender`). Exception (decided by the human on 2026-11-24): the faders of the preset surface of the simple console show their value only in the display above them, without a field under them, to avoid repeating it.
- **Display of fader and knob values** (requested by the human on 2026-11-23): percentage (default) or 0 to 255, chosen in the Application settings separately for faders and for knobs (called "trimmer" in the Italian interface, at the human's request), saved per device (`localStorage`, keys `backshade.faderValues` and `backshade.knobValues`) and applied immediately, also to the other open windows. Every fader and knob of the interface is bound with `bindControlValue` (`src/renderer/preferences/control-values.ts`), which updates the typed field range, the value text of assistive technologies and the related displays.
- **No system file dialogs** (decided by the human on 2026-11-28): every choice of files and folders uses the internal file manager (see Internal file manager); the previous system dialogs (`main/window/file-dialogs.ts`) were removed, with `show.chooseAndOpen`, `dialog.chooseFolder` and `media.reveal`.

Status: Confirmed (2026-11-23).

## Show media

Built in Phase 2.4 (2026-11-23).

- The `media/` folder of the show is the only source of truth for media files: the list is read from the folder, so it can never disagree with the files on disk. Cues and tracks of later phases will reference media by their path relative to `media/`, always with `/` as separator.
- Accepted types by extension (`src/shared/show/media-kinds.ts`): audio (wav, mp3, aif, aiff, flac, ogg, m4a), video (mp4, mov, m4v, webm, mkv), image (png, jpg, jpeg, webp, gif, svg). Other files are skipped.
- Import copies the files (asynchronously, so large videos do not block the engine); a name already in use gets a number (`Name 2.wav`). Import and delete act on disk immediately and are not part of the unsaved changes of `show.json`.
- Every path coming from the interface is resolved inside `media/`; paths that leave it are refused (`invalid-media-path`).

Status: Confirmed (2026-11-23).

## Show settings

Built in Phase 2.7 (2026-11-23), stored in `show.json` under `settings` (`src/shared/show/show-settings.ts`):

- `description` and `notes`: free text;
- `timecodeRate`: `24`, `25` (default), `29.97df` (drop frame) or `30`;
- `fadeInSeconds` and `fadeOutSeconds`: default fades of scenes and cues, 0 to 600 seconds, default 0.
- Missing or invalid values in a file are completed with the defaults when the show is read; invalid values sent by the interface are refused (`invalid-params`).
- The settings section has two tabs: Application (saved on the workstation) and Show (saved with the show, available only with an open show). Show settings changes are unsaved changes of the show.

Status: Confirmed (2026-11-23).

## Archives

Built in Phases 2.6 and 2.9.4 (2026-11-23).

- Extensions: `.bshow` for shows, `.btemplate` for templates (confirmed by the human on 2026-11-23). Both are standard ZIP files, readable by any ZIP tool.
- Content: `archive.json` (`kind` show or template, `formatVersion` 1, `name`, `createdWith`) and `content/` with the files of the show or template folder, without `autosave/` and `history/`.
- ZIP implementation (`src/core/archive/`): text files (JSON, SVG, text) are compressed with deflate, media are stored without recompression and streamed; Zip64 is used for entries, offsets or archives over 4 GB. The reader supports store and deflate, checks CRC and size of every file and refuses paths outside the destination. Verified with `unzip` and `7z`.
- Export requires a saved show (the interface saves it first). Import extracts into a temporary folder, validates it and only then moves it to its final place; an invalid archive leaves nothing on disk (`invalid-archive`), an archive of the wrong kind is refused (`wrong-archive-kind`).
- Imported shows go to the default shows folder and keep their identifier (the same show moved to another workstation); imported templates go to the user templates folder.

Status: Confirmed (2026-11-23).

## Remote control

Defined with the human on 2026-11-28 (Phase 10). It replaces the first idea of one operator per remote connection.

- **An extension of the instance:** a remote client controls one running instance as if it were that computer: full control, including shows and files. (Confirmed)
- **Same operator:** the remote client has no operator of its own: it acts as the operator entered on the controlled instance. To enter it types the PIN of that operator; with no operator entered it is refused; when the operator changes on the instance, the new PIN is asked again. Exception (decided by the human on 2026-11-28): a client that opens, creates, imports or closes a show itself can enter that show from remote with the PIN of one of its operators, who becomes the operator of the instance. (Confirmed)
- **Always on:** the web server and its WebSocket run while the application is open, and the instance can be found on the network; there is no setting to turn them off. (Confirmed)
- **HTTP on a trusted network:** no HTTPS (it would need a certificate and a warning on every device); the show network must be private; no webcam preview on remote devices (browsers refuse it without HTTPS). (Confirmed)
- **No dependencies:** WebSocket (RFC 6455) and QR code are written in the project. (Confirmed)
- **Instance name:** one per computer, the same for every show, set from the start page. (Confirmed)
- **Remote control from the application:** "Remote control" on the start page lists the instances found on the network (name and IP address) and opens the chosen one inside the application; it is also reachable from a browser by IP address. (Confirmed)
- **Internal file manager:** it replaces the system file dialogs, locally and from remote: browse home and external drives, tell file and media types apart, new folder, copy, move, rename, move to trash, delete. Remote clients also send media from their own device. (Confirmed)

## Internal file manager

Built on 2026-11-28 (10.6).

- **Where:** it replaces the system dialogs for opening a show, importing and exporting shows and templates, importing and exporting fixtures, importing media and choosing folders; "show in folder" of the media opens it too. (Confirmed)
- **Places:** the home folder, external drives (Linux `/media/<user>`, `/run/media/<user>`, `/media`, `/mnt`; macOS `/Volumes` without the system volume; Windows drive letters other than the system one), leaving out empty or unreadable mount points, and the folder of the open show when it is elsewhere. Every path from the interface is checked against them following symbolic links (`file-roots.ts`); hidden files are not listed. (Confirmed places: home and external drives; Proposed details)
- **Actions:** new folder, rename, copy, cut and paste (a name already used gets a number; across drives a move copies and then removes), move to the trash (`shell.trashItem`), delete for good after a confirmation. File types are shown with their icon and name. (Confirmed)
- **Protections:** the places themselves, the application data folder, the open show (except inside its `media/`) and the folders containing it cannot be renamed, moved or deleted; nothing is written into the open show outside `media/` or into the application data. Changes in the media of the open show send `media.changed`. (Proposed)
- **Permissions:** browsing and new folders are free; rename, copy, move, trash and delete need an administrator when a show is open (the interface hides them otherwise). (Proposed)
- **Code:** engine `src/core/files/` and `file-service.ts` (`fs.*` methods), interface `src/renderer/files/` (`FileBrowser`, `file-dialogs.ts`: folder, show, files, save with overwrite confirmation, browse).
- **Phone width:** places and toolbar become rows that scroll sideways. (Proposed)

### Web server and WebSocket (10.1, 10.2, 10.4)

Built on 2026-11-28.

- **Server** (`src/core/remote/web-server.ts`, `remote-service.ts`): native `http`, on every network interface, port 4747 or the next free one (up to 4756); stopped at quit. It serves the same interface files, the language packs and, with a session, the media of the open show (the routes of the app protocol, byte ranges included). The addresses are listed in the Application settings (`remote.getInfo`). (Proposed port)
- **WebSocket** (`websocket.ts`, `websocket-frames.ts`): internal, text only, messages up to 8 MB, ping every 4 s and a client silent for 10 s dropped, a client that reads too slowly dropped. (Proposed times and limits)
- **Entering** (`remote-auth.ts`): `POST /api/login` with the PIN of the operator entered; the session is an HttpOnly, SameSite=Strict cookie (named by port) valid only while that operator with that PIN stays entered; otherwise the socket closes with code 4001 and the browser shows the login again (or that nobody is entered). 5 wrong PINs lock the address for 5 minutes, 30 wrong PINs lock every address for 5 minutes, each wrong PIN waits 600 ms. (Proposed limits)
- **Protection:** `Host` must be an IP address, `localhost` or the computer name (against DNS rebinding); login and socket require the `Origin` of the server; security headers on every answer. (Proposed)
- **Methods:** a remote request runs like one of the interface, with the permissions of the operator; only the window of the computer and changing the operator are refused (`remote-methods.ts`: `app.confirmClose`, `window.*`, `operators.login`, `operators.logout`, `desktop-only`); `app.closeRequested` and `window.fullScreenChanged` are not sent. Folders named by remote requests (open, create, save as, import source, default folder) must be inside the places of the file manager (`requestedFolder`). (Confirmed full control; Proposed the list)
- **Entering from remote after a show change** (`remote-entry.ts`): the client that changed the show stays connected and waiting for 5 minutes, only with the requests of the start page, the file listing, the recovery and the PIN keypad (the engine still checks every permission); 5 wrong PINs, the wait ending or another operator entering on the computer disconnect it. Creating a show from remote enters at once with the PIN typed. (Proposed limits)
- **Revocation:** when an operator leaves, the sessions of every device not waiting are forgotten, so coming back always asks the PIN again. (Proposed)
- **Held controls** (`held-controls.ts`): flash keys of channels and groups, MIDI learn and MIDI monitor held by a client are released by the engine (request context `internal`, without permission checks) when it disconnects. The group flash became an engine method, `console.flashGroup`, used by the grid and MIDI too, so the level before is kept by the engine. (Proposed)
- **Browser** (`src/renderer/remote/`): without the IPC bridge the interface first shows the login, then talks through `createWebSocketChannel`; when the connection ends it says so and reloads as soon as the computer answers. `crypto.randomUUID` is provided over plain HTTP. In the browser the operator key only shows the operator, the About key and the full screen key are hidden, the PIN dialogs are not used; webcam previews show the placeholder. (Proposed)
- **Fixed on the way:** a flash on a universe the desk had never touched did nothing (grid and MIDI on a freshly opened show).

### Instance name, discovery and remote control in the application (10.7)

Built on 2026-11-28.

- **Instance name:** `instanceName` in the global settings (default the computer name, at most 40 characters), shown and renamed in a "This computer" panel of the start page, with or without a show. (Confirmed per computer; Proposed default and panel)
- **Discovery** (`src/core/network/discovery.ts`): UDP port 4746 (native `dgram`); a search sends `BACKSHADE-DISCOVER 1` to the broadcast addresses and collects for 1.5 s the answers (name and web port) of the other instances; nothing else is told. (Proposed port and protocol)
- **Remote control** on the start page (not inside a remote client): a dialog lists the instances found, searches again, or takes an IP address typed by hand (port 4747 by default) when broadcast is blocked. (Confirmed list; Proposed manual address)
- **View** (`src/main/window/remote-view.ts`): the interface of the other instance in a `WebContentsView` of the main window below a 48 px bar with name, address and Close; sandboxed, no preload (no access to this computer), all permissions refused, its own partition, it can only navigate within that instance and opens nothing; leaving forgets its session cookie, so the PIN is asked again. Closing the application closes it first. (Proposed)

### Files sent from remote devices (10.8)

Built on 2026-11-28.

- **System file window, as an exception** (decided by the human on 2026-11-28): choosing files on the device of a remote client uses the system file window, in browsers and in the remote control inside the application; every other choice of files stays in the internal file manager. (Confirmed)
- **Keys** (only in a remote client): "Send from this device" in the Media section (into the media of the open show, with the media editable) and in the toolbar of the file manager (into the folder shown, administrators). (Proposed places and permissions)
- **Transfer:** `upload.media` or `upload.file` checks the permission and gives a one-use ticket (60 s); the file goes as the body of `POST /api/upload/<ticket>` (session cookie, origin, `application/octet-stream`, exact length), streamed to a hidden `.part` file which takes its name (with a number when used) only when complete and when the session is still valid (`src/core/remote/uploads.ts`). Accepted: media, `.bshow`, `.btemplate`, `.json`; up to 16 GB, with the free space checked, 4 at a time; 60 s of silence stop it. The web server has no total request time limit; the login body has its own. (Proposed limits)
- **Window:** progress of each file, cancel, and the list of the files that did not arrive.

### Address and QR code (10.5)

Built on 2026-11-28.

- **Where:** the Application settings (Remote control panel) and an "Address and QR code" key of the "This computer" panel of the start page (`ConnectionInfo`). With several networks the address is chosen, 192.168 and 10 first. The code holds only `http://address:port`, never the PIN. (Proposed places)
- **Generator:** internal, in the framework (`shared/framework/ts/qr/`: Reed-Solomon, codewords, matrix, `QrView` as SVG): byte mode, error correction M, versions 1 to 6 (up to 106 bytes). (Confirmed internal; Proposed limits)
- **Checks:** known answers of the standard (Reed-Solomon, format strings), zero syndromes of every block and reading the symbol back for lengths up to 106 bytes. No independent decoder was available on the development machine: the human read the code with a phone on 2026-11-28, which gave the address. (Confirmed)

## Show operators

Changed on 2026-11-29 (Phase 20, decided by the human): administrators and access per section go away, all the operators of a project have the same permissions; see "Project contexts and networked clients".

Requested by the human on 2026-11-26, in view of the multi-device work: every show can have its operators with a 4 digit PIN, each one with the working sections enabled or not. It replaces a first per-workstation setting of hidden sections, removed on the human's request: everything goes through the operators.

- **Saved in the show** (`operators` in `show.json`: `id`, `name`, `admin`, `access`, `pinSalt`, `pinHash`). The PIN is never saved in clear: scrypt with a random salt (Node.js `crypto`). A new show and a saved template never carry operators. (Confirmed)
- **Access per working section:** `hidden`, `view` (read only: the section is seen and played, not changed) or `edit`. (Confirmed)
- **Administrators** edit every section and manage the operators. Who creates the first profile of a show (the creator of the protection) is an administrator; more administrators are allowed; the last administrator cannot lose the role. (Confirmed)
- **Mandatory** (decided by the human on 2026-11-28, replacing shows without operators): every show has operators. Creating a show always asks for the administrator and their PIN; a show without operators (older shows, imported archives) asks to create the administrator before anything else can be done. The last operator cannot be deleted. (Confirmed)
- **Entering:** the show asks for the PIN when it opens, on every workstation, the main one included; the operator key in the top bar leaves, so another operator can enter. (Confirmed)
- **PIN rules:** login by PIN only, so PINs are unique in the show; 400 ms wait after a wrong PIN and 30 s lock after 5 wrong PINs in a row. (Proposed)
- **Engine check:** `RequestRouter.addGuard` (was `setGuard`) runs before every method; `src/core/operators/method-rules.ts` gives every method a rule: `free` (application, windows, opening, saving and closing shows, PIN), `play` (allowed when one of its sections is shown, for example the grid keys play scenes and cues), `edit` (needs the section editable), `admin` (show settings, rename, save as template); unlisted methods only read and need an operator who entered. Errors: `operator-required`, `operator-not-allowed`. (Proposed)
- **Mandatory operators, implementation** (10.0, 2026-11-28): `show.create` needs the administrator (name and PIN, checked before the folder is made), the only operator of the new show, who is already entered; operators of a template never pass to a new show. The new show dialog asks name, PIN and PIN again (`AdminFields`). A show without operators opens locked with the same fields (`AdminDialog`, only way out "Close show"); the engine refuses every method that is not `free` until an operator entered, also while the administrator is missing; without a show the guard does nothing. The operator who entered cannot be deleted, so a show always keeps its operators. (Confirmed behavior; Proposed default name "Administrator" and the fields)
- **Interface:** hidden sections lose their tab and are never opened (the requested section opens as soon as it becomes visible, for example after the PIN); a read-only section carries a notice above it; the show settings tab, with the Operators panel, is available only to administrators. (Proposed)
- **Editing controls of read-only sections** (2.10.4, 2026-11-27): every control that changes the show is marked with `markEdit` (`src/renderer/show/edit-access.ts`, attribute `data-edit`); in a read-only section the section host makes the marked controls `inert` and dimmed (40 % opacity), also when the section builds them again (a `MutationObserver`). Controls that play stay usable (faders, memory keys, Go, transport, Take, layers). Drags that change the show (`makeSortable` with `enabled`, the timeline editor and ruler), keyboard shortcuts that change the timeline and the rows that open an editing dialog (patch, universes, USB devices) ask `canEdit`; the grid leaves its edit mode when the operator loses the editing. Proposed: what counts as editing (the fixture library and the group list are editing controls too).
- **Same PIN for several operators:** possible after an import (PIN hashes cannot be compared); the login then offers the names of the operators with that PIN. (Proposed)
- **Scope:** the operator who entered belongs to the instance and is forgotten when a show opens or closes; the remote interface (Phase 10) and the nodes (Phase 15) will have one operator per connection. The one operator per connection of the remote interface was replaced on 2026-11-28 (see Remote control). (Proposed)

Status: Confirmed (request and polls of the human, 2026-11-26), Proposed (marked points).

## Import from another show

Requested by the human on 2026-11-26, with polls on the same day.

- **Where:** Settings > Show > "Import from another show", administrators only (method rule `admin`). The source is chosen among the recent shows or as a show folder. (Confirmed)
- **What:** categories and single items, each with a toggle (confirmed): scenes, chasers, fixtures (with LED matrices and groups), audio (playlist items and audio files), video (outputs, text gobos, timers and video files), images, operators. Audio, video and images mean the files and their configuration. (Confirmed)
- **Dependencies:** every item lists the items it needs, imported with it and marked "needed" in the dialog: chaser -> scenes; scene -> fixtures and matrices of its channels and effects, playlist item, video outputs, gobos, timers and media of its program; playlist item -> audio file; gobo -> mask image; group -> fixtures. Grid pages, cues and timelines are not imported. (Proposed)
- **Conflicts, chosen in the dialog** (confirmed): an occupied scene or chaser slot, overlapping DMX addresses, a media file with the same path and another content, an operator name already used. Add puts the item elsewhere: first free slot, first free address (same universe, then the next ones; a matrix goes to the first universe after the used ones), "name 2.ext", "Name 2". Replace takes the place, keeping the identifier of the replaced scene or chaser so references keep working; the operator who entered cannot be replaced. Skip leaves the item out; a skipped file uses the file of the open show. Fixture and group numbers in use are renumbered without asking; identical files are not copied again. (Proposed)
- **Rewriting:** imported items get new identifiers; references, media paths and the DMX channels of scenes follow moved fixtures and matrices. (Proposed)
- **PIN of the source** (confirmed): a source with operators asks for the PIN of one of its administrators, unless the administrator who entered the open show is one of them, with the same name and the same PIN (the PIN typed to enter is kept only in memory). A source without operators (an older show) needs no PIN. The open show always has operators (2026-11-28).
- Code: `src/shared/show/show-import.ts` (model), `src/core/show-import/` (catalog and plan), `src/core/services/show-import-service.ts`, `src/renderer/sections/settings/show-import-dialog.ts`.

Status: Confirmed (request and polls of the human), Proposed (marked points).

## Show templates

Requested by the human on 2026-11-23 (Phase 2.9).

- A template is a **complete show folder**, with the same format as a show (`show.json`, `media/`): creating a show from a template copies the folder and assigns a new name and identifier. There is no second format.
- Included templates live in the application (`app/templates`): "Empty show" and "Demo show". The demo (requested by the human on 2026-11-26, so that anyone can try the application) is a complete show: 20 fixtures of the included library in 3 groups, a 32 x 16 LED wall, 8 scenes (one with an LED effect, one with a video program), 3 chasers, 5 cues, a grid page for the show and one for media, an audio playlist, a video output (off by default, so no window opens by surprise), a text gobo, two timers and a timeline with light, automation, audio and video tracks. Its media files are generated for the project (synthesized audio, drawn images, a canvas video) and the Backshade logo. The demo is updated when new features deserve to be shown. (Proposed)
- User templates live in `templates/` in the user data folder (`app.getPath('userData')`), like the language packs: no administrator rights, they survive updates.
- The user creates a template with "Save as template" from the open show (name and description), and can export and import a template as a single archive, with the same format as the show export (2.6).
- Files: a template folder is `<name>.backshade/` with `show.json` and `template.json` (`name` and `description`, either a text or an object with one text per language code, used by the included templates). Template identifiers are `bundled:<folder name>` and `user:<folder name>`. Included templates live in `app/templates/`.
- Template management screen (requested by the human on 2026-11-23), opened from the start page: it lists included and user templates; user templates can be renamed, have their description edited and be deleted (with confirmation); included templates are read-only.

Status: Confirmed (2026-11-23).

## Fixtures and patch

Built in the first block of Phase 3 (3.1, 3.2, 3.3) on 2026-11-24.

- **Definition format** (confirmed by the human on 2026-11-24): Backshade's own JSON (`src/shared/fixtures/fixture-definition.ts`), with `formatVersion` 1, `manufacturer`, `model`, `category`, optional `physical`, `channels` and `modes`.
  - Channels have a `key` (letters and digits), a `name`, an `attribute` from a fixed list grouped as the console shows them (intensity, color, position, beam, effects, control), an optional `fineOf` (16-bit low byte of another channel), an optional `defaultValue` and optional `capabilities` (DMX ranges with a description, a known `kind` such as open, strobe, color, gobo, and a wheel `color`).
  - Modes list the channel keys in DMX order; optional `heads` list the channel keys of each cell of bars and matrices (for Phase 5).
  - Physical data (confirmed by the human on 2026-11-24, optional from the start so no migration is needed for the 3D stage): width, height, depth (mm), weight (kg), power (W), light source, lumens, color temperature (K), beam angle or zoom range, pan and tilt range (deg).
  - Fixture data texts (channel names, mode names, range descriptions) are in English, as in the manufacturer manuals, and are not translated.
- **Identifier:** `<manufacturer>/<model>` in slug form (`src/shared/fixtures/fixture-id.ts`), for example `clay-paky/sharpy`; it is also the file path in a library (`clay-paky/sharpy.json`).
- **Validation:** `validateFixture()` (`src/shared/fixtures/validate-fixture.ts`) is shared by engine and editor; it returns a clean copy or a list of problems with stable codes, translated in `fixtureIssues.*`.
- **Libraries** (`src/core/fixtures/fixture-library.ts`, changed by the human on 2026-11-28): included definitions in `app/assets/fixtures/` (read-only), the personal library in `fixtures/` of the user data folder and the definitions of the open show in its `fixtures/` folder. With the same identifier the show comes first, then the personal library, then the included ones. Importing a file or saving in the fixture editor puts the definition into the show, and into the personal library only when the box "Also add to the library for all the projects" is checked (unchecked at start); without a show it goes to the personal library. Definitions of the personal library used by the patch are copied into the show, which so carries them to other computers; the import from another show brings the ones that show carries. Editing an included definition saves a copy; deleting removes it where it is used from. Invalid files are ignored with a console warning. (Confirmed box, editor and copy into the show; Proposed rest)
- **Included library:** generic fixtures written for Backshade and a curated selection of common models, written in Backshade's format from the public technical data of the manufacturers (channel layout, DMX ranges, physical data). Reference lists of other projects may be used only to choose models and find their data, never copied as they are (decided by the human on 2026-11-24).
- **Shows reference definitions by identifier only** (confirmed by the human on 2026-11-24). A patched fixture also keeps the channel count of its mode, so its addresses stay reserved when the definition is missing. When a show is opened, the missing definitions are listed in a dialog, as the missing resources of Studio One, with import of definition files from the same dialog; the fixtures stay in the patch, marked as missing.
- **Patch** (`src/shared/patch/patch.ts`): `show.json` has `patch.fixtures`, each with `id`, `number` (fixture number for selection, unique), `name`, `definition`, `mode`, `channelCount`, `universe` (1 to 32768) and `address` (1 to 512). Missing or invalid entries are dropped when reading, so a damaged entry never blocks a show.
- **Address checks** (`src/shared/patch/address-map.ts`, shared): the engine refuses overlapping addresses, fixtures beyond channel 512 and duplicate fixture numbers; the interface suggests the first free address and number. Conflicts that can still appear (a definition edited to a longer mode, a file edited by hand) are shown in the patch.
- **Editing a definition used by the open show:** the patch follows it (new identifier after a rename, new channel count); addresses are never moved automatically.
- **Engine methods:** `fixtures.*` (list, get, validate, save, delete, import, export) and `patch.*` (get, missingFixtures, add, update, remove), events `fixtures.changed` and `patch.changed`. Show open results carry `missingFixtures`.
- **Interface:** Patch section with one table per universe (`src/renderer/sections/patch/`), add fixtures dialog (library list with search and category filter, mode, quantity, universe, start address, first number, name), fixture dialog (name, number, universe, address, mode, remove); fixture library and editor in `src/renderer/fixtures/`; missing definitions dialog in `src/renderer/show/dialogs/`.
- **Files:** definition files use the `.json` extension also for import and export.
- **Patch views** (requested by the human on 2026-11-24, chosen with keys in the section bar, remembered per device with `localStorage` key `backshade.patchView`):
  - **List:** one table per universe, as built first;
  - **DMX map:** the grid of the 512 channels of a universe, as in many light controllers. Used cells take a color of the fixture (channel colors, by fixture number) with a bar and the fixture number on the first address; addresses used by more than one fixture are outlined in the warning color. A used cell opens its fixture, a free cell opens "Add fixtures" from that address. Cells are at least 48 px for touch. The view is called "DMX map" ("Mappa DMX") so it is not confused with the Grid section (virtual console).
- **Fixture type icons** (requested by the human on 2026-11-24): every category has a Lucide icon (`src/renderer/fixtures/fixture-icons.ts`), shown in the patch list and in the library lists: dimmer `lightbulb`, PAR `cone`, LED bar `columns-4`, pixel bar `grid-3x2`, moving head `spotlight`, scanner `scan-line`, strobe `zap`, blinder `sun`, effect `sparkles`, laser `radar`, fog machine `cloud-fog`, hazer `haze`, other `circle-dot`; a missing definition shows `circle-help`.

Status: Confirmed (format, physical data, references by identifier with missing resources dialog, library source), Proposed (attribute and category lists, file extension, user definitions replacing included ones).

## DMX output and Art-Net

Built in the second block of Phase 3 (3.4, 3.5, 3.6) on 2026-11-24.

- **Configuration in the show** (confirmed by the human on 2026-11-24): `show.json` has `output` with `frameRate` (1 to 44 fps, default 40) and `universes`, the Art-Net destinations of the universes that differ from the default (`src/shared/output/output-config.ts`). Each destination has `enabled`, `portAddress` (0 to 32767: Net, Sub-Net, Universe), `transport` (`broadcast` or `unicast`) and `targets` (IPv4 addresses, at most 16).
- **Default destination** (confirmed by the human on 2026-11-24): Backshade universe 1 is Art-Net Port-Address 0 (universe N -> N - 1), broadcast; it can be changed per universe.
- **Broadcast or unicast per universe** (confirmed by the human on 2026-11-24), with the search of the nodes through ArtPoll (2.5 s) to choose unicast addresses.
- **Workstation settings** in `settings.json`: `outputEnabled` (default true) and `artNetInterface` (IPv4 address of the interface, empty for all the external interfaces). Broadcast goes to the directed broadcast address of the chosen interface, or of every external interface; the loopback interface sends to 127.0.0.1, for visualizers on the same computer. A chosen interface that is not available sends nothing rather than on a wrong network.
- **Art-Net** (`src/core/artnet/`): ArtDmx, ArtPoll and ArtPollReply built and read with Node.js `dgram`, no dependencies. The socket listens on port 6454 when it is free; when another program uses it, output still works from another port but the search of the nodes is not available (shown to the user).
- **Output engine** (`src/core/output/`): at the frame rate of the show every universe is composed and sent. Universes sent: those used by the patch and those configured, unless disabled. Sending is continuous (no change detection), which keeps nodes and their timeouts simple.
- **Merge** (`dmx-mixer.ts`): sources (programmer, playbacks and cues of the next phases) write channel levels. Intensity channels are merged HTP, all the others LTP (the last written wins); channels without sources take the default value of the definition. Intensity channels are the dimmer channels of a fixture, or its additive color channels (red, green, blue, white, warm and cold white, amber, UV, lime) when it has no dimmer. The grand master and the blackout scale only the intensity channels, 16-bit pairs as one value. Channels without a fixture count as intensity channels (changed on 2026-11-26, see Simple console). Grand master and blackout are not saved: every session starts at full and without blackout.
- **Interface:** new main section Output (`src/renderer/sections/output/`) with the grand master fader and blackout key, the Art-Net settings with the output status, the universes table with the destination dialog, and the DMX monitor. The blackout key is also in the top bar; when on it is active with the red bar of the armed state, in every window (`src/renderer/output/output-store.ts` follows `output.stateChanged`).
- **DMX monitor:** grid of the 512 channels of a universe like the DMX map of the patch, with value and level bar, in DMX values or percent (remembered per device, `backshade.monitorUnit`); values are read about 15 times per second while the section is open (`output.getFrame`).

Status: Confirmed (configuration in the show, numbering, broadcast or unicast with ArtPoll), Proposed (Output section and its layout, intensity rules of the merge, frame rate limits, continuous sending).

## USB DMX interfaces

Built in Phase 3.7 on 2026-11-24, with the native dependency chosen by the human (serialport).

- **Dependency:** only `@serialport/bindings-cpp` (the native part of serialport, without its streams and parsers), runtime dependency pinned to 13.0.1. It ships prebuilt N-API binaries for Windows, macOS and Linux (x64 and arm64), which load in Electron without a rebuild. It is loaded lazily (`src/main/usbdmx/serial-binding.ts`): if it cannot be loaded, USB DMX is shown as unavailable and the rest of the engine works. Packaging (Phase 11) must keep the native module outside the asar archive (`asarUnpack`).
- **Supported interfaces:** Enttec DMX USB Pro and compatible (message with label 6 "Output Only Send DMX Packet", the interface makes the DMX timing) and Open DMX USB with an FTDI chip only (250000 baud, 8N2, break of at least 1 ms before every frame, RTS low). The user chooses the type, because both use the same FTDI identifiers.
- **Workstation settings:** the interfaces are hardware of the computer, so they are saved in `settings.json` (`usbDmxDevices`: `id`, `path`, `type`, `universe`, `enabled`), not in the show; Phase 15 (hardware map) may move them into the show. A device is found again by its serial number, then by its path; ports not listed by the system are opened by path on macOS and Linux.
- **Engine:** every interface receives the frame of its universe at the frame rate of the show, from the same merge as Art-Net; a frame is skipped while the previous one is still being written. Interfaces not connected are searched again every 3 seconds; a write error closes the device and it is opened again when it comes back. The connection (connected, not connected, error, not sent) is part of the output state.
- **Interface:** panel "USB DMX interfaces" in the Output section, with a dialog to choose the serial port (FTDI ports first), the type, the universe and sending. Adding and removing interfaces is available only in the desktop application.
- Verified: the Enttec message byte by byte on a virtual serial port; Open DMX needs real hardware to be verified (break and 250000 baud).

Status: Confirmed (dependency), Proposed (settings on the workstation, supported types, reconnection).

## Simple console

Defined with the human on 2026-11-24 from the rendering `Backshade - console semplice` (artboard "Console a due preset A/B"), after the two-preset hardware desks. The grid console with free widgets is the virtual console of Phase 6. Reference products are not named in the project.

- **Preset surface:** two rows of 12 faders, Preset A and Preset B, each with a LED (on above 0), its value and a flash key; a row of displays between them shows what each fader controls.
- **Faders on raw DMX channels** (decided by the human): a fader controls one DMX channel of a universe; banks of 12 (or 24) channels move along the universe.
- **Modes:** A/B 2 x 12 (two prepared scenes with crossfade between Master A and Master B, B reversed as on the hardware desks) and single 24 channels (the two rows are 24 consecutive channels).
- **Masters and keys:** Master A, Master B, scene master (scenes and chasers recalled), grand master; fade time with the time field, chaser speed in bpm with tap; full on, blind (prepare without output), home (back to zero), record; blackout in the top bar.
- **Attributes panel** (decided by the human): selecting a fixture puts its channels on the faders, named after the definition; pan and tilt move with two jog wheels X and Y (16 bit), RGB with the color wheel.
- **Scenes and chasers:** two banks of 12 scenes (S) and one bank of 12 chasers (C) (changed by the human on 2026-11-26, replacing three banks of 12 mixed memories); a scene records the output of the preset and attributes; recall with fade.
- **Live cues** (confirmed by the human): a list of the recorded scenes in order, with Go, Back and Pause, current and next cue and the fade progress.

Implementation of 4.1 (2026-11-24):

- **Engine** (`src/core/console/preset-desk.ts`): the desk is the source `preset` of the mixer. It keeps the fader levels of every universe (rows A and B), so moving to another bank or universe never loses them. Output per channel: A/B mode the highest of A x Master A and B x (1 - Master B position); single mode the levels of row A x Master A (row B of the surface shows channels 13 to 24 of the bank, stored in row A); a held flash key gives 255 ignoring the masters. Only channels above 0 are written, so a fader at 0 never takes a channel from another source (scenes). Changed in 4.2: the masters scale only the intensity channels (see below).
- **Blind:** the faders change but the output keeps the last result; turning blind off applies the faders at once.
- **Full on:** applied by the output engine on every universe: intensity channels of the patched fixtures and every channel without a fixture at full; colors and movements of fixtures with a dimmer stay as they are; blackout still wins.
- **Home:** every fader of every universe back to 0.
- The state of the desk lives in the engine for the running session (like the physical faders of a desk) and is not saved in the show; every window follows `console.stateChanged`, `console.faderChanged` and `console.levelsChanged`. Universes controlled by a source are sent with Art-Net even when nothing is patched on them.
- **Interface** (`src/renderer/sections/console/`): Console section with the preset surface (bank keys, universe, mode, two rows of strips with channel number, fixture and channel name from the patch, display with the value, compact fader, flash; no typed field under these faders) and the masters panel (A, B with reversed scale, scenes, grand master, full on, blind, home). Framework additions: `Fader` size `compact` (128 px, 144 px until 2026-11-28), `SquareKey.onHold` for momentary keys.

Status: Confirmed (2026-11-24).

Implementation of 4.2 (2026-11-25), choices confirmed by the human on 2026-11-25:

- **Layout:** the attributes panel is a separate panel below the preset surface and the masters, which stay on the raw DMX channels.
- **Selection:** several fixtures can be selected, one key per patched fixture in fixture number order (`fixture-selector.ts`). The order of selection is kept: the first fixture is the reference, and the panel shows its channels and values. The selection belongs to the window. Moves are applied by the engine to every selected fixture: the same channel key for the same model, otherwise the first channel with the same attribute (`generic`, `control` and `none` channels are not matched between models).
- **Same levels as the preset** (decided by the human): values are written into the levels of Preset A (`console.setAttributes`), so a channel of the panel and the raw fader of the same DMX channel are the same fader. Blind and home apply to the panel too. Several channels moved at once are announced with `console.fadersChanged` (one event per universe).
- **Masters only on intensity** (decided by the human, changes 4.1): Masters A and B and the crossfade scale only the intensity channels (as defined by the merge, `channel-map.ts`) and the channels without a fixture; 16-bit intensity pairs are scaled as one value. Every other channel (pan, tilt, gobo, colors of fixtures with a dimmer) is sent at the level of its fader: in A/B mode the row moved last wins (LTP). Non-intensity channels are written only after a fader moved them since the last home, so default values of the definition stay until then. The desk follows patch and definition changes (`PresetDesk.refresh`).
- **Channels** (`src/core/console/attribute-layout.ts`, `src/shared/console/fixture-attributes.ts`): one entry per channel of the mode in DMX order; a low byte (`fineOf`) is shown with its high byte as one 16-bit value. Values travel as 0 to 1 and become 8 or 16-bit levels.
- **Interface** (`attributes-panel.ts`, `attribute-strip.ts`, `position-wheels.ts`): a compact fader with display for each channel (display color by attribute group), except pan and tilt, which are on two jog wheels X and Y (one turn moves a quarter of the travel); the color wheel appears when the reference fixture has red, green and blue. Framework addition: `JogWheel` size `compact` (128 px).

Status: Confirmed (layout, selection, same levels as the preset, masters only on intensity), Proposed (matching between models, jog travel per turn, display colors).

Implementation of 4.3 and 4.4 (2026-11-26), choices confirmed by the human on 2026-11-26:

- **Data** (`src/shared/console/memories.ts`): `show.json` has `memories` with `scenes` and `chasers`, completed when missing (no format version change). A scene has `id`, `slot` (1 to 24), `name`, `fadeIn` and `fadeOut` in seconds, and `levels` (per universe, pairs of channel and value). A chaser has `id`, `slot` (1 to 12), `name`, `steps` (scene identifiers), `bpm` (1 to 600, one step per beat), `fade` (crossfade between steps as a part of the step time, 0 to 1) and `direction` (`loop`, `bounce`, `random`, `oneShot`).
- **Separate banks** (decided by the human): two banks of 12 scenes and one bank of 12 chasers, two rows of keys.
- **Record** (decided by the human): stores the result of the desk (preset faders and attributes panel, after Masters A and B, also while blind is on) on every universe; scenes being played are not included. Recording again on a used place keeps the scene identifier, name and fades, so the chasers using it follow. New scenes take the default fades of the show settings.
- **Fades saved in the scene** (decided by the human), changed in the scene dialog.
- **Several memories on together** (decided by the human): each memory key turns its scene or chaser on and off; each memory is a mixer source (`memory:<id>`) written in order of activation: intensity HTP, other channels LTP (the memory turned on last wins). Every channel follows the fades (decided by the human): intensity channels fade from and to zero and are scaled by the scene master; the other channels move between the output without the memory and their values, 16-bit pairs as one value (`widePairs` of the channel map), and also crossfade between chaser steps. When a memory is turned off, only the channels where it still gives the output fade back; channels taken since by other sources stay theirs. Release all turns every memory off with its fade out. Playback belongs to the running session and is not saved.
- **Steps reference scenes** (decided by the human): deleting a scene removes it from the chaser steps, after a warning with the number of chasers.
- **Speed per chaser** (decided by the human): each chaser saves its bpm; the tempo row (speed field and tap key) and the tempo display of the top bar act on the selected chaser, the last one turned on, created or edited. A one shot chaser turns off after its last step.
- **Mixer order of writing:** `DmxMixer.replaceSource` replaces a source keeping the order of writing of the channels whose value did not change, so a desk move or a fade never takes an LTP channel from a source written later. The desk uses it too.
- **Channels without a fixture** (correction of the merge of Phase 3.5, 2026-11-26): they are merged HTP and scaled by grand master and blackout like the intensity channels, also on universes with no fixture patched (before, blackout did not reach them).
- **Interface** (`memory-panel.ts`, `scene-dialog.ts`, `chaser-dialog.ts`, `tap-tempo.ts`, `shell/tempo-readout.ts`): Memories panel between the desk and the attributes panel, with the scene bank keys, Record (arms the scene keys for one press, asks before recording on a used place), Edit (the next key opens its dialog), Release all, the scene and chaser rows, and the tempo row with the current step. An empty chaser key opens the dialog to create a chaser. Tap tempo averages the last five taps and starts again after a pause of two seconds. Framework addition: `NumberField.setDisabled`.

Status: Confirmed (data shape, separate banks, record, fades in the scene, several memories on, steps by reference, speed per chaser), Proposed (one shot turning off, tap averaging, key labels).

Implementation of 4.5 (2026-11-26), choices confirmed by the human on 2026-11-26:

- **One cue list per show** (decided by the human): `memories.cues` in `show.json`, in number order. A cue has `id`, `number` (0.1 to 9999.9, one decimal digit, unique, to insert cues between others), `scene` (reference to a scene, like the chaser steps), `note`, `fadeIn` and `fadeOut` (null to use the times of the scene) and `follow` (seconds after its Go when the next cue goes by itself, null for manual). Deleting a scene removes its cues too, after the same warning as the chaser steps. New cues get the next whole number.
- **Crossfade on Go** (decided by the human): the previous cue fades out with its fade out while the new one fades in; only one cue is on stage. Back plays the previous cue the same way. Pause stops the fades and the follow wait; Go after Pause continues them. Release fades out the current cue, and the next Go continues from the cue after it. Pressing a cue in the list makes it the next one.
- **Follow with a wait** (decided by the human): the follow time counts from the Go of the cue and stops during Pause.
- **Scene master** (decided by the human): cues are played by the memory player as their own playbacks (mixer source `memory:<cue id>`), with the same merge and fades as the scenes, scaled by the scene master; Release all of the memory keys does not touch the cue list.
- **Engine** (`src/core/console/cue-stack.ts`, `src/core/services/cue-service.ts`): the state (`CueStackState`, `src/shared/console/cue-stack.ts`) gives the current and next cue, pause, and the fade and follow timings as elapsed and total milliseconds, so every window animates the progress with its own clock; `cues.stateChanged` is sent at every change and at the end of a fade.
- **Interface** (`cue-panel.ts`, `cue-dialog.ts`, `cue-progress.ts`, `cue-text.ts`): Cues panel between the memories and the attributes panel, with the list (number, scene, note, times, edit key), the add row, the current and next cue displays, the fade and follow bars, Go (large), Back, Pause and Release. The cue dialog sets number, scene, note and the optional times ("From the scene" or "Manual", or a time).
- **Attributes panel layout** (2026-11-26): the jog wheels and the color wheel stay on the row of the faders, and the faders scroll horizontally when they are many; the color wheel shows its fields beside the disc.

Status: Confirmed (one list, crossfade, scene master, follow), Proposed (cue numbers with one decimal digit, Release behavior, panel layout).

## LED matrices

Defined with the human on 2026-11-26 (Phase 5).

- **Pixels driven directly on DMX** (decided by the human): a matrix is its own object in the patch (`patch.matrices` in `show.json`, `src/shared/patch/matrix.ts`), not built from fixture definitions. It has `id`, `number` (shared with the fixture numbers), `name`, `width` and `height` (1 to 512, at most 16384 pixels), `pixelType` (`rgb`, `rbg`, `grb`, `gbr`, `brg`, `bgr`, `rgbw`, `grbw`, `w`), `startCorner`, `direction` (`rows` or `columns`), `snake` (zigzag) and the `universe` and `address` of the first pixel.
- **Several universes** (decided by the human): the matrix continues by itself on the next universes, each from address 1; a pixel is never split between two universes, so a universe holds as many whole pixels as fit (170 RGB, 128 RGBW). The parts on each universe (`matrixSegments`) are address ranges like fixtures: conflict checks, free address and number search work on fixtures and matrix parts together (`occupiedRanges`, `src/core/patch/patch-checks.ts`).
- **Merge:** matrix channels are intensity channels (additive colors without a dimmer): HTP, grand master and blackout.
- **Patch section** (decided by the human): "Add matrix" key and matrix dialog (`matrix-dialog.ts`) with the summary of pixels, channels and universes; every matrix part is a row of the universe tables and takes its cells in the DMX map (`patch-rows.ts`); the raw faders of the desk name matrix channels by pixel and color, for example "12 R".
- **Matrices section** (decided by the human): new main section after Patch, with one key per matrix and the live preview (`matrix-preview.ts`, canvas, about 15 readings per second of `matrices.getPixels`, colors in grid order; the white channel adds to the colors on screen).
- **Effects in the scenes** (decided by the human): the live effect of each matrix is set in the Matrices section and is part of the desk: it reaches the output at once (mixer source `matrix-live`, frozen while blind is on), the record key stores the live effects in the scene (`Scene.matrices`, matrix identifier -> effect) with the faders, and home turns them off. Memory keys and cues play the effects of their scenes, drawn about 40 times per second and faded like the intensity channels.
- **Effects** (`src/shared/patch/matrix-effect.ts`, `src/core/matrix/`): basic effects (solid color, gradient with angle, scroll, text) and preset animations whose colors can be chosen (requested by the human): rainbow, wave, sparkle, fire, pulse, plasma, chase. Every effect has the same flat parameters (colors, speed, direction, angle, size, text, font); `EFFECT_SPECS` tells which ones each kind uses and its default colors. Effects are drawn in the engine as RGB frames and turned into the channels of the pixel type; the white channel of RGBW pixels takes the common part of the colors.
- **Text with system fonts** (decided by the human): the interface draws the text with the chosen font at the height of the matrix (`text-mask.ts`, canvas) and stores the alpha image (base64) in the effect; the engine moves it, so the effect plays without any window open. Font families offered: generic families and common fonts; the system falls back when one is missing.
- **Pixel mapping from image** (5.4, decided by the human on 2026-11-26: image now, video with Phase 7 and 14.5): image effect with a raster image of the show media (`media.readImage`, base64, at most 20 MB, SVG excluded), sampled by the interface at the size of the matrix with fill (cover and crop), whole (bars) or stretch (`image-sampler.ts`, `createImageBitmap`, no change to the Content Security Policy), stored in the effect as RGB pixels; still by default, it can move and repeat in a direction.
- **Interface:** effect panel beside the preview (`effect-panel.ts`): effect and animation keys, color keys opening the color wheel (`color-swatch.ts`, live while the wheel moves, Cancel restores), sliders for speed and size, direction keys, angle field, text and font.

Status: Confirmed (pixels on DMX, several universes, Patch and Matrices sections, effects in scenes, system fonts, preset animations with chosen colors), Proposed (pixel types, limits, preview, list of animations and their parameters, white channel rule, live effect frozen by blind).

## Fixture groups

Defined with the human on 2026-11-26 (introduced with Phase 6).

- **Groups** (`src/shared/patch/groups.ts`): named sets of patched fixtures saved in `patch.groups` (`id`, `number` 1 to 999, `name`, `fixtures` in the chosen order). Removing a fixture removes it from its groups.
- **Patch section:** "Groups" key with the list of groups and the group editor (number, name, fixtures chosen with keys); delete keeps the fixtures.
- **Attributes panel:** group keys select the fixtures of a group (the first one is the reference); "Save as group" stores the current selection with the next free number.
- **Group level** (`src/core/console/group-levels.ts`, proposed): a group fader puts the intensity channels of its fixtures at its level (16-bit as one value), as mixer source `groups`, HTP with the desk and the memories, like the submasters of a desk; fixtures without a dimmer get their additive colors (white light). Levels belong to the running session; home brings them to zero.

Status: Confirmed (groups introduced now, group faders), Proposed (storage in the patch, group level rule).

## Virtual console

Defined with the human on 2026-11-26 (Phase 6), in the Grid section.

- **Pages** (`src/shared/grid/grid.ts`, `grid` in `show.json`): each page has a name, columns (1 to 32) and rows (1 to 24); square cells adapt to the width of the window (decided by the human); at most 50 pages and 400 widgets.
- **Widgets:** key, fader, knob, color picker, XY pad, label, monitor; each takes a rectangle of cells, has an optional label (otherwise the name of what it controls) and a link. Links: scene, chaser, cue list action (go, back, pause, release), master (A, B, scene, grand), group, raw DMX channel (row A of the desk), desk command (blackout, full on, blind, home). `WIDGET_LINKS` lists the links each type accepts; media links come with Phase 7 (decided by the human).
- **Behavior:** keys toggle scenes and chasers, run cue actions and desk commands, flash groups and channels while held; faders and knobs set levels; a fader on a scene or chaser is its level (decided by the human): above zero the memory is on, intensity follows the fader, the other channels take their values as soon as it leaves zero, zero stops it (`memories.setLevel`, `MemoryPlayback.level`); color picker and XY pad set RGB and pan/tilt of a group through the attributes service; monitors show the current and next cue, chaser tempo and step, or a level.
- **Run and edit mode:** in edit mode empty cells add widgets, a widget is pressed to open its dialog (type when added, label, link, size, delete), dragged to move it and resized from its corner; pages are added, changed (name, size; widgets are moved inside) and deleted. The interface edits a copy and sends the whole grid (`grid.set`), checked by the engine; the chosen page is remembered per device (`backshade.gridPage`).
- **Interface** (`src/renderer/sections/grid/`): `GridStore` follows desk, output, memories, cues, groups and the channels in use; widgets refresh at most once per frame. Framework additions: `Fader` size `fill`, `XyPad`.
- **Touch** (6.6): every control uses pointer events with one drag per pointer, so several faders and keys work at the same time (checked with two fingers); controls block scrolling while dragged.
- **MIDI mapping** (6.5) waits for the shared MIDI layer of Phase 16.

Status: Confirmed (adaptive cells, groups, scene fader level, media with Phase 7), Proposed (widget sizes and limits, flash behavior of group and channel keys, monitor texts).

## Audio and video

Defined with the human on 2026-11-26 (Phase 7). Audio first, then video (decided by the human).

- **Playback window** (decided by the human): a hidden window started by the main process (`src/main/playback/playback-window.ts`, page `renderer/playback.html`, preload `playback-preload.ts`) plays the sound and will drive the video outputs; playback continues whatever section is open. The engine sends commands and receives reports (`src/shared/audio/playback-protocol.ts`, own IPC channels); commands wait in a queue until the window is ready. Video outputs will be windows that can be smaller than the screen, with chosen display, position and size, or fullscreen, and an order of stacking between them (requested by the human).
- **Show media for playback:** the app protocol serves the media of the open show at `/show-media/<path>`, with byte ranges for seeking (`src/core/web/show-media-route.ts`); nothing is served without an open show.
- **Sections** (decided by the human): new main sections Audio and Video; Media stays the archive of the files.
- **One audio player with a playlist** (decided by the human), saved in `show.json` under `audio` (`src/shared/audio/audio.ts`): output device (empty for the system output), volume, auto advance, items. Each item (requested by the human) plays a media file between a start and an end time (or the end of the file), with fade in, fade out, volume and repeat. One item plays at a time; a new one crossfades with the playing one (the old one fades out with its own fade).
- **Audio in scenes** (decided by the human): the record key stores the item playing in the scene (`Scene.audio`); turning the scene or cue on plays the item with its settings but the fades of the scene or cue, turning it off fades it out and stops it if it is still playing; a scene fader sets its volume. Chasers do not start audio (proposed).
- **Audio engine** (`src/core/audio/audio-engine.ts`): one voice per playing file; the playback window plays voices with Web Audio (element source, gain per voice, master gain, `AudioContext.setSinkId` for the output) and reports positions about four times per second. Audio outputs are listed by the playback window, the only one allowed the media permission (device names).
- **Grid:** keys can play, pause, stop, go to the next or previous item; a monitor shows the item playing and the time left (media links of Phase 6.3).
- **Interface** (`src/renderer/sections/audio/`): player panel (item, elapsed and remaining time, progress, transport keys, volume, output, auto advance) and playlist (play, move, change, add from the show media).

Status: Confirmed (playback window, sections, one player with playlist, item settings, audio in scenes with the fades of the scene), Proposed (crossfade between items, chasers without audio, transport layout).

Video outputs (7.3, 7.4, 7.6), defined with the human on 2026-11-26:

- **Outputs** (`src/shared/video/video.ts`, `video` in `show.json`): each output has a name, on or off (window open), display, fullscreen or a window at a position and size from the top left corner of the display, an order of stacking (higher above; windows are raised in order) and a number of layers (1 to 8). Displays are listed by the main process (`screen`).
- **Layers per output** (decided by the human): bottom to top; each layer shows a video or an image of the show media, or nothing, with opacity, fit (fill, whole, stretch) and repeat for videos. Videos of the outputs are muted (proposed).
- **Preview and program as on a vision mixer** (decided by the human): program is what goes out, preview the next composition; Take brings the preview to program with a transition time (zero is a cut), on one output or on all; layers can also be changed directly in program. Program and preview belong to the running session.
- **Scenes record the program** (decided by the human): the program of the outputs that show something (`Scene.video`); turning the scene or cue on puts it on the outputs with its fade in, turning it off brings back the program it replaced, where it is still its own, with its fade out. Videos start again from the beginning.
- **Output windows** (`src/main/video/output-window.ts`, page `renderer/video-output.html`, preload `video-output-preload.ts`): frameless windows sent the composition and the transition time by the engine (`src/core/video/video-engine.ts`).
- **Composition** (`src/renderer/video/composition-view.ts`, proposed): layers are stacked video and image elements; a new source fades in over the old one with CSS opacity transitions. The same component shows preview and program in the Video section. WebGL comes with the videomapping of Phase 14.
- **Interface** (`src/renderer/sections/video/`): output keys (red bar when the window is open), output settings dialog, preview and program side by side with the aspect ratio of the output and their layers (top layer first), transition time, Take and Take all. New color token `video-black` (true black of the outputs).

Status: Confirmed (layers per output, preview and program with Take, scenes record the program, window position, size, fullscreen and stacking), Proposed (CSS composition, muted videos, recording only outputs that show something).

Video inputs (7.5), defined with the human on 2026-11-26:

- **Source of a layer:** a video input of the computer (camera, capture card) besides videos and images: `{ kind: 'input', device, label, quality, frameRate }`. The device is found again by its name when its identifier changes; an input not connected stays in the list with its name.
- **Quality per layer** (decided by the human): 720p, 1080p or 2160p and 25, 30, 50 or 60 fps, asked as ideal values: the device uses the nearest it supports.
- **Live image in the monitors too** (decided by the human): the output windows and the preview and program of the Video section open the same input (shared by Chromium).
- **No sound from inputs** (decided by the human): external audio comes with the mixer integration of Phase 9.
- **Media permission** (`src/main/security/media-permissions.ts`): cameras, capture cards and device names are allowed only to the windows on the internal protocol; inputs are listed by the playback window (`video.listInputs`).
- Tests use the fake camera of Chromium (`--use-fake-device-for-media-stream`), so no real camera is turned on.

Status: Confirmed (live monitors, quality per layer, no sound), Proposed (finding the device by its name).

## Brand

- Backshade is a product of **Aptec Studio** (website `https://www.aptecstudio.com`). Aptec Studio is the project name of the owner, not a separate legal entity, as in the WooJam project.
- Brand assets are taken from the `aptecstudio/woojam` repository and stored in `docs/brand/`.
- `docs/brand/aptecstudio-wordmark.png`: Aptec Studio wordmark, light letters for dark backgrounds, 1080 x 200 px. It is a logo image, so its uppercase lettering is not covered by the no-uppercase text rule.
- Credit line used in the interface and on the landing site: "Un prodotto Aptec Studio" (Italian) and "A product by Aptec Studio" (English), with the wordmark linking to the website.
- Copyright notice: "Copyright (C) 2026 Aptec Studio".
- Official Backshade logo: provided by the human on 2026-11-22 in `docs/logo/` (`icon-512.png` and `icon-maskable-512.png`, with their `.psd` sources). It replaces the temporary line mark and the "08a crossed beams" reference. Derived platform and web icons are in the same folder (see `docs/logo/README.md`).
- Logo colors: background `#33343a`, mark `#ebe8e0`.
- The `.psd` files are the masters: derived icons are regenerated from the PNG exports, never edited by hand.

Status: Confirmed (2026-11-21, logo 2026-11-22).

## Shared tempo

Defined with the human on 2026-11-27 (Phase 9.1): the cross integration of lights, audio and video is the shared tempo, with an option in each chaser; the other cross triggers proposed (end of an audio item, cues starting timelines, end of a timeline) were not chosen.

- **Option per chaser** (decided by the human): `followTempo` in the chaser ("Own bpm" or "Shared tempo" in the chaser dialog). (Confirmed)
- **Source:** the timeline playing gives its tempo and its position in beats (`TimelinePlayer.tempo`, given to the memory player with `setTempoSource`). While it plays, a chaser that follows it changes step on every beat of the timeline, at its tempo, and its crossfade follows the beat; a jump of the playhead moves one step only. When no timeline plays the chaser keeps its own bpm. (Proposed)
- **Display:** the tempo display of the top bar shows the tempo of the timeline when the selected chaser follows it and a timeline plays. (Proposed)

## External audio mixers

Defined with the human on 2026-11-27 (Phase 9.2 and 9.4).

- **What:** Backshade recalls the scenes (snapshots) of external mixers; faders, mutes, meters and triggers from the mixer are not included (decided by the human). (Confirmed)
- **Models** (decided by the human): Behringer X32 and Midas M32 (`/-action/goscene` with the scene 0 to 99, UDP port 10023), Behringer X Air and Midas MR (`/-snap/load` with the snapshot 1 to 64, port 10024), Behringer Wing (`/$ctl/lib/$actionidx` with the item of the show list, then `/$ctl/lib/$action` "GO", port 2223; a show must be loaded on the mixer), generic OSC (an address with `{number}` replaced by the number, optionally the number as an integer argument, port 8000 by default). The addresses come from the protocol documents of the makers and of the community, to be checked on real mixers (`TESTING.md`). (Confirmed models, Proposed addresses and ranges)
- **Saved in the show** under `mixers` (`src/shared/mixers/mixers.ts`: name, model, host, port, address, number argument), at most 16; configured in a Mixers panel of the **Output section** (decided by the human), with a test row that recalls a scene at once (`mixers.recall`). Editing needs the Output section editable; recalling is allowed to who plays the output, console, grid or timeline. (Confirmed place, Proposed rules)
- **Recall from scenes:** a scene has `mixer` (mixer and number, null for none), set in the scene dialog; turning the scene on (memory key, fader, cue) recalls it, like the audio and video of the scene; timeline light clips do not recall (they play lights only). (Proposed)
- **Mixer tracks** (decided by the human): a new track kind bound to one mixer; each clip recalls a scene when the playhead passes its start, and after a jump (play, locate, loop) the clip under the playhead is recalled, so the mixer follows the timeline. Mixer tracks have no arm key. (Confirmed track, Proposed chase on jumps)
- **MIDI mixers** (9.3, 2026-11-27): a fifth model, "MIDI program change", for mixers that recall scenes with MIDI (Allen & Heath, Yamaha and others): MIDI output port, channel and an optional bank select; scene N is program (N - 1) modulo 128, after a bank select (control change 0) with bank (N - 1) / 128 when it is on, scenes 1 to 16384. Sent through the MIDI ports of the playback window. (Proposed numbering: mixers that count programs from 1 need their scene numbers checked)
- **Engine:** OSC messages encoded natively (`src/core/osc/osc-message.ts`), sent on one UDP socket (`src/core/mixers/mixer-sender.ts`); a recall during the show never stops the engine, errors are logged; the test from the interface gets them back (`mixer-unreachable`). No dependency.

## Repository structure

The repository contains two separate projects, each with its own `package.json`:

| Folder | Content | Technologies | Status |
| --- | --- | --- | --- |
| `/app` | Electron application | HTML, TypeScript, SCSS, internal frameworks | Confirmed |
| `/landing` | Static bilingual website (English and Italian) | Astro, TypeScript, Tailwind CSS | Confirmed (JavaScript replaced by TypeScript on 2026-11-23) |

Shared files (`AGENTS.md`, `ROADMAP.md`, `MEMORY.md`, `README.md`, `LICENSE`, `.editorconfig`, `.gitignore`) stay in the repository root.

### `/app` structure

```
app/
  src/
    core/        # the core: engine, services, web server; Node.js only (since 19.1)
    main/        # Electron main process: windows, IPC, local hardware, sessions
    preload/     # secure IPC bridge between main and interface
    renderer/    # web interface: pages, app code and app styles
    locales/     # interface texts, one JSON file per language
    shared/      # shared constants and models, compiled for engine and interface
      framework/   # internal frameworks, compiled for the interface only
        ts/        # internal TypeScript framework (DOM, events, base components)
        scss/      # internal SCSS framework (tokens, base, components)
  scripts/       # build scripts (TypeScript run by Node)
  dist/          # compiled output, not committed
    node/        # core, main process and preload
    web/         # interface served by app://, framework included
  assets/
    icons/
      lucide/    # Lucide icons, one SVG file per icon, copied unchanged
    fixtures/    # fixture library
    models/      # 3D .obj models (truss, stage, fixtures)
  build/         # packaging resources
```

The frameworks moved from `src/framework` to `src/shared/framework` on 2026-11-28 (requested by the human, with the change of `AGENTS.md`). The rest of `src/shared` runs in engine and interface and has no DOM: `tsconfig.node.json` leaves the framework out. (Confirmed)

- The two internal frameworks live **only** in `src/shared/framework/ts` and `src/shared/framework/scss` (requested by the human on 2026-11-23): framework code is never scattered in other folders, and application code never lives inside `src/framework`.
- `dist/` is generated by `npm run build` and ignored by git; `npm start` builds before launching.
- `npm run check:core` (part of the build) type-checks `src/core` with `src/shared` only (`tsconfig.core.json`) and refuses any import of Electron or of `src/main` from the core (`scripts/check-core.mts`).
- `npm run catalog` opens the component catalog (`renderer/catalog.html`, sections in `renderer/catalog/`) instead of the main page, to develop the components and compare them with `docs/design`. The `--catalog` option is ignored in packaged builds.
- The interface is served from `dist/web` through the internal `app://backshade/` protocol instead of `file://`, so native ES modules and the Content Security Policy work; the same folder will be served by the remote web server.

Status: Confirmed (2026-11-23).

### `/landing` structure (proposed)

```
landing/
  src/
    pages/       # pages, with en/ and it/ locales
    layouts/     # page layouts
    components/  # Astro components
    i18n/        # translation strings
  public/        # static assets (icons, images, favicon)
```

- Static output only (`output: 'static'`), no server-side rendering.
- Astro is the only framework dependency of the site; it does not affect the application.

Status: Proposed.

## Code style

### TypeScript

TypeScript replaces JavaScript in the whole project (decided by the human on 2026-11-23, replacing the ES2017 JavaScript rules).

- Compiler: `tsc` from the `typescript` package, without a bundler; output target **ES2022**, modern TypeScript syntax allowed.
- `strict` mode and the checks in `app/tsconfig.base.json` (no unused locals or parameters, no implicit returns).
- Configurations, one per context:
  - `tsconfig.node.json`: main process and `preload`, compiled to CommonJS in `dist/node` (`module: nodenext`);
  - `tsconfig.web.json`: interface and TypeScript framework, compiled to native ES modules in `dist/web`, with DOM types and no Node types;
  - `tsconfig.scripts.json`: type check only for the build scripts in `scripts/`, written as `.mts` and run directly by Node (type stripping, Node 22.18 or later).
- Imports in the interface use the `.js` extension (for example `'../shared/framework/ts/index.js'`), so the browser resolves them without a bundler.
- Vendored libraries (Lucide, three.js) are used as distributed.
- 4-space indentation, single quotes, mandatory semicolons, opening brace on the same line.
- Single responsibility (requested by the human on 2026-11-23): each file is a component with one specific task. Different contexts or roles (for example engine logic and interface, transport and rendering, data model and view) are never mixed in the same file. A file that grows to cover more than one task is split.
- Naming: `camelCase` for variables and functions, `PascalCase` for classes, types and interfaces, `UPPER_SNAKE_CASE` for constants.
- Comments in English (changed from Italian on 2026-11-23), documentation with JSDoc/TSDoc. Log and developer error messages are in English too; texts shown to the user always come from the language packs.

Status: Confirmed (2026-11-23).

### Interface structure

- The whole interface structure is built and managed through **components written as TypeScript classes** (decided by the human on 2026-11-23). HTML pages contain only the document head and the entry script; every visible element is created by a component.
- Native Web Components (`customElements`, Shadow DOM) are **not** used.
- Generic components (controls, layout, text) live in the TypeScript framework; application components (sections, pages) live in `src/renderer` and are built from the framework components.
- Components receive texts already translated: the framework does not depend on the localization files.

Status: Confirmed (2026-11-23).

### Reordering by drag and drop

Requested by the human on 2026-11-26: every element that can be reordered is moved by drag and drop, with mouse, pen or touch, never with up and down keys.

- Framework `makeSortable` (`shared/framework/ts/list/sortable.ts`, styles `components/_sortable.scss`): the item follows the pointer, the other items move aside with an animation to show where it will land, the dragged item settles in its place before the list is rebuilt; the list scrolls near its edges; with the mouse the drag starts after 4 px, with touch after a press of 250 ms (a finger that moves first scrolls the page). Animations are off with the reduced motion preference.
- Items that accept others (timeline folders) receive the dragged item when the pointer is over their middle (dashed outline); near their top or bottom edge the item goes before or after them.
- Fields and keys inside an item do not start a drag, unless they are marked `data-sortable-handle` (the name of a track header, the rows of the cue list); an optional handle selector limits the drag to a part of the item (the track headers, so dragging on the lanes stays for the clips).
- Used by: timeline tracks (also into and out of folders), chaser steps, audio playlist (`audio.moveItem` to a place), channels of a fixture mode, cue list (`cues.move`: the cue takes a number between its neighbours with one decimal digit, or every cue is numbered again when there is no room), video layers of program and preview (`video.moveLayer`).

Status: Confirmed (drag and drop only, cue list and video layers included), Proposed (thresholds and animation times).

### Application layout

Built in Phase 1.5 after the console reference rendering (`docs/design/console.png`), entirely from components (`src/renderer/shell/`):

- `AppShell`: top bar, section area and status bar; only the section area scrolls.
- `TopBar`: `BrandBlock` (logo, "Backshade" in the accent color, name of the open show or "No show open"), timecode and tempo displays, Start and Settings keys.
- Section navigation (moved into the status bar at the human's request on 2026-11-24): `SectionTabBar` shows the main sections (console, grid, timeline, patch, output, media) as flat tabs (framework `TabBar`) in the middle of the status bar; the active tab has the accent label and an accent bar on its top edge, as the states of the keys; disabled without an open show.
- `SectionNavigation`: open section and change notifications; the last open section is remembered per device (`localStorage`, key `backshade.section`).
- `SectionHost`: shows the open section; the previous section component is destroyed and the new one created when the section changes.
- `StatusBar`: application status on the left, section tabs in the middle, "A product by" with the Aptec Studio wordmark linking to the website on the right.
- Sections are declared in `src/renderer/sections/section-definitions.ts` (identifier, text, optional icon, factory). Main sections: console, grid (virtual console), timeline, patch, matrices, audio, video, output, media; settings has its own key.
- Settings: `SettingsSection` collects one panel per setting; the first is `LanguageSettings`.
- Timecode and tempo show neutral values (`00:00:00:00`, `---.-`) until the engine provides them.
- The blackout key of the reference is in the top bar since the output engine (Phase 3.5).
- Fullscreen key (requested by the human on 2026-11-26; per window since Phase 18): last key of the top bar, icon only (Lucide `maximize`, `minimize` when fullscreen, active state while fullscreen); it follows fullscreen changes made by the system too (`window.fullScreenChanged`) and is hidden outside the desktop application. Framework addition: `Key.setIcon`.
- Narrow windows: the show name is shortened with an ellipsis; with the navigation in the status bar the timecode and tempo displays always fit down to the minimum window width (1024 px).
- Images used by the interface live in `app/assets/images/` (copied from `docs/logo` and `docs/brand`) and are served at `/assets/images/`.

Status: Confirmed (2026-11-23).

### Internal TypeScript framework

Replaces jQuery (2026-11-23). It lives in `app/src/shared/framework/ts`, exposes its public modules through `index.ts` and contains only reusable code with no application logic.

- `dom/query.ts`: element selection (`query`, `queryAll`).
- `dom/create.ts`: element creation with classes, attributes, text and children (`create`); text is always inserted as text, never as HTML.
- `dom/events.ts`: listeners that return their own removal function (`on`, `delegate`).
- `i18n/translator.ts`: typed translator (`createTranslator`) with dotted keys, `{name}` placeholders and fallback to the reference language; `i18n/language-pack.ts`: loading and validation of language packs and of the language list; `i18n/negotiate-locale.ts`: choice of the language among the available ones; `i18n/apply-translations.ts`: translation of `data-i18n`, `data-i18n-title` and `data-i18n-aria-label` attributes.
- `net/fetch-json.ts`: JSON download; `storage/local-preference.ts`: preference saved on the device (`localStorage`), safe when storage is unavailable.
- `icons/icon.ts`: icon creation from the sprite (`icon(name)`); `icons/icon-names.ts` is generated by the build and must not be edited by hand.
- `core/component.ts`: base class `Component` of every component: root `element`, `mount(target)`, `append(...children)`, `destroy()` (children, listeners and element); `listen()` and `track()` register cleanups released by `destroy()`.
- `core/emitter.ts`: typed `Emitter` used for presses and value changes; components expose `onPress(listener)` or `onChange(listener)`, which return the removal function.
- `layout/stack.ts` (`Stack`), `layout/spacer.ts` (`Spacer`), `text/label.ts` (`Label`), `text/external-link.ts` (`ExternalLink`, opened in the system browser), `media/image-view.ts` (`ImageView`), `panel/panel.ts` (`Panel`): structure, text and images.
- `keys/`: `Key` (soft key with states normal, inactive, active, the armed bar and an icon-only variant), `SquareKey` (flash, solo, select), `FunctionKey`.
- `displays/`: `ChannelDisplay` (name, value, level bar in the channel color), `ReadoutDisplay` (timecode and tempo), `ValueDisplay` (caption and value).
- `controls/`: `RangeControl` (shared base: value from 0 to 1, slider role, keyboard, mouse wheel, `setValue(value, notify)`), `Knob` (vertical drag, Shift for fine adjustment), `Fader` (cap drag without jumps, click on the travel to move the cap, printed scale), `fader-scales.ts` (`LIGHT_SCALE`, `AUDIO_SCALE`), `pointer-drag.ts` (pointer capture).
- `theme/`: `SpacingStep` and `ChannelColor`, which mirror the SCSS tokens.
- Values set by the engine use `setValue(value)` without notification; only user actions notify `onChange`, so the engine stays the source of truth.

Status: Confirmed (2026-11-23).

### SCSS and the internal SCSS framework

SCSS replaces Tailwind CSS in `/app` (2026-11-23). Compiled with Dart Sass (`sass` package) using the module system (`@use` and `@forward`, never `@import`), with `src` as the load path.

- `app/src/shared/framework/scss/tokens/`: design tokens that generate no CSS: spacing (`space(n)`, raises an error outside the scale), colors (`color(name)`), typography (`$font-*`), radius (`$radius-*`); collected by `tokens/_index.scss`.
- `app/src/shared/framework/scss/base/`: reset and document styles; generates CSS and is included once.
- `app/src/shared/framework/scss/components/`: one partial per component (BEM class names, for example `.key`, `.key--active`, `.key__led`), collected by `components/_index.scss`. Material colors of the realistic controls (knob and fader cap) are local variables of their partial, taken from the reference renderings.
- Knobs are drawn concentric: knurled ring, smooth cap and indicator share the same center (corrected on 2026-11-23 at the human's request; the cap was offset upward).
- Dynamic values (fader position, knob angle, level) are passed to CSS through custom properties set with the CSSOM (`style.setProperty`), which the Content Security Policy allows; inline `style` attributes are never used.
- Application styles live in `app/src/renderer/styles/` and use the framework; `main.scss` is the single entry point.
- Values always come from the tokens: no hard-coded spacing or colors in the application styles.

Status: Confirmed (2026-11-23).

### HTML and CSS

- 4-space indentation, double-quoted attributes.
- No inline styles or scripts: the Content Security Policy allows only files from the application.
- File and folder names in `kebab-case`; SCSS partials start with `_`.

Status: Confirmed (2026-11-23).

## Dependencies

Principle: as few dependencies as possible.

| Dependency | Type | Reason |
| --- | --- | --- |
| `electron` | development | Application runtime |
| `typescript` (7.x) | development | TypeScript compiler (`tsc`) for the application, the framework and the build scripts (confirmed on 2026-11-23) |
| `sass` (Dart Sass) | development, `/app` only | SCSS compiler for the application and the SCSS framework (confirmed on 2026-11-23) |
| `tailwindcss` | development, `/landing` only | Styling of the landing site (the application uses SCSS) |
| `astro` | development, `/landing` only | Static site generator for the landing site |
| `electron-builder` | development | Packaging for the three platforms |
| Lucide | vendor | Line icon library (ISC license), version 1.78.0, individual SVG files with a sprite generated at build (confirmed) |
| `@serialport/bindings-cpp` (13.0.1) | runtime, `/app` only | Native access to the serial ports for the USB DMX interfaces (confirmed by the human on 2026-11-24, Phase 3.7) |
| three.js (0.187.0) | vendor | 3D stage modeling and fixture emulation (MIT license), see 3D stage (confirmed by the human on 2026-11-22 and 2026-11-28) |
| `@types/three` (0.187.0) | development, `/app` only | TypeScript types of the vendored three.js (confirmed by the human on 2026-11-28) |

Features built with native APIs, without extra dependencies:

- ZIP archives (`.bshow`, `.btemplate`): internal reader and writer on Node.js `zlib`, with Zip64 (decided by the human on 2026-11-23).
- Art-Net: UDP through Node.js `dgram` (built in Phase 3.4).
- DOM manipulation: internal TypeScript framework (replaces jQuery).
- Web server: Node.js `http` module.
- Server-side WebSocket: internal implementation of RFC 6455 (decided by the human on 2026-11-28, see Remote control).
- OSC for external mixers: UDP through `dgram`.
- MIDI for mixers and controllers: Chromium Web MIDI API.


Status: Confirmed by the human on 2026-12-09 (all the table, including electron-builder, Astro and Tailwind CSS, to be installed in Phases 11 and 12).

## Show format

Confirmed by the human on 2026-11-23.

- Each show is a folder `<show name>.backshade/` containing:
  - `show.json`: **all** the show data in a single file (patch, scenes, chasers, grid, timeline, as the phases add them), with `formatVersion` to handle future migrations;
  - `media/`: audio, video and image files used by the show;
  - `thumbnails/`: generated previews;
  - `autosave/`: recovery copy written by the autosave;
  - `history/`: the last saved versions of `show.json`, kept as backups.
- All internal paths are **relative** to the show folder, so the folder is portable between devices.
- Imported media are copied into `media/`.
- Cloning a show means copying the folder and assigning a new identifier.

### Saving

- **Manual save plus autosave**, as in Studio One: explicit Save and Save as; every few minutes, if there are unsaved changes, a recovery copy is written to `autosave/`. When a show with a recovery copy newer than `show.json` is opened (for example after an unexpected exit), the interface offers to recover it. A clean save or close removes the recovery copy.
- Every save keeps the previous `show.json` in `history/` (last versions only).
- Writes are atomic: the new file is written next to the old one and then renamed, so a crash never leaves a half-written `show.json`.

### Default folder

- New shows are created by default in `Documents/Backshade/Projects` (`Shows` until 2026-11-29, renamed with 20.4 at the human's request; a default folder already chosen in the settings is kept); the folder can be changed for each new show and, as the default, in the settings (requested by the human on 2026-11-23).

Status: Confirmed (2026-11-23).

## Design system

### Spacing

Single scale of multiples of 4: `4, 8, 12, 16, 20, 24, 32, 40, 48, 64` px, plus `2` only exceptionally, for rare fine adjustments. No other values are used. It replaces the first scale of multiples of 8 (changed by the human on 2026-11-28).

- The steps are named by their size in pixels, both in SCSS (`space(8)`) and in TypeScript (`SpacingStep`, `gap: 8`).
- **Use** (compact layout of 2026-11-28): 8 px around and between the regions of the window and between rows of keys; 12 px inside panels and between the groups of a section; 16 px inside dialogs; 4 px between a label and its control, between the rows of a list and inside the small widgets.
- **Sizes** (with a mouse): keys 40 px high (large 48 px, at least 80 px wide), tabs of the sections 40 px, fields 40 px, list rows at least 40 px, compact faders 128 px. Keys and tabs keep a hit area of 48 px with an invisible border.

Status: Confirmed (scale and compact layout; use and sizes confirmed on 2026-12-09).

### Colors

Dark theme only. Neutral dark greys for surfaces, a single accent color for active states and desaturated status colors (green, amber, red) only for functional indicators. No glow. Gradients and shadows only on realistic controls (see Visual model).

Status: Confirmed (dark theme, no glow and realistic controls on 2026-11-22; the rest on 2026-12-09).

### Typography

- System font (`system-ui`) for text, system monospace for numeric values.
- Two weights only: 400 and 500.
- No uppercase text (`text-transform: uppercase` is forbidden).

Status: Confirmed (2026-12-09).

### Icons

- Single library: **Lucide**, line icons only, uniform stroke width.
- Never emoji or emoticons.
- Sources: one SVG file per icon in `app/assets/icons/lucide/`, copied unchanged from `lucide-static` 1.78.0, with the Lucide `LICENSE`. Only the icons used by the interface are kept (decided by the human on 2026-11-23).
- Build: `scripts/build-icons.mts` generates the sprite `dist/web/assets/icons.svg` (one `<symbol>` per icon, served at `/assets/icons.svg`) and the type `IconName` in `src/shared/framework/ts/icons/icon-names.ts`, so a wrong icon name is a compile error.
- Rendering: `icon(name)` creates an `<svg class="icon">` that references the sprite; stroke and color come from `.icon` in the SCSS framework (stroke width 2, `currentColor`), sizes `space(16)` and `space(24)` (`.icon--large`).

Status: Confirmed.

### Visual model

Hardware skeuomorphism, defined on 2026-11-22 (it replaces the earlier cream and anthracite hybrid drafts):

- the theme is always dark;
- panels and cards are flat, on a smooth dark surface;
- controls are realistic: ribbed metal fader caps on thin slots with a printed scale, small knurled knobs, soft keys with a light gradient and shadow, small per-channel displays;
- states use solid colors: accent label, small LED in the key corner, colored bar on the top edge; no glow.

The approved reference renderings, components and palette are in `docs/design/README.md`.

Status: Confirmed (2026-11-22).

## 3D stage

Requested by the human on 2026-11-22:

- the stage is modeled in 3D with **three.js**;
- Backshade ships with ready-to-use `.obj` models of truss, the stage itself and the most used fixtures;
- the model library also includes musicians with their instrument (drummer, guitarist, bassist, pianist, singer) and stage elements (amplifiers, risers and platforms, wedge monitors, PA speakers, stands, cases), requested by the human on 2026-11-23;
- the 3D stage emulates the fixtures in brightness, colors and movements.

Status: Confirmed (2026-11-22).

### Library, models and window (13.1, 2026-11-28)

- **three.js** 0.187.0, taken from the official npm registry (`npm pack`, integrity checked against the registry), in `app/vendor/three`: only `build/three.module.js`, `build/three.core.js`, the addons `OBJLoader`, `OrbitControls`, `TransformControls` and the `LICENSE`. Other addons are copied only when a feature needs them. The build copies the folder to `dist/web/vendor/three`. (Confirmed)
- **Import:** the page of the stage declares an import map for `three` and `three/addons/`, the names the addons use; being inline, it is allowed by its SHA-256 hash in the Content Security Policy of that page only. Changing the import map means updating the hash. (Proposed)
- **Types:** `@types/three` with the same version, development only. (Confirmed)
- **Models:** made by us and generated by `npm run models` (`app/scripts/make-models.mts`) into `app/assets/models` (one `.obj` per model and the list `models.json`); the generated files are committed. Meters, Y up, front towards +Z; no `.mtl` files and no textures: the material names (`usemtl`) get their look in `renderer/stage/stage-materials.ts`. Moving parts are separate objects (base, yoke, head) with their pivots in the list. (Confirmed own models, Proposed format and a single folder with the category in the list)
- **Detail level** (decided by the human on 2026-11-28): objects stay simple solids; musicians and singers are more detailed (rounded smooth surfaces, face, hair, clothes, hands, shoes). The singer exists as a man and as a woman. People are told apart by hair and clothes (see Model library). `models/person.mts` is the figure reused by every musician, posed by elbow and wrist. (Confirmed detail and two singers, Proposed look)
- **Generator:** `make-models.mts` lists the models; the builders are in `scripts/models/` (writer, vectors, one file per family). The files carry their normals; normals are computed only for files without them.
- **Window:** the stage has its own window, opened on request from the key of the top bar (Lucide `spotlight`), one at a time, closed with the main window; method `stage.open`, desktop only. The key is shown with a show open and an operator entered, never to remote clients. (Confirmed window and key, Proposed rest)
- **View:** floor grid of 20 x 20 m, front, top, side and free views that frame the content; it draws only when something changes. (Proposed) Controls (decided by the human on 2026-11-28): the middle button orbits and with Shift pans, the wheel zooms towards the pointer, a double press of the middle button centres the view there, the left button selects (the right one does nothing); tools Select, Orbit, Pan and Zoom in the toolbar and on the keys Space, O, H and Z make the left button do it; Shift+Z frames everything, Escape goes back to Select. On touch screens of the computer one finger orbits and two pan and zoom. (Confirmed)
- **No 3D on mobile** (decided by the human): the stage is only on the computer of the application; devices connected to it have no key for it and the stage page refuses them. (Confirmed)

### Model library (13.2, 2026-11-28)

- **Content:** 69 models. Truss: straight runs of 0.5, 1, 2, 3 and 4 m, corner, T and cross joints, base plate, towers of 3 and 4 m. Stage: decks of 1 x 1 and 2 x 1 m (also 1 m high), drum riser, stairs of 40 cm and 1 m. Fixtures: moving head spot, wash and beam, PAR, LED bar, blinder, strobe, follow spot. Elements: guitar and bass stacks, combo, floor monitor, PA speaker on its pole, subwoofer, microphone, keyboard and guitar stands, two flight cases, DJ booth. (Proposed sizes and shapes)
- **Musicians** (decided by the human): singer, guitarist, singer with acoustic guitar, bassist, drummer, keyboard player and pianist at a grand piano, each as a man and as a woman; drummer and pianist are seated. Added by the human the same day: harp, violin, trumpet, trombone, saxophone, transverse flute and a string trio (violin, viola and cello on chairs with their music stands), also in both versions, the trio all men, all women or mixed (the human asked for the mixed one). (Confirmed instruments, Proposed rest)
- **Telling them apart** (requested by the human): every role and version has its own hair cut (bald, buzz, short, quiff, curly, bob, long, ponytail, bun), hair color and clothes in muted colors (`scripts/models/looks.mts`); who sits or plays in a band wears trousers, some singers and players a dress. It replaces the first greys told apart by lightness. (Confirmed differences, Proposed looks)
- **Fixtures of the patch:** the model chosen when placing follows the category (LED and pixel bar: LED bar; blinder; strobe; scanner: spot; the others: PAR); a moving head is a beam when its widest beam is 8 degrees or less, a spot when it has gobos, a wash otherwise (`renderer/stage/default-model.ts`). It replaces the first choice between moving head and PAR. The follow spot is chosen by hand. (Proposed)
- **Hanging:** see Limits of the stage editor.
- **Light files** (the human accepted a slight loss of quality): millimeter coordinates, two decimals for the normals and three quarters of the facets on smooth surfaces and balls; 7.5 MB instead of 13.
- **Generator:** the files share vertices and normals; `models.json` also lists the width of every model, used to place a new object beside the others. A seated figure is posed by the drop of its body and by knees and ankles (`models/person.mts`).
- **View rotation:** the camera orbits in every view by dragging an empty point (right button pans, wheel zooms; on touch one finger orbits, two pan and zoom).
- **Demo show:** trumpet and saxophone beside the band on a deck with drum riser, two truss rows on four towers, LED bars on the floor, amplifiers, monitors, PA and subwoofers, stairs and a flight case.

### Stairville bars and wind-up stand (13.11, 2026-11-28)

- **Definitions** from the manufacturer manuals (Thomann): `stairville/stage-quad-led-bundle-rgb-ww` (manual 406030/404465 V3; modes 2, 4, 5, 8, 10, 18 channels; category LED bar; beam 40 degrees; 1200 x 330 x 70 mm, 12.5 kg) and `stairville/led-bossfx-1-pro-bundle` (manual 424577 V6; modes 3, 5, 10, 28 channels; category effect; 8.8 kg). The BossFx beam angle is not published: 30 degrees. (Confirmed fixtures, Proposed attributes)
- **BossFx safety:** the laser, strobe LED, UV and automatic programme channels are marked for the blackout (see Blackout of channels without a dimmer).
- **3D models** (decided by the human: the BossFx only as a bar, without its tripod): `stairville-quad` (four flat spots under the bar) and `stairville-bossfx` (derby, flood, flood, derby, laser on top), chosen automatically for these definitions (shapes Proposed).
- **Several lights per fixture:** a model lists its lenses in `emitters` (materials `lens-1` to `lens-4`); each has its own color and beam, taken from the heads of the mode (neighbouring lights share a head when there are fewer). Modes of automatic programmes of color mixing fixtures show no light; a dimmer with strobe capabilities strobes. Derbies, laser and strobe LEDs: see Effects of the fixtures. (Proposed)
- **Adjustable height** (decided by the human): a property of the 3D model (`lift` in `models.json`, parts `riser1` and `riser2`), set with a 3D arrow on top of the selected object in steps of 10 cm; the show saves `height` in the stage object. It is not an option of the fixture editor (models cannot be created there). (Confirmed arrow, Proposed step)
- **Wind-up stand** (`windup-stand`, no brand in the name): 1.67 to 3.70 m, three sections, base of 128 cm.
- **Mounting** (decided by the human): "Mount on the stand" puts the selected fixture on the top of the nearest stand, which then carries it when moved, turned, raised or lowered. Bars (`hang` in the model) hang under a truss without being turned over. (Confirmed mounting, Proposed hanging of bars)
- **Demo show:** both bars patched on universe 2 (51 Quad at 101, 52 BossFx at 121), on two wind-up stands at the front, lit by the scene Front white.

### Limits of the live emulation, first part (2026-11-28)

The human chose the limits to solve with polls.

- **Blackout of channels without a dimmer** (confirmed by the human): a channel of a definition can have `blackout: true`; a closed grand master or the blackout set it to 0, while lower grand master levels leave it as it is (its value is not a brightness). It is a column of the fixture editor ("Stops it" or "Keeps it"). Used by the BossFx for laser, strobe LEDs, UV and operating mode; motors are left. (Proposed form)
- **Beams stopped by objects** (`stage-occlusion.ts`): one ray from each lens against the models, kept until the lens moves, at most 6 computed per frame; the cone ends there. (Proposed)
- **Frames and automatic quality** (`stage-frame-meter.ts`): the toolbar shows the frames really drawn; the quality "automatic", now the default, goes down after 3 seconds under 80 % of the target and up after 15 seconds at the target (120 for a level that was too heavy), without judging the first 3 seconds. (Proposed values)
- **Shadows** (the human asked to be able to turn them on or off): off by default; cast by the 4 brightest lights, which stay also at low quality. (Confirmed switch, Proposed rest)
- **Strobe:** the existing key of the live view (shown by default, can be turned off) applies to every strobe.

### Gobos and prisms (13.10.6, 2026-11-28)

- **Masks** (decided by the human): in the fixture editor every range with the function "gobo" takes a black and white mask, white being the lit part, saved inside the definition (`image` of the capability: PNG data URL of 128 x 128 in greys), so it travels with the fixture. (Confirmed)
- **Choosing:** an image picked with the internal file manager (`fixtures.readImage`, png, jpg, webp, gif or bmp up to 10 MB, with the permission of the patch), or a default mask (`gobo-presets.ts`): full circle, ring of 8 dots, swirl of 6 arms, wave, flower of 8 petals, leaning cross. They are the default gobos chosen by the human with a photo (the cyan one is the full circle; the magenta ring is the same shape as the amber one). (Confirmed gobos, Proposed drawings)
- **Prism:** ranges with the function "prism" take their facets (2 to 32, 3 without). The human asked that gobos be seen repeated by the prism as a pattern: up to 11 facets on one ring, from 12 on two rings (18: 12 outside, 6 inside, empty middle) (`shared/stage/prism-layout.ts`). (Confirmed pattern of 18, Proposed rest)
- **Rendering:** gobo and prism pattern are one texture projected by one spot light; in the haze every copy of the prism is a beam, with streaks from the mask. Gobo and prism turn with their rotation ranges, stay at their angle in indexing ranges (kind `index`, or "index" in the name) and shake in shaking ranges: the human asked for the prism shake with its frequency from slow to fast; a range shakes when its `shake` is set (key "Shake" of the fixture editor) or its name says so, as in many bundled definitions, from 1.5 to 9 shakes per second (reversed for "fast to slow"). The zoom is reversed when its range says it goes from wide to narrow. The human asked for no limit on the gobos projected, accepting less quality: gobos and prisms are not spot lights but one more pass over the surfaces adding up to 64 projectors, their pictures in one texture (`stage-projection.ts`), at every quality and with no lights of their own; objects do not stop this light. Compromise chosen by the human: with shadows on, the 4 strongest patterns (by dimmer, apart from the strobe) go instead to the shadow lights of three.js, so objects stop them; the others keep the projection through objects. Both are aimed the same way. (Confirmed compromise) At low quality the pictures are smaller and a prism shows one beam in three in the haze. A gobo without mask leaves the light open. (Proposed)
- **Generic gobo moving head** (`generic/gobo-moving-head`): bundled with the default masks, prisms of 5 and 18 facets, shaking ranges and a zoom of 6 to 24 degrees (12 channels); two of them in the demo show, on the scene Chorus red. Real fixtures of the library have no masks: their images are not available. (Proposed)

### Effects of the fixtures (13.10, second part, 2026-11-28)

- **Dimmer curve** (decided by the human: ready curves and drawn): `dimmerCurve` of a definition (`shared/fixtures/dimmer-curve.ts`): linear (not saved), square, inverse square, S, or drawn through 2 to 32 points. Set in the physical data of the fixture editor with the framework `CurveEditor`. It changes only the 3D stage, not the DMX output. (Proposed shapes)
- **Channel types added:** `laserRed`, `laserGreen`, `laserRotation`, `strobeWhite`, `strobeUv`; capability kind `program` for automatic and sound programmes. (Proposed)
- **Model parts:** an emitter of a model can be a `derby` (12 beams, one from each lens of its curved front, in a fan that the motor turns; the derby of the 3D model is the boxed one of the photo given by the human: curved front with six slots of two lenses and a U bracket), `laser` (18 thin red and green rays) or `led` (strobe LED, white or ultraviolet). (`shared/stage/effect-light.ts`, Proposed look)
- **Automatic programmes** show colors that change by themselves: the real patterns of the fixtures are not known. (Proposed)
- **Optics:** focus (sharp at the middle of its travel) and frost soften the edge of the beam, frost also widens it; the iris narrows it; a color macro with a color in its capabilities gives that color. (Proposed)

### Imported models (13.8, 2026-11-28)

Chosen by the human with polls.

- **Personal library** (requested by the human on 2026-11-28): the import, and the settings of a model, have the box "Also add to the library for all the projects" (unchecked at start); the library is `models/` in the user data folder with its `models.json` (`core/stage/model-library-files.ts`). Library models not in the show are listed as "Library"; placing one copies it into the show. (Confirmed)
- **Where:** in the show, in `models/` (`custom-<hex>.obj` and `.mtl`); the list is `stage.models` of `show.json` (name, unit, up axis, size as in the file). They travel with copies, exports and templates; the import from another show brings the ones its scenery uses. (Confirmed in the show, Proposed format)
- **Measures:** asked at the import with the resulting size, changeable later: unit m, cm or mm (the likely one proposed) and axis up Y or Z. The model stands on the floor with the middle of its footprint at the origin. (Confirmed asking)
- **Look:** the colors and opacity of its `.mtl` (the one named by the `.obj`, beside it); textures are not used; grey without. (Confirmed)
- **Use:** scenery only: placed, turned, duplicated, removed; not for fixtures nor for hanging. (Confirmed)
- **Limits and methods:** 30 MB for a file, 200 models; `stage.inspectModel`, `stage.importModel`, `stage.updateModel`, `stage.removeModel`, `stage.readModel` (`core/stage/custom-model-files.ts`). Removing a model takes its objects off the stage; its files stay in the folder, so that closing without saving loses nothing. These changes are not in the undo of the editor. (Proposed)
- **Demo show:** a lectern of two colors, in centimeters.

### Limits of the stage editor (13.12, 2026-11-28)

Chosen by the human with polls.

- **Categories** of the "Add" column closed at first; the opened ones stay open on this computer (`backshade.stageCategories`). (Confirmed)
- **Import from another show:** the 3D stage is a category with two items, the scenery and the placed fixtures (which need their fixtures and the scenery they hang on); a stage already there can be added to, replaced or skipped. (Confirmed import, Proposed parts)
- **Follow spot** also in the stage elements, as scenery without DMX. (Confirmed)
- **Hanging** also under the arms of truss joints and on towers: on a side, upright and facing out, or on top with "Mount on top" (which works for wind-up stands and towers). Models list `rails` and `tower`. (Confirmed places, Proposed positions)

### Stage editor (13.4 and 13.5, 2026-11-28)

- **Permission** (decided by the human): the operator profiles have their own "stage" section (hidden, read only, editable); profiles of older shows have it hidden until an administrator changes it. `stage.open` and `stage.get` need it shown, `stage.set` editable. (Confirmed)
- **Fixtures** (decided by the human): only the fixtures of the patch can be placed, each once; the model follows the fixture (see Model library) and can be changed. A fixture removed from the patch leaves the stage. (Confirmed from patch, Proposed models)
- **Handles and grid** (decided by the human): objects move only with the 3D handles, on a grid of 20 cm in real scale (the floor shows 20 cm squares with stronger lines every meter). Rotations in steps of 15 degrees. No numeric fields: the position is only shown. (Confirmed handles and 20 cm, Proposed 15 degrees)
- **Saving:** `show.json` section `stage` (`shared/stage/stage.ts`): objects with model, position in meters (origin at the bottom centre), rotation in degrees, patched fixture and truss they hang from. The editor sends the whole stage (`stage.set`), saved as an unsaved change; undo and redo (100 steps) live in the window; Ctrl+S saves the show. (Proposed)
- **Hanging:** the "Hang on the truss" key puts the fixture upside down under the nearest truss, on the grid along it; moving or turning the truss carries it along (so its position can leave the grid when the truss is turned); it can still be moved by itself, until taken off. Removing a truss leaves its fixtures where they are. (Proposed)
- **Selection:** press on an object, also inside the outline of open shapes such as trusses. Duplicate for scenery, remove (also with Delete). New objects go on the floor at the point the camera looks at, beside what is already there. (Proposed)

### Live emulation (13.3, 13.6 and 13.7, 2026-11-28)

- **Modes** (decided by the human): the toolbar has Setup (work light, grid, handles) and Live (dark venue, the fixtures follow the output, free camera, nothing can be moved). Live is open to read-only operators too. (Confirmed)
- **Strobe** (decided by the human): shown by default, with a key that turns it off (the fixture then stays lit). (Confirmed)
- **Values:** the window reads the frames really sent (`output.getFrame`, so grand master and blackout count) for the universes of the placed fixtures, at the chosen frame rate. `shared/stage/fixture-light.ts` turns the channels of a mode into light: dimmer (linear, definitions have no curve), shutter and strobe from the capabilities, additive emitters (their average over the cells of a bar), CMY, color wheel colors, hue, color temperature, 16-bit pan and tilt, zoom, pan and tilt speed. Gobos, prisms, focus and macros are not shown. (Proposed)
- **Definitions and models (13.3):** travel, beam angle and zoom range, lumens and color temperature from the physical data of the definition, usual values by category when missing (`shared/stage/light-profile.ts`); the models list their pivots and the lens the beam starts from. Pan and tilt at the middle of the travel point along the axis of the base. (Proposed)
- **Rendering:** the head travels at the speed of a real one (pan 240, tilt 180 degrees per second, slowed by the speed channel); beams are additive cones up to 14 m that end on the floor (they pass through objects, no shadows); light on the surfaces is given by a fixed pool of spot lights assigned to the brightest fixtures. (Proposed)
- **Performance:** haze (none, light, medium, heavy), quality (low: no light on surfaces; medium: 8 spot lights; high: 24 and full screen density), 15, 30 or 60 fps, beams and strobe on or off, saved on the computer. Defaults: medium haze and quality, 30 fps. (Proposed)
- **Demo show:** the PARs on the floor aim upwards.

### Video outputs in the 3D stage

Requested by the human on 2026-11-23: the 3D stage also emulates the video outputs, so the whole show can be pre-programmed. It includes (Phase 13.9):

- screens and LED walls showing the real program output of the linked video output as a live texture;
- virtual projectors with lens and position, projecting on the stage surfaces and models (dropped on 2026-11-28, see below);
- the preview of the videomapping (warp, masks, edge blending) on the 3D surfaces (dropped on 2026-11-28, see below).

Status: Confirmed (2026-11-23).

Decided by the human on 2026-11-28, to be built after Phase 14:

- **Screens and LED walls:** at the insertion the number of modules across and up is asked; they are drawn as one object, without much detail (what matters is the picture on them), with a curvature besides position and rotation.
- **Look:** projection screens white, LED walls light grey.
- **Pictures:** in the live view the real program of the linked video output; in setup a test pattern to place them.

### Screens and LED walls (13.9.1, 2026-11-28)

Chosen by the human with polls: the module size is chosen when adding (50 x 50 cm to start); a screen shows the whole program or an area of an output; the curve is given in degrees of arc; screens hang on trusses and tower sides or stand on the floor.

- **Objects:** models "led-wall" and "projection-screen" (category "Screens and LED walls" of the library) without files: the stage object has `screen` (`shared/stage/screen.ts`): modules across and up, module size, curve (-180 to 180 degrees, above 0 concave towards the audience), video output and area. New LED walls are 8 x 4 modules of 50 cm, projection screens 4 x 2 of 1 m. The origin is the middle of the bottom edge; the body is plain, without module seams (`stage-screen-mesh.ts`). They hang by their top, like bars of lights. (Confirmed choices, Proposed rest)
- **Pictures** (`stage-screens.ts`): setting up, a test card with number, size and output. In the live view a screen shows the program of its video output without videomapping: layers with their transitions and timeline clips (`video.getOnAir`, read 10 times a second, also for outputs that are off), played out of sight in the stage window with the proportions of the output (of its display when fullscreen) and drawn 15 times a second on a texture of up to 512 pixels that gives its own light (lighter, decided by the human on 2026-11-28: on the development PC the demo went from 17 to 28 frames a second). Without output the screen stays white (projection) or light grey (LED). The pixels of a screen are those of the output and area: no pixel size is asked. A projection screen has a fabric: cloth, or tulle (partly clear, with a thin frame). (Confirmed clean program and tulle, Proposed rest)
- **Shared video clock** (2026-11-28): the engine notes when the source of each layer is put on (`since` of the message); videos and animated texts start from it in every copy, and videos are nudged (playback speed up to 8 %) or moved (beyond 0.4 s) every 500 ms (`renderer/video/video-clock.ts`). Measured on the development PC: output and stage within 45 ms. (Proposed)
- **Area:** the editor of the pixel mapping areas. Importing the stage brings the outputs its screens show.
- **Demo show:** a curved LED wall hung upstage showing a part of the stage screen, and a tulle on one side lit by a video projector behind it, fed by the output "Rear screen".

### No projection and no videomapping in the 3D stage (decided by the human on 2026-11-28)

It replaces the virtual projectors (13.9.2), the exact copy with videomapping and the 3D mapping (14.4), built the same day and removed (commits 892b79c and 6a646b4 keep them): it makes the 3D rendering much lighter.

- the video projector is only an object of the scene (model "projector" of the stage elements, `videoProjector` in `scripts/models/gear.mts`): placed, hung and mounted like any other, without lens, light or output;
- a projection screen works like a screen (since replaced: it shows the projectors associated with it, see below);
- videomapping exists only in the real world: the 3D stage shows the clean program of the output (since replaced for projection screens, see below).

Status: Confirmed.

## Videomapping

Requested by the human on 2026-11-23 (Phase 14). Supported features:

- 2D warp on the output: corner pin, mesh warp, masks, input crop;
- edge blending between overlapping projectors;
- 3D mapping on the stage models with virtual projectors calibrated on the real ones (dropped on 2026-11-28: videomapping is only in the real world);
- pixel mapping of the video on LED walls and LED matrices.

Technical choices:

- rendering with plain WebGL 2 in the output windows (`renderer/video/mapping-*.ts`), without libraries: it replaces the first idea of three.js, which only a perspective square does not need (Proposed);
- mapping settings and presets saved in `show.json`.

Status: Confirmed (features), Proposed (technical choices).

### Surfaces and corner pin (14.1, 14.2.1, 14.2.4, 2026-11-28)

Chosen by the human with polls: surfaces show the program or one layer; the editor is in the Video section; this block first, then warp mesh, masks, edge blending, presets and pixel mapping one at a time.

- **Data:** `surfaces` of a video output (`shared/video/mapping.ts`): name, source (`program` or a layer index), four corners in parts of the output (they may go half its size outside), crop in parts of the picture; up to 16. Without surfaces the output shows its program as before. (Confirmed sources, Proposed rest)
- **Rendering:** the composition keeps playing out of sight; every frame its videos, images, text gobos and timers are drawn on each surface with a perspective transform, in layer order and with their opacity, so transitions are unchanged. Folded shapes are not drawn. (Proposed)
- **Editor** (`renderer/sections/video/mapping-dialog.ts`, key "Mapping" of the Video section, editors of the section): numbered handles dragged with mouse, pen or finger, arrows for 1 pixel (10 with Shift), source and crop fields, reset, remove; changes go to the output at once, Cancel restores. (Confirmed place, Proposed rest)
- **Test image:** grid, diagonals, circle, number, surface and output name in a color per surface; on while the editor is open if chosen (`video.setTestPattern`, not saved). (Proposed)
- **Mesh warp** (14.2.2): an optional grid of 2 to 9 points a side for each surface, in parts of the surface before the corners (so corner pin still works over it); smooth curves (Catmull-Rom, the same as joined cubic bezier pieces) pass through the points, a regular grid changes nothing; drawn in 48 x 48 pieces. In the editor "Curved grid" adds a grid of 4 x 4, "Move" chooses corners or grid points, changing the number of points keeps the shape, "Reset grid" flattens it. (Confirmed curved grid, Proposed rest)
- **Masks** (14.2.3, chosen by the human with polls: over the whole output, with curve handles): `masks` of a video output (`shared/video/mask.ts`): closed cubic bezier shapes of 3 to 64 points with in and out handles, smooth points keeping them in line; a mask hides its inside, an inverted one shows only its inside (several inverted ones together, then the others are cut out); soft edge up to 20 % of the width; each can be turned off; up to 16. New ones are rectangles or ellipses; "Add point" splits the curve after the chosen point without changing its shape. They are a canvas over the picture (`renderer/video/mask-layer.ts`), over test images too and also without surfaces. The editor chooses "Surfaces" or "Masks"; curve handles are shown for the chosen point. (Confirmed place and handles, Proposed rest)
- **Edge blending** (14.3, 2026-11-28): `blend` of a video output (`shared/video/blend.ts`): for each side the width of the zone (up to half the output), the curve (1 straight, to 4) and the gamma of the projector (1 to 3), and one black level compensation (up to 20 %) lightening the black outside the zones. The signal is the curve of the light raised to 1 / gamma, so two facing zones with the same values add up to the whole. It is a canvas of 960 x 540 stretched over the picture and the masks (`renderer/video/blend-layer.ts`), over test images too. Third tab of the mapping editor. Each output is set on its own: the projectors are not linked. (Proposed)
- **Presets** (14.7, 2026-11-28; chosen by the human with polls: one output per preset, recalled by scenes and by a mapping track, with a morph time): `presets` of a video output (`shared/video/mapping-preset.ts`): name, morph time (0 to 60 s, one for each preset), surfaces, masks and blending; up to 32. A recall belongs to the running session and does not change the show; editing the mapping makes what is shown the mapping of the show (`video.setMapping`, which replaced the three separate methods). The output window moves from the mapping shown to the new one, slow at the start and end: surfaces and masks with the same identifier move, grids of different sizes are brought to the same number of points, masks with a different number of points and new or missing shapes change at once. Fourth tab of the mapping editor: presets are saved at once, Cancel does not undo them. Scenes choose a preset for each output (`mapping` of the scene), so cues, chasers and grid keys recall it; turning the scene off leaves it. Timeline: track kind "mapping" with an output, clips recall a preset at their start while playing, like mixer tracks. Importing a scene imports its outputs with their presets. (Confirmed choices, Proposed rest)
- **Snap and zoom** (14.6, 2026-11-28; chosen by the human with polls: both kinds of snap, zoom with gestures and keys): dragged corners, grid points and mask points catch, within 8 screen pixels, the edges and middle of the output and the other points, each axis on its own, with a dashed line through what is caught; curve handles never snap; arrow keys stay at one pixel. A grid snap with a step of 10 to 160 output pixels, drawn on the picture, holds points that catch nothing else. Defaults: edges and points on, grid off, 40 px; kept per device (`backshade.mappingSnap`). Zoom up to 4 times: wheel around the pointer, two fingers, keys "Zoom -", "Zoom +" and "Fit", dragging the picture moves it; the picture grows in the layout, so handles keep their size. (Confirmed choices, Proposed rest)
- **Pixel mapping** (14.5, 2026-11-28; chosen by the human with polls: an effect of the matrices, from a video output, also when it is off): matrix effect "video" (`video`: output, layer or whole program, area of the picture), so it is set live, recorded in scenes and follows fades, masters and blackout like the other effects; pixel order and universes are those of the matrix. The program is sampled before the videomapping, stretched from the area to the matrix, black while nothing comes. The engine asks only the areas of the effects being drawn (`core/matrix/video-samples.ts`, dropped after 1 s) and the output window samples them every 33 ms (`renderer/video/pixel-sampler.ts`), sending the pixels back over IPC; an output that is off gets a window that is never shown, kept until the show is closed so its videos go on. The area is chosen over the program with two corners and a middle handle, with the zoom and snap of the mapping editor. An LED wall fed by a video processor uses a mapping surface of a video output instead. Importing a scene imports the output its video effects sample. (Confirmed choices, Proposed rest)
- **Quit** (2026-11-28, confirmed by the human): on Linux and Windows closing the main window quits the application, closing video outputs and hidden windows; before, the hidden audio window kept it running unseen. macOS keeps its usual behaviour.
- **Demo show:** the scene "Video wall" plays a video on the stage screen and shows it on the LED wall.
- **Demo show:** two presets on the stage screen, recalled by the scenes "Warm open" and "Chorus red" and by a mapping track of the timeline.
- **Demo show:** the stage screen has a main surface, a bent side panel showing the first layer, a rounded mask at the bottom and a narrow blending zone on its right side.

### Rear projection (14.8, 2026-11-28)

Requested by the human: a projector can stand behind the screen, opposite the audience, and project mirrored, on the surfaces that allow it. Mirroring is an option of the video output (chosen with a poll); in the 3D stage there is nothing to simulate beyond the tulle.

- **Output:** `mirror` of a video output (output dialog, "Mirrored (rear projection)"): the pictures of the surfaces, the program without surfaces and the test image are mirrored within their shapes; corners, grids, masks and blending stay where they are put. The pixel mapping samples the program unmirrored, and the 3D screens show it unmirrored. (Confirmed option, Proposed rest)
- **Turned by 180 degrees:** `rotate` of a video output (output dialog), applied like the mirroring, within the shapes; with both the picture is flipped upside down. (Proposed)
- **Projectors feed the projection screens** (14.9, 2026-11-28, decided by the human, replacing the first idea of associating the screen with an output): the stage object of a video projector has `projector` (`shared/stage/projector.ts`): image shape (16:9, 16:10, 4:3), video output, projection screen and rectangle of the screen. A projection screen has no output of its own and shows up to 4 projectors; without a screen the output is real but not drawn. The rectangle keeps the shape of the image (the largest one in the middle until chosen, so several projectors overlap), chosen in a dialog like the areas. LED walls keep their own output and area with the clean program. (Confirmed)
- **Screen picture** (`screen-light.ts`): the whole output of each projector as it goes out, with mapping, masks, edge blending and test image, fitted with black bars, added over the fabric as light: black adds nothing (a tulle stays clear there) and the projectors are summed in linear light, so edge blending adds up. Where the projector stands flips the picture as in reality (behind: mirrored; upside down: turned), so the mirroring and turning of the output cancel it out. (Confirmed mapping on the screens and transparent black, Proposed rest)
- **Question on position changes** (`projector-watch.ts`, `projector-side.ts`): when a projector passes behind its screen or in front of it, or turns upside down or upright, the stage editor asks about its output: only what differs from the output now, already ticked as needed; "Leave as it is" keeps it. Asked also when screen or output are chosen, never when the show opens, in the live view or without the right to edit the stage; applying needs the right to edit video. (Confirmed behaviour, Proposed rest)
- **Beams** (`stage-cones.ts`, key "Projection cones" of the stage, kept per device; requested by the human): only a guide to place the projectors, so one static yellow pyramid each, from the lens to the rectangle, the same setting up and live, without the colours of the video or haze, to spare the graphics card (decided by the human, replacing beams like those of the fixtures); the rays that meet an object are drawn red up to it, computed only when the stage changes. (Confirmed plain yellow beam, Proposed red rays)
- **Demo show:** the output "Rear screen" is mirrored; the scene "Video wall" plays a video on it; the projector behind the tulle projects it.

## Project contexts and networked clients

Decided by the human with polls on 2026-11-29 (Phase 20), after weighing again the projects, the roles and the work on several machines. It replaces "Core and clients" and "Multi-device" below, the administrators and access per section of "Show operators", and the video in the 3D stage.

- **No core:** every client is an Electron instance that keeps its own project, its own hardware and its own media. The engine stays in `src/core`, free of Electron, inside the application; the core alone, the show threads and the master and node sessions are removed, keeping what is still needed (edit locks, remote clients, detachable windows, the versioned copy of files, the network clock). (Confirmed)
- **Operators:** a project has one or more operators with a name, which identifies them on the network, and a 4 digit PIN, all with the same permissions on that project, managing the operators included. Names are unique in a project (letter case ignored) and so are PINs, since one enters with the PIN alone. Remote clients enter with an operator of their own, per tab; the windows of the computer share one. The same operator may be in several clients at once. (Confirmed)
- **Remote clients and the computer** (decided by the human on 2026-11-29): from a browser one manages projects (new, open, import, close, as from the computer) and the media of the computer, also sending files from the device; of the settings, the patch, not the hardware of the computer (made precise by the human on 2026-11-29). Without a project open there are no operators: one remote client at a time manages the computer, the others are blocked until it leaves or a project is opened; with a project open each tab enters with the PIN of an operator. (Confirmed)
- **Contexts of a project**, chosen with checkboxes when it is created and changed later in the project settings (a context taken away hides its sections but keeps its data): Lights, Audio, Video, Gobo and Direction, combinable (one computer can do everything); Redundancy, chosen alone. Older shows open as Lights, Audio and Video (their timelines stay saved, used only if Direction is added). In the interface "show" becomes "project". (Confirmed)
- **Lights:** patch, fixtures, matrices, basic console, groups, light hardware and the 3D stage, now lights only: LED walls show their colored test image, projection screens stay white, video projectors are scenery without light cones; their links to the video outputs and previews are removed. (Confirmed)
- **Audio:** audio section, external mixers and audio hardware; a device set for an output and not present falls back to the default device of the computer. (Confirmed)
- **Video:** video section and video hardware, no 3D stage; a managed multiview window with the previews of the video outputs, on this screen or another. Pixel mapping from a video output only in projects that are both Lights and Video. (Confirmed)
- **Scenes follow the contexts** (decided by the human on 2026-11-29): a scene holds the parts of the contexts active in its project: lights only in a Lights project; with Audio, Video and mixers also the playlist item, the video presets sent to the outputs and the mixer scene. Between different clients the Direction combines them; the mapping track of the timeline goes away with the mapping presets. (Confirmed)
- **Pixel mapping** from a video output only on the same computer, in Lights and Video projects; an LED wall on another computer is fed by a mapping surface of the Video client through its processor. Pixel mapping from an image stays in Lights. (Confirmed)
- **Kinds of video output** (decided by the human on 2026-11-29): projector, screen (monitor, TV), LED wall (through its processor) and virtual (a resolution and no screen: it takes presets, is seen in the multiview and feeds the pixel mapping of the matrices). Every kind can be mirrored and turned by 180 degrees. (Confirmed)
- **Video mapping of a projector** (decided by the human on 2026-11-29, replacing the surfaces): it is the fixed calibration of the projector, never changed during the show. The output is mapped by a polygonal grid that starts as a rectangle; vertices can be added, corners rounded, and the inner points of the grid moved; the whole picture is warped to fill the shape, seen live while the points are moved. Masks and edge blending stay. No mapping presets any more (those of older projects are removed, with the mapping track of the timeline). Test image, snap and zoom in the editor stay. Changing a projector to another kind keeps its mapping saved but unused until it is a projector again. Older outputs become projectors when they have surfaces, masks or blending, screens otherwise; their first surface becomes the grid (Proposed). (Confirmed)
- **Video switcher of the Video client** (decided by the human on 2026-11-29): presets are contents made of layers of sources; the switcher decides where each preset goes: to which output, real or virtual. Every output has its live picture (program) and the next preset (preview); a transition takes the preview to air: cut, crossfade, through black or a color, wipe and slide with a direction, with a duration, by key or by a manual T-bar lever (also from MIDI). Sources: images, videos, video inputs (cameras, capture cards), solid color, timers, countdowns and stopwatches, and text gobos only when the same project is both Video and Gobo. Each source in a layer can be placed with handles on the preview (position, size, rotation, fit), cropped, and adjusted (opacity, brightness, contrast, saturation, chroma key). The word of the external product the human took as a model is never written in the project. (Confirmed)
- **Gobo client** (decided by the human on 2026-11-29): a context of its own, combinable with the others, that only handles text gobos on one or more video outputs: texts changed live, screens with timers, countdowns and stopwatches, and a reduced switcher (presets and transitions). (Confirmed context and content, Proposed the reduced switcher as presets and transitions)
- **Grid** in every context, offering the commands of the active contexts. **MIDI controllers** in every client; **timecode** in Direction. (Confirmed)
- **Direction:** the timeline lives only here. It lists the clients on the network and associates the chosen ones, or imports their definition files to program offline; a definition belongs to its project by unique id, so after the preprogramming a client on the network with that project is associated by itself, and by hand when ambiguous; definitions without a client on the network are shown by an indicator. It opens, closes, starts and stops the projects of the clients and sends the commands of the timeline at instants of a common network clock (the clock and latency measures already made); a client that loses the Direction goes on with what it does. Only one Direction per network: a second one is refused, except its redundancy taking over. (Confirmed)
- **When the definitions are built** (decided by the human on 2026-11-29): 21.5, 22.3, 23.7 and 24.4 are done together at the start of Phase 25, with one format designed for the Direction that reads it. (Confirmed)
- **Project files in BSON (25.0, 2026-11-29, decided by the human with polls):** the data files of a project are BSON with an extension of their own, in place of JSON, and the definitions will be too. The encoder and decoder are ours, without a library (`shared/bson/bson.ts`, checked against the vectors of the BSON specification): documents, arrays, texts, numbers (int32, int64 for the other safe integers, double), booleans, null and binary data; undefined is left out of a document and is null in an array; the decoder checks every length and refuses damaged data. `core/storage/project-file.ts`: extension `.bsd` (Backshade data); `show.bsd`, `template.bsd`, the copies of `history/` and `autosave/`; a project or template still in JSON (`show.json`, `template.json`) is read as it is and its `.bsd` replaces it at the first save (the JSON copies in `history/` are kept until pruned). Files of the application (settings, hardware maps, recent projects, fixture definitions, models) and the network messages stay JSON. The bundled templates stay JSON in the repository, to be edited by hand. `.bshow` and `.btemplate` are the archives. About half the size of the JSON one (demo show 94 KB to 46 KB). (Confirmed BSON for the project and no library, Proposed `.bsd`)
- **Definitions:** scenes, chasers, cues and everything the Direction needs to program the timeline (playlist items with their durations, video presets and outputs), given live to the associated Direction and exported to a file. (Confirmed content, Proposed: no media and an extension of its own)
- **Definitions, implementation (25.1.1, 2026-11-29):** `shared/definitions/definitions.ts`: `ProjectDefinitions` (format version 1; `project` with the unique id, name and contexts; `lights`: scenes with slot, name and fades, chasers with slot, name, number of steps and bpm, cues with number, scene and note, groups; `audio`: playlist items with name, file name, duration and loop, mixers with model and range of scene numbers; `video`: surfaces in cm, outputs with kind and surface, presets with surface, timers with mode, text gobos) built by `buildDefinitions` from the project, only the parts of its contexts (Video and Gobo give `video`; Gobo alone only its simple screens, with their presets). Never stored: `definitions.get` builds them when asked and `definitions.changed` tells that they may have changed (one event for a series of changes, 250 ms). `definitions.export` writes a file `.bdefs` (BSON with the same encoder as the project) from the "Export definitions" key of the current project panel, `definitions.read` reads and checks one (invalid items dropped, null for a newer format). The duration of an item is from its start to its end or the end of its file; the length of the file is `length` of an audio item, measured by the interface (`renderer/audio/audio-lengths.ts`, the main window of the application, when a project opens and whenever the playlist changes) and saved with `audio.setLengths`, so that a project not yet measured is changed once; null until measured. No media, no levels, no layers. EFX will be added with Phase 17. (Confirmed content and measure by the interface, Proposed `.bdefs` and the fields)
- **Direction channel, client side (25.2.1, 2026-11-29, decided by the human: a channel of its own, and the client shows that it is directed):** `shared/direction/direction.ts` (path `/api/direction`, JSON texts) and `core/direction/direction-link.ts`. The Direction connects with a WebSocket to the web server of the client (the global WebSocket of Node, no dependency); the server accepts it only without an Origin (a page of a browser always has one) and for its own Host. The Direction sends `hello` (its id and name, and the PIN of an operator of the open project) within 5 s; the client answers `welcome` (id, name and contexts of its project) and then `definitions`, again at every change of what they are made of, or `refused` with a reason (wrong PIN, locked by the same protection as the PINs of the remote clients, busy, no project, bad message). One Direction at a time: another one is refused as busy, the same one connecting again takes its place; the link closes when the project is closed or another is opened. The announcement on the network (UDP) now tells the project (id, name, contexts) and `direction` (the project covers Direction), in place of the name of the show. Method `direction.getLink`, event `direction.linkChanged`; the top bar shows "Directed by <name>" in every client, remote ones included. Messages from the Direction after `hello` close the channel until the commands of 25.4 exist. (Confirmed channel and indicator, Proposed path, timeout, messages)
- **Direction side, implementation (25.2.2, 2026-11-29):** the project of a Direction keeps `direction` in `show.bsd` (`shared/direction/direction-clients.ts`: up to 32 directed projects, each with the unique id of its project, name, contexts, its definitions as last known and the place of its client: name, address and port), so it can program offline. `core/direction/directed-projects.ts` (service `direction-service.ts`): while the open project is a Direction it searches the network every 5 s (instances that have a project open and are not Directions); `direction.associate` enters a client with the PIN of one of its operators (`DirectionClient`, WebSocket on the channel of the client, 5 s to answer) and directs its project, a new one or the one of the same id; every definitions message of a linked client replaces the stored ones (the project becomes unsaved); a link that falls is tried again at the next search; a project with its PIN known is linked by itself when exactly one instance of it is on the network (or the one chosen before when there are several, which the operator then chooses from the list); `direction.dissociate` keeps the definitions, `direction.remove` takes the project away, `direction.importDefinitions` reads a .bdefs file for a project not yet linked (definitions of the same id replace the old ones). The PIN is kept on this computer in `direction-pins.json` of the user data folder, by Direction and project, never in the project (Proposed). The interface is the "Clients" dialog of the Timeline section: projects directed with the state of the link (linked, linking, refused with the reason, found, several found, not on the network), the marks for definitions without a client on the network or not linked, the instances found with the key Direct, Search and Import definitions; it updates on `direction.clientsChanged`. (Confirmed association by project id, by hand when ambiguous, indicator; Proposed the rest)
- **Timeline of a Direction (25.3, 2026-11-29):** the timeline section belongs to the Direction context only (already so); the timelines of older shows stay in their projects and show when the project gets the Direction context. A track has `client` (`Track.client`, empty for a track of this project): the unique id of the directed project it directs, set in the track dialog (a "Client" choice, shown when the Direction directs at least one project; a folder has none). Its clips choose among what the client told in its definitions: scenes and chasers of a light track, playlist items of an audio track (new source `{ kind: 'item', item }`, which takes the length of the item; no offset nor volume, they belong to the item), presets of its surface for a video track, the mixer and its scene numbers for a mixer track, the groups and scenes as targets of an automation track (the masters are always the same). The names of what a clip plays come from the definitions of every directed project (identifiers are unique); the header of a track tells the client first, then what it uses there. The timeline player plays only the tracks with no client (`TimelinePlayer.current`), so a project that is Direction and also Lights, Audio or Video plays its own tracks as before; the tracks of the clients are sent to them with 25.4. (Proposed)
- **Commands to the clients (25.4, 2026-12-09, decided by the human):** the Direction measures the latency and the clock difference of every linked client with a ping every 2 s (`ClockEstimate`, three quick pings at the start) and sends each command with its instant on the common clock; the link turns it into the clock of the client (`at + offset`), so the network delay does not matter as long as the message arrives before the instant (otherwise it runs at once). Messages on the channel after `hello`: `ping`/`pong` (four instants as in NTP), `commands { at, commands[] }`, `cancel`. A command is a call of an engine method from the whitelist `DIRECTED_METHODS` (scenes and chasers `memories.setActive/setLevel`, `cues.go/back/release`, `audio.play/stop/pause/next/previous`, `video.setPreview/take/setBar`, `console.setGroupLevel`, `mixers.recall`), run on the router of the client as internal; nothing that edits the project is allowed, and instants more than 60 s ahead or more than 512 waiting are ignored. `direction.send` (project, method, params, delay) is the manual way. The client tracks of a timeline are played by `RemoteClips` (core/timeline/remote-clips.ts): one second ahead of the playhead it sends the starts and ends of the clips that fall in the window (scene on/off, item `audio.play`, video preset `setPreview` + `take` with the fades, mixer `recall`); play and jump send the clips under the playhead at once; pause, stop, locate and loop make the clients forget what was waiting (`cancel`) and release what is on air. If the Direction falls, the clips not sent yet do not start (clips are sent one by one, not preloaded). A client has no timeline of its own: losing the Direction it goes on by hand with its operator, and the top bar says "Direction lost: name" (after a 3 s grace, so the brief link made to associate a client is not told); the Direction says "Client lost: name" until the client is linked again. A silent client (7 s without a pong) is taken as lost. Not done yet (25.4.1): open and close projects, fades of light clips, automation tracks of clients, buttons to send commands by hand. (Proposed)
- **One Direction per network (25.5, 2026-12-09, decided by the human):** the second Direction does not direct. Every instance answers the discovery with `directing` (true while at least one client is linked to it); a Direction that is not directing and finds another that is does not link clients nor associate (`other-direction` error) and the Clients dialog says who is directing. Two Directions starting together are sorted by the clients, which refuse the second as busy. When the first stops directing, the other links by itself. The redundancy that takes over comes with Phase 26. (Proposed)
- **Redundancy client (26.1, 2026-12-09):** the Redundancy context is now available and is chosen alone (`aloneContexts`: choosing it clears the others in the dialog and the engine, choosing another clears it); it has its own section (`redundancy`, `RedundancySection`) listing the client it follows, the state of the link and the instances found on the network, with Follow (PIN of an operator of the client), Leave and Search. The project keeps the client it follows in `redundancy.target` of show.bsd (`ShowRedundancy`: project id, name, contexts, last place), the PIN only on this computer (the same file as the PINs of a Direction). The redundancy connects to the web server of the client on its own path `/api/redundancy` with the same messages as the channel of a Direction (`hello`, `welcome` or `refused`, `ping`/`pong`; `DirectionClient` takes the path as a parameter); a client keeps up to 4 redundancies in the order they linked (`RedundancyLinks`, `redundancy.getLinks`, event `redundancy.linksChanged`; that order is the order of takeover, no way to reorder yet) and refuses the link when it is itself a redundancy. A Direction ignores the redundancy projects it finds and a redundancy project refuses Directions. Redundancy looks for its client every 5 s and links by itself when the PIN is known and the client is one only (or the one chosen before). The hardware map per machine was already there. Missing: a client does not show its redundancies in the interface yet; 26.2 syncs project, media and live state. Decisions of 2026-12-09 for the rest of the phase: the takeover is automatic after a short silence of the client, project, media and live state are all kept in sync with the outputs off, and the client coming back becomes the redundancy. (Proposed)
- **Redundancy sync (26.2, 2026-12-09, decided by the human):** the redundancy keeps a versioned copy of the project of the client and receives its live state as pictures on the channel. Copy: the client sends a `files` notice with a ticket when a redundancy links, at every save (`ShowSession.onSaved`) and every 15 s (media can change without a save); the redundancy asks `GET /api/redundancy-files/manifest` and `.../file?name=` (HTTP ranges, header `x-redundancy-ticket`, only while the link lives) and brings `Documents/Backshade/Sessions/<project id>/` up to date with `updateCopy` (the versioned copy of 15.8 reused: hashes, `.part` files, replaced files in `history/<date>`, last 10 kept). Only the saved project is copied, unsaved changes are not. Live: every second the client sends `{type:'live', snapshot}` (`collectLive`, the picture of 19.1 that was kept; a few KB per patched universe); the redundancy keeps the last one with the instant it came and its age (`RedundancyManager.live()`), to apply at the takeover (26.3) with `restoreLive`. Honest limit: the redundancy has one engine and one open project, so the takeover opens the copy and restores the picture (a few seconds to load), not an instantaneous switch from a second engine running in parallel; reaching a zero-gap switch would need the copy loaded in a second engine, left for a later decision. The section shows the copy and live state. (Proposed)
- **Takeover without a break (26.3, 2026-12-09, decided by the human, who chose the complex way over the one with a few seconds of load):** the redundancy keeps a second engine (`createEngine` again, headless, its own router, bus and session) with the copy of the project of the client open and in standby: it follows the live state (`restoreLive` with the age of the picture, every second) and drives nothing. Plan: (1) the engine takes the hardware as a parameter instead of the global `hardware()` and has a standby mode (output engine disabled, mixer sender, sound and video windows off); (2) when the client is silent for a few seconds, the standby engine gets the real hardware and the outputs on, and what is tied to the engine of the machine (IPC to the windows, web server and remote clients, discovery, links of Direction and redundancy) moves to it, the windows reload as if a project opened; the Direction sees its client lost and finds an instance with the same project id, linking again by itself with the known PIN; (3) the client coming back finds the other instance already directing its project and becomes its redundancy; (4) with several redundancies the next one in order takes over if the first is lost. Known cost: opening the audio devices and the video windows at the takeover is not instantaneous; to be measured on real computers. (Proposed)
- **Standby engine (26.3.1, 2026-12-09):** `createEngine(name, followLocales, { hardware, standby })`: the hardware is a parameter (the machine's when missing; `NO_HARDWARE` is exported) and is passed to the output service (USB DMX), the audio playback and the video engine (windows); `standby` creates the output engine silenced (`OutputRuntime.silence(on)` lets it send again at the takeover, whatever `outputEnabled` of the workstation says) and the mixers unreachable (`mixers.setHardware(() => false)`). `StandbyEngine` (core/redundancy/standby-engine.ts) holds this engine for a redundancy: `ensure(folder, savedAt)` opens the copy (again when the client saved a newer version), `follow(snapshot, age)` puts the live picture back with `restoreLive` (every picture that comes, latency counted as age). The manager runs it once the copy is ready. Checked: the standby engine mirrors the scene and its level of the client, with the output disabled. (Proposed)
- **Redundancy:** a dormant client associated to a client of the network, with the PIN of one of its operators; more than one, in order. It keeps the project, the media (versioned copy) and the live state in sync with its outputs off, so it takes over at once when the client stops, and tells the Direction. The client coming back becomes the redundancy. The Direction can have its redundancy, which takes back the connections of the clients. (Confirmed)
- **Hardware map:** the project uses logical outputs (universes, video outputs, audio buses, mixers); each machine keeps its own map from those to its devices (USB interface, Art-Net network, screen, audio device), so the same project runs on the client and on its redundancy; what is missing is told. (Confirmed)
- **Remote client** (browser): an operator of its own, the same controls, no 3D stage, no video preview, no hardware, one window. (Confirmed)
- **Removal (20.1, 2026-11-29):** gone are the core alone (`core/main.ts`, its environment and `start:core`), the show threads (`core/threads/`, `show.list`, the open shows panel, `show.restarted`), the master and node sessions (`core/session/`, `core/replica/`, `shared/session/`, the session service, the session and machines panels and keys, the output alerts, the copy progress, the machine outputs of the I/O section, the `session.*` and `hardware.*` methods and their texts and errors) and the settings of nodes and masters (`sessionOutputs`, `videoDisplays`, `audioDevices`, `masterHeld`). The router has no forwarder, watcher or runner any more and `RequestContext` no node. Kept for Phases 25 and 26: `core/network/clock.ts`, `machine.ts`, `show-files-sync.ts` (with `shared/network/copy-problem.ts`) and `discovery.ts`, `core/live/live-parts.ts` with `shared/live/live-snapshot.ts`, `ShowSession.resume` and `adopt`, and the hooks of the engines for the outputs of a machine (universe filter, bus routes, video outputs shown). The engine stays in `src/core`, free of Electron. The start page has actions and this computer on the left and the open show on the right, until 20.4. (Proposed)
- **Operators, implementation (20.2, 2026-11-29):** `ShowOperator` is id, name and PIN hash (older `admin` and `access` are dropped when read). The operator service keeps who entered per client (`local` for the windows of the computer, the connection key for each remote tab), with the PIN hash it entered with; changing operators puts out the clients whose operator is gone or has another PIN, a remote tab that closes forgets its own. `operators.changed` has no state any more: each client asks `operators.getState`. Rules of the methods: `free`, `play`, `edit` (with the sections, for the contexts) and `operator` (replaces `admin`); the guard asks only for an entered operator. Wrong PINs: on the computer 5 lock the keypad 30 s, from the network `PinLock` per address (5 lock the address 5 minutes, 30 every address). `show.create` takes `operator` (was `admin`); errors `name-in-use`, `last-operator` (was `last-admin`), `computer-busy`. The import from another show asks the PIN of any of its operators. The administrator dialog and fields became `FirstOperatorDialog` and `FirstOperatorFields`; the operator dialog has only name and PIN. (Proposed)
- **Remote clients, implementation (20.2):** no login page and no cookie: a page of the same origin opens the WebSocket, and each connection is a client with its own operator; the PIN is typed in the same keypad as on the computer and the operator key works in a browser. Without a show open, `remote.claim` gives the computer to the first remote client that asks, until it disconnects; the others see a waiting screen (`remote/busy-screen.ts`) and get `computer-busy` for everything but a few reading methods; a show closed asks again. Media and uploads are served only to addresses with a tab connected; an upload ticket is given by the engine to an allowed client. `remote-auth.ts` and `remote-entry.ts` are gone. (Proposed)
- **Recent shows** (restored on 2026-11-29 at the human's request): their removal in 19.2 belonged to the core and is undone; start page and import from another show have them again, as described in "Start page" and "Shows: implementation". (Confirmed)
- **Contexts, implementation (20.3, 2026-11-29):** `shared/show/contexts.ts` holds them, the sections of each (console, patch, matrices, 3D stage: lights; audio; video; timeline: direction; I/O: lights or audio; media: lights, audio or video; grid: always) and the contexts already working (`AVAILABLE_CONTEXTS`: lights, audio, video, direction; gobo and redundancy are shown disabled until Phases 24 and 26, decided by the human). `contexts` is in `show.json` and in `ShowSummary`; `show.create` takes them, `show.setContexts` changes them (`no-context` when none is available). Templates declare theirs in their `show.json` (the empty one none, so the new show dialog asks for at least one; the demo lights, audio, video and direction; a missing field means lights, audio and video). The interface hides sections, I/O panels and the blackout key; the engine sends no light without `lights` and opens no video window without `video` (`ShowSession.covers`, content part `contexts`); the engine does not refuse the methods of a hidden section (Proposed). Grid commands and scenes by context come with 20.7. (Confirmed choices, Proposed rest)
- **"Project" in the interface (20.4, 2026-11-29):** every text of the interface and the bundled template names say project ("progetto"), not show; new texts do the same. The code keeps "show" in identifiers, method names, files (`show.json`, `.backshade`, `.bshow`) and language keys. "Show" stays where it is not the project: the live performance, the show loaded on a mixer, MIDI Show Control and the English verb. The start page already has new, open and import. (Proposed)
- **Hardware map, decisions** (20.5, decided by the human with polls on 2026-11-29): all the hardware that depends on the computer is in the map (screens and windows of the video outputs, audio devices of player and tracks, Art-Net destinations, mixer addresses and MIDI ports; USB DMX and network interface already were); one map for each project on each computer; one panel for it; a project without a map on the computer asks to assign it before going on. (Confirmed)
- **Hardware map, implementation (20.5):** `shared/hardware/hardware-map.ts` (model and how it applies), `core/hardware/hardware-map-store.ts` (`hardware-maps.json` in the user data folder, by project id), methods `hardware.getMap` (`needed` when there is no map and the contexts use hardware) and `hardware.setMap`, event `hardware.changed`. `ShowSession` applies the map over audio, video, mixers and timelines when they are read (cached per version), so engines and interface see the values of this computer; the output engine takes the destinations as `places`. The values left in `show.json` only suggest the first map; saving the map does not mark the project unsaved. A new project gets its map at creation. The panel (`renderer/hardware/`) is in the I/O section, now shown in every context, and in the blocking dialog (`hardware-gate.ts`, main window and browsers). The destination of a universe is edited with its former dialog from the panel (node search kept); the universe dialog keeps only sent or not; display, window, audio device, mixer host, port and MIDI port left their dialogs. (Proposed)
- **Browser, previews and hardware** (20.6, decided by the human on 2026-11-29): no live video preview in a browser; the video control stays, with still pictures. A browser does not manage the hardware of the computer. (Confirmed)
- **Implementation (20.6):** `CompositionView` has a `still` option, used with `isRemote()` by the pages of the interface (video monitors, area and mapping editors, gobo and timer panels): videos stopped on their first frame, video inputs not opened, texts and timers drawn once; the output windows are unchanged. In a browser the I/O section has no hardware map, network and USB panels and the blocking dialog of the hardware map is not asked; the engine refuses `hardware.setMap`, `output.setWorkstation`, `output.setUsbDevice` and `output.removeUsbDevice` to remote clients (`desktop-only`). (Proposed)
- **Scenes and grid by context** (20.7, decided by the human with polls on 2026-11-29): scenes, chasers and cues exist only with Lights (they are in the console); grid widgets of a context the project does not cover stay in place but off. (Confirmed)
- **Implementation (20.7):** a scene plays only the parts of the contexts (song and mixer with audio, video program and mapping presets with video); recording keeps the parts of absent contexts as they were; the scene dialog shows and sends only the parts of the contexts. `linkContext` (`shared/grid/grid.ts`) gives the context of a grid link (audio: audio; timer: video; the others lights): the widget is dimmed and inert (editable in edit mode) and its kinds are not offered. Timecode readout, timecode frame rate and MIDI timecode settings show only with Direction; MIDI controllers stay in every context. (Proposed)
- **Implementation (21.1 to 21.3, 2026-11-29):** the 3D stage reads nothing of the video: `StageScreens` draws only a test pattern on the LED walls (with its own light in the live view), projection screens keep their white fabric. Removed: the projector modules (`shared/stage/projector.ts`, controls, side, watch, light, rectangle dialog), the projection cones, the output and area of LED walls, the video outputs asked by the stage import, their texts and the demo values; older files lose those fields when read. It replaces the 3D projection and screen pictures of Phases 13.9 and 14.9. The "video" matrix effect is offered only in projects with Video (a matrix already using it keeps it); the engine sends no video samples without Video. Real or virtual outputs come with 23.2. (Proposed)
- **LED wall test pattern** (21.2, the human showed the kind wanted on 2026-11-29): a broadcast style test card (checkered frame, grey grid, circles in the corners, color columns, central circle with color bars, gratings and grey steps), drawn in code (`renderer/stage/stage-test-pattern.ts`) to the proportions of each wall, with its number and size; the image the human sent is not copied into the project. It replaces the colored test card used before, which stays for the videomapping. (Confirmed)
- **Kinds of output, implementation (23.2, 2026-11-29):** `kind` of a video output (`projector`, `screen`, `ledwall`, `virtual`), chosen in the output dialog; a new output is a screen; a file without it gives a projector to outputs with surfaces, masks or blending, a screen to the others. Only a projector shows the mapping key and is mapped: surfaces, masks, blending and presets of the other kinds are kept unused. A virtual output opens no window (only the hidden one when the pixel mapping samples it), is not in the hardware map, and its resolution (`width`, `height`) is saved in the project and set in its dialog. Screen and LED wall behave alike for now. Mirror and turn are offered for every kind; the pixel mapping still samples unmirrored. Demo show: the two outputs are projectors and the virtual output "Matrix feed" feeds the LED wall. (Proposed)
- **Projector grid** (23.3, 2026-11-29, decided by the human with polls): a free outline (a vertex added on the contour changes only the contour; inner points are added and moved on their own) and a smooth, continuous bend around a moved inner point. It replaces the surfaces, the mesh warp, the input crop and the layer sources of "Videomapping" below, and the presets with their morph, the scene mapping and the mapping track. (Confirmed)
- **Projector grid, implementation (23.3):** `grid` of a video output (`shared/video/projector-grid.ts`): outline points with their position along the border of the picture (0 to 4, the four corners stay; up to 40), place on the output and rounding; up to 64 inner points with place of the picture and of the output. `grid-warp.ts`: perspective of the four corners, outline followed exactly (rounding as a curve over up to half of each side), inside spread with a thin plate spline, so adding a point changes nothing; drawn in 48 x 48 pieces plus a line through every vertex. Strong moves can fold the picture and are not prevented. Editor tabs Grid, Masks, Edge blending; "Add inner point" then a press on the picture; test image with the output name. An older project takes its first surface: curved grid border points become vertices, inner ones inner points; crop, layer source, other surfaces and presets are dropped when read, mapping tracks too. `OutputMapping` is in `output-mapping.ts`. Demo show: a rounded stage screen with a bowed top and an inner point. (Proposed)
- **Video switcher, choices** (23.4, 2026-11-29, decided by the human with polls): a preset changed while on air leaves the output as it is until the next Take; layers are composed only in the presets, no longer on the outputs; the video clips of a timeline send presets. (Confirmed)
- **Video switcher, first part (23.4):** `video.presets` (`shared/video/video-preset.ts`: name, 1 to 8 layers, up to 100); outputs have no layer count any more; a layer source can also be a solid color. Each output has the program (a copy of the preset taken when sent) and the preset in preview; Take sends the preview, which stays; nothing in preview takes the output to black. Scenes record the preset on air on each output (`video`: output -> preset) and send it as it is at that moment. A timeline video track drives one output: a clip sends its preset with its fade in as transition and gives the output back to the program with its fade out, which starts before the end unless another clip follows. Methods `video.savePreset`, `video.deletePreset`, `video.setPreview` replace `video.setLayer` and `video.moveLayer`. Older projects (`legacy-presets.ts`): the programs of the scenes and the layers of the clips become presets, equal contents once; clips on several layer tracks of one output no longer add up (the track lower in the list wins when it starts later). The import from another project has video presets, brought by the scenes. Text gobos stay a source in every Video project until the Gobo context exists. Demo show: three presets. (Proposed)
- **Video switcher, transitions (23.4):** `shared/video/transition.ts`: cut, crossfade, through a color (black by default), wipe and slide (the new picture pushes the old one) in four directions, each described by a progress from 0 to 1 so timed Take and T-bar look the same. One transition and time for all outputs and windows, kept for the running session (`video.setTransition`), not saved. A timed cut or crossfade stays made by the layers, so a source in both goes on; the others and the T-bar keep two compositions (`renderer/video/switched-composition.ts`, places in `deck.ts`) that the page, the videomapping and the pixel mapping all read. T-bar per output (`video.setBar`): at the far end the preview goes to air and the lever then works back the other way; the incoming picture is the preview as it was when the lever left its end. Scenes, cues and timeline clips always crossfade. MIDI learn on Take (chosen output), Take all and T-bar. The crossfade dims a little half way, as the layer crossfade did before. (Proposed)
- **Placing and adjusting of layers (23.5, 2026-11-29):** a layer can have `frame` (centre, size in parts of the output, rotation) and `adjust` (crop of the four sides, brightness, contrast, saturation 0 to 2, chroma key with color, tolerance and soft edge), both left out when they change nothing (`shared/video/layer-adjust.ts`); the fit works inside the box, on the cropped source. Such a layer is drawn every frame on a canvas of the size of the output (`renderer/video/adjusted-layer.ts`; the chroma key on one shared WebGL canvas), so page, videomapping, transitions and pixel mapping treat it as any layer; the others stay plain pictures. In the preset editor "Place and adjust" gives the chosen layer handles on the preview (move with snap to middle and edges, size keeping the opposite corner, rotation with steps of 45 degrees, arrows) and typed values below; changes are saved after a short pause. The preview of a preset has the proportions 16:9. Demo show: preset "Picture in picture". (Proposed)
- **Output surfaces** (decided by the human on 2026-11-29 with sketches and polls): the switcher works on surfaces, not on video outputs. A surface is a rectangle of any proportions, measured in cm or m, with its own program and preview, its own presets, transitions and T-bar. Video outputs (projector, screen, LED wall, virtual) are placed inside a surface with their position and size in cm or m; they may overlap and leave parts uncovered. The pixel density of each output is set by hand in the hardware of the computer, in pixels per mm, cm or inch, so the pixels of an output are its size by its density; a surface is composed at the highest density of its outputs. Mapping, mirroring and turning stay on the output, applied to its portion. Virtual outputs stay. A layout editor in the Video section places the outputs, and the multiview window shows all the surfaces. Presets and output proportions must always match. Order: surfaces and placed outputs with the conversion of older projects; presets per surface; layout editor; multiview. (Confirmed)
- **Output surfaces, first part (23.8.1, 2026-11-29):** `video.surfaces` (id, name, width and height in cm; up to 16) and, in each output, `surface`, `area` (x, y, width, height in cm, also partly outside), `density` (value and unit `ppmm`, `ppcm`, `ppi`) replacing `width` and `height`; up to 16 outputs (`shared/video/surface.ts`). Density is in the hardware map of the computer (`VideoPlace.density`; the project value is the suggestion), virtual outputs included; a window that is not fullscreen has the pixels of its output. Program, preview, T-bar, scenes, timeline tracks and MIDI switcher targets are of surfaces. Every output window composes its part of the surface at its own pixels, in the proportions of the output with black bars, never stretched; mapping, masks, blending, mirroring and the pixel mapping work on that part. A surface is told as composed at the highest density of its outputs; without outputs, 10 pixels per cm. Older projects: each output becomes a surface with the same identifier, covering it, at 10 pixels per cm (so scenes, timelines and MIDI keep pointing right); hardware maps without density take that default. Removing a surface removes its outputs. New surface 192 x 108 cm. Lengths typed in cm or m, chosen per device. Demo show: surface "Stage" 96 x 36 cm with the stage screen and a side screen. Presets per surface are in 23.8.2 and the layout editor in 23.8.3. (Proposed)
- **Presets per surface (23.8.2, 2026-11-29, chosen by the human with polls):** `surface` of a video preset (`shared/video/video-preset.ts`); a preset can be prepared, sent by a scene or a clip, only on its own surface (`video-engine.ts`: `fromPreset` and `setPreview` check it), so presets and output proportions always match. The Presets panel shows the presets of the chosen surface, the picture in its proportions (never taller than half the window) with the handles on it; "Copy to surface" duplicates a preset on another surface, keeping the layers and their frames. The keys under the monitors and the clip dialog of a video track (by `track.output`) offer only the presets of their surface; a surface removed takes its presets with it; `video.savePreset` refuses an unknown surface; the import of a preset requires its surface. Older projects (`shared/video/preset-surfaces.ts`, run when a show is read): each preset goes to the surface where scenes and clips use it, one used on several surfaces is copied (id `preset@surface`, scenes and clips rewritten), one not used goes to the first surface. Demo show: "Color loop" has a copy on the rear screen and one on the matrix feed. (Confirmed choices, Proposed rest)
- **Layout editor (23.8.3, 2026-11-29):** `renderer/sections/video/layout-editor.ts`, a panel of the Video section under the surface keys, for measured surfaces (a simple one has nothing to place). The surface is drawn in its proportions (at most 40 % of the window height) with 15 % of room around it; each output is a box with its name (dashed for virtual ones, accent border for the chosen one); the box is dragged to move, the bottom right corner resizes keeping the top left one, arrows move by 1 cm and Shift by 10 cm. Edges and middles are caught by those of the surface and of the other outputs within 1.2 % of the surface width; sizes and places are rounded to 1 mm and kept in the same limits as the dialog. The area is sent with `video.updateOutput` when the drag ends; while dragging the section does not redraw the boxes. Pressing a box chooses the output of the section. Fields in the output dialog stay for exact values. Same demo as before (surface "Stage" with two outputs). (Proposed)
- **Multiview window (23.6, 2026-11-29, decided by the human):** a window of the system, like the 3D stage, that the operator puts on any screen, at any size or in fullscreen; it is not part of the hardware map. It shows only the program of every surface (no preview, no outputs), in a grid, each tile in the proportions of its surface with the surface name and the preset on air. Method `multiview.open` (desktop only, `play('video')`), key `MultiviewKey` in the top bar (Video projects), `main/window/multiview-window.ts`, page `renderer/multiview.html` and `renderer/multiview/` using `SwitchedComposition`, so transitions and the T-bar look the same as in the Video section. Fullscreen with the same key as the other windows. Closes with the main window. (Confirmed content and window, Proposed rest)
- **Gobo context, implementation (24.1 to 24.3, 2026-11-29, decided by the human with polls):** a section of its own (`gobo`, in operator sections, detachable sections and `SECTION_CONTEXTS`: Gobo context; Media also belongs to it for gobo mask images), built by the Video section in its reduced form (`new VideoSection(true)`): only simple screens ("Add screen", on one output; kinds screen, projector, LED wall), no measured surfaces, layout editor nor mapping; presets whose sources are none, solid color, text gobos and timers (`LayerRow` reduced; a source already there stays); timers and text gobos edited in the same section, so texts change live in the monitors and on the outputs; the switcher (presets, transitions, Take, T-bar, MIDI) is the one of Video. Presets and scenes work as in Video: the engine drives video when the project covers Video or Gobo (`ShowSession.coversVideo`), the hardware map and multiview serve both. A Video project that is not Gobo offers no text gobos as sources and shows no gobo panel; with both contexts both sections exist and see all the screens of their kind. Demo show: context Gobo added, two presets on the rear screen (text gobo and countdown). 24.4 is done with the other definitions at the start of Phase 25. (Confirmed section, screens and live texts, Proposed rest)
- **Surface on one output** (decided by the human on 2026-11-29): to work easily with simple video devices a surface can be all one output, measured from the screen with no centimetres nor density. (Confirmed)
- **Surface on one output, implementation:** `simple` of a surface: `screen` (follows the pixels of its screen) or `fixed` (a resolution). "Add screen" in the Video section asks name, kind (screen, projector, LED wall) and a connected screen (a secondary one first) or a fixed resolution, and makes surface and fullscreen output together. Such a surface has that one output, covering it; its pixels are its measures at 10 per cm. The pixels of the screen of each computer are in the hardware map (`VideoPlace.size`), updated when screens are plugged, change or another is chosen, without changing the project; without a map the project values hold. Surface settings can turn it into a measured one. Screen lists give real pixels also on scaled desktops. Demo show: "Rear screen" is a surface on one output at a fixed resolution. (Proposed)
- **Detachable windows** stay as designed in Phase 18, also to split for example the audio and video sections of one client. (Confirmed)
- **Audio client, implementation (22.1, 22.2, 2026-11-29):** each audio bus of the playback window (`renderer/playback/audio-bus.ts`) keeps the device asked for: on `devicechange` it plays on the default output while that device is gone and goes back to it when plugged in again; the hardware map panel lists the devices again. Without Audio in the contexts the player and the audio tracks play nothing (stopped if playing) and the mixer tracks recall nothing, as lights and video already do for their contexts. (Proposed)

## Core and clients

Superseded on 2026-11-29 by "Project contexts and networked clients" (decided by the human): kept for the history of the choices.

Decided by the human with polls on 2026-11-29 (Phase 19). It replaces the master and nodes model of Phase 15, the session panel and the remote control of an instance (Phase 10); the code of the nodes is reused.

- **Core:** the backend that holds the shows, the clock and the commands. A package in plain Node.js, without Electron, distributed on its own and also included in the Electron application. It runs on a machine with an Electron instance or on a dedicated machine without interface, started from the command line in background or set to start by itself (a service of the system). (Confirmed)
- **Electron starts without a core:** it lists the cores found on the network or reached by address; a local core runs only when started by hand. Closing the application asks whether to stop the local core; left running, it appears in the list the next time, marked as local. A local core is like any other: the application that started it is a client like the others, and it accepts connections from the network at once, protected by the PINs of the shows. (Confirmed)
- **Several shows per core**, each in a thread of its own (`worker_threads`); the main thread starts again a show thread that crashes. Several shows can be live together with their own outputs; two shows cannot use the same Art-Net universe or mixer. A show lives in a folder of the core, also on a network drive that the core sees as a folder. (Confirmed)
- **Shows of a core** (decided by the human on 2026-11-29): the start page of a client lists the shows open on the core and enters one with the PIN of an operator; new and open from the folders of the core stay, the recent shows no longer exist. A client (a tab of a browser, the main window of an Electron instance with its detached windows) is in one show at a time and goes back to the start page to change it. Opening a show already open enters it. (Confirmed list and no recent shows, Proposed rest)
- **A show lives while it has clients** (decided by the human on 2026-11-29): there is no closing for everyone; leaving a show takes only that client back to the start page, and the show thread ends when no client is in it any more. When the last client leaves on purpose with unsaved changes it gets the question of today (save, do not save, cancel); when the last client is lost (network) the show stays on air for 60 s, so whoever comes back finds it as it was, then it ends keeping its changes in the recovery copy, offered when it is opened again. (Confirmed)
- **A show thread that crashes or hangs** is started again by the main thread with the unsaved changes (recovery copy) and what was going on (scenes, cues, timeline) from a picture of the live state taken every second; the clients stay in with their operators and get a notice. (Confirmed)
- **Super administrator of the core:** reached from an Electron interface, with a PIN that is 0000 at first; a warning stays until it is changed, without blocking. It changes the PIN and the settings of the core (name, port, show folders). (Confirmed)
- **Shows and operators:** anyone connected to a core creates a show, becoming its first administrator, or opens one from the folders of the core; administrators have every privilege in their show. Every client (Electron main window or browser) enters a show with its own operator and PIN; the detached windows of an Electron instance follow its operator. The same operator may be on several clients at once (it replaces "one machine per operator"). In a browser the operator belongs to the tab: every tab asks the PIN and may have another operator, a reload asks it again (decided by the human on 2026-11-29). (Confirmed)
- **Hardware: the core drives nothing** (decided by the human on 2026-11-29, replacing the same day's "Art-Net and network mixers only by the core", for performance and to keep one way for all the hardware): the network inputs and outputs (Art-Net universes, network mixers, OSC) are hardware of the Electron clients like the rest (USB DMX interfaces, screens, audio devices, MIDI, timecode), driven by the client the hardware map of the show gives them to (full editor, 15.14.6); the light, video and audio engines run on the machines that drive that hardware. The core keeps the show, the clock and the commands; two shows still cannot drive the same universe or mixer. (Confirmed)
- **Redundancy** (decided by the human on 2026-11-29): every input or output of the hardware map can have, besides its client, one or more redundancy clients, in order, each with its own hardware for it (its own interface on the same DMX line, the same Art-Net network, its own screen or audio device). (Confirmed) The redundancy clients run the same engine with the output off, at the same instants, so taking over makes no jump in light, video or sound; when the client of an output stops answering for a few seconds the core gives the output to the first redundancy client available; when the first client comes back the output stays where it is until an operator gives it back. An output without any client, or whose clients are all lost, is sent by nobody and stays on the last state of the device, with a serious notice to who is in the show until someone takes it. (Proposed: the human had no preference, the recommended choices were taken)
- **Browsers:** no hardware, one window (no detachable sections), no 3D stage; everything else with the permissions of their operator. (Confirmed)
- **3D stage with the core** (decided by the human on 2026-11-29): any Electron instance connected to a core opens the 3D stage when its operator has the stage section, several at once on different machines; never in browsers. Each one emulates only the outputs its machine drives at that moment (also as the redundancy client that took over), Art-Net universes included; nothing else is emulated, so no other machine's engine runs there and no frames pass on the network for it. Fixtures and screens driven by other machines are drawn off, with a discreet mark in setup mode telling they are driven by another machine, and a count in the toolbar; the stage objects are always drawn. (Confirmed, the Art-Net frames from the core replaced by the human on 2026-11-29; Proposed what a redundancy client shows)
- **Media:** the Electron clients keep a copy of the media of the show, taken from the core and checked by hash, versioned as in 15.8, so they keep playing if the network drops. (Confirmed)
- **Backup core** (replaces 15.11 and 15.13.3): none at first; an administrator sets one for each show, on another machine. It follows the show and its files in real time and takes over when the main core stops answering; the clients join it by themselves. (Confirmed)
- **Code** (decided by the human on 2026-11-29): the engine moves to `app/src/core`, Node.js only, with a `tsconfig.core.json` of its own and a check that refuses Electron there; `app/src/main` keeps the Electron application (windows, local hardware, client of the core). The repository layout of `AGENTS.md` stays the same. (Confirmed)
- **Platform:** what the core needs from where it runs (data folder, documents folder, folder of the bundled resources, name and version) is set once by the entry point (`core/platform/environment.ts`) before the rest is loaded; the hardware that only an Electron machine has (playback window, video output windows, USB DMX interfaces, MIDI) reaches the core engines through interfaces, with nothing behind them in the core alone. (Proposed)
- **Runtime** (decided by the human on 2026-11-29): the core alone is a single executable made with the Single Executable Applications of Node.js (no dependency); in the Electron application the same core runs with the Electron binary in Node mode (`ELECTRON_RUN_AS_NODE`). (Confirmed)
- **Trash** (decided by the human on 2026-11-29): Node.js has no system trash, so what is moved to the trash inside a show goes to a trash folder of that show; outside a show there is only the delete for good, with its confirmation. (Confirmed trash of the show, Proposed name of the folder and the rule outside a show)
- **One interface, served by the core** (decided by the human on 2026-11-29, replacing the same day's "the windows talk through the Electron main process"): there is a single interface, on the core, reached by browsers and by Electron alike; the features are turned on or off following the choices above (hardware, detachable windows, 3D stage only in Electron). The Electron windows load it from the address of the core and talk with the core over WebSocket like a browser; what belongs to the computer (windows, fullscreen, local hardware, 3D stage) goes through a bridge of the preload to the Electron main process, which tells the interface which features it has. The main process also runs the engines of the local hardware as a client of the core (code of the nodes). (Confirmed)
- **Small local part of the Electron application** (decided by the human on 2026-11-29): only what is needed without a core: the list of the cores and the connection, and the loss of the connection (a local page says the core does not answer and joins it again by itself, while the engines of the local hardware go on running). (Confirmed need, Proposed content)
- **Same version** (decided by the human on 2026-11-29): connecting, the application compares its version with the one of the core; when they differ it says so and does not enter. (Confirmed)
- **The bridge only for the chosen core** (decided by the human on 2026-11-29): the bridge exists only for the pages of the address of the core the application connected to; every other page or navigation is blocked. HTTPS is left for later. (Confirmed)
- **Order** (decided by the human on 2026-11-29): 19.2 (several shows) comes before 19.6 (operators per client), so 19.6 is born with the choice of the show to enter and needs no temporary rule for replacing the open show.
- **Steps:** until 19.5 and 19.10 the Electron application still runs the engine in its own process, now taken from `src/core`, and loads the interface from `app://`; the core alone already serves the interface, but a browser can only work on it once every client enters with its own operator (19.6). (Proposed)
- **First part of 19.1** (2026-11-29): the engine is in `src/core`, wired by `core/engine/engine.ts` (`createEngine`); the Electron host (`main/engine/engine-host.ts`) adds the windows, the stage window (`stage.open`, now in `main/services/stage-window-service.ts`), the IPC transport, the sessions and the remote view. `core/main.ts` starts the core alone with the web server and no sessions (the web server accepts a null master: session addresses answer 404). The environment is set by `main/platform/electron-environment.ts` or `core/platform/node-environment.ts`; the hardware by `main/platform/electron-hardware.ts` (`core/platform/hardware.ts`: playback, video windows, displays, USB DMX; the core alone has a silent playback, no windows, no displays, no USB; it still sends Art-Net until the network outputs move to the clients). Media addresses of the playback are now `/show-media/...`, relative to the page. The data folder of the core alone is "Backshade Core" in the data folder of the system (`%APPDATA%`, `~/Library/Application Support`, `~/.config`). (Proposed)
- **Show trash, implementation:** `shared/files/show-trash.ts` (`showTrashFor`, folder `trash` of the innermost show folder holding the item); the trash key of the file manager is disabled when a selected item is outside a show or already in its trash; the engine refuses with `trash-outside-show`. The trash folder is a transient entry: not copied with "save as", templates and archives, nor shared with the machines of a session. (Proposed)
- **Shows in threads, implementation (19.2, 2026-11-29):** `core/threads/`. `ShowHub` (main thread) keeps the open shows by id and the clients by key; a client in no show talks with the engine of the main thread, which never opens a show; `show.open`, `show.create` and `show.import` start a thread (`ShowWorker`) or enter the show already open in that folder (a second folder with the same show id is refused, `show-already-open`); `show.close` of a client that is not the last only takes it out, the last one closes the show (the engine answers `unsaved-changes` as before) and the thread stops; `show.list` and the event `show.listChanged` give the open shows to every client. The thread (`show-thread.ts`, environment from `workerData`, no language watcher) sends every second a picture: summary, document when changed, unsaved flag, live state (`collectLive`) and the operator who entered; with no picture for 10 s it is taken as hung. A crashed or hung thread is started again from the picture (`ShowSession.resume`, `restoreLive`, operator signed in again) and the clients get `show.restarted` (a toast); more than 3 restarts in 60 s end the show and its clients go back to the start page. Requests left without answer get `show-restarting`. Each thread opens its own Art-Net socket (`reuseAddr`, so all of them bind port 6454). (Proposed times)
- **Media addresses** are `/show-media/<show id>/<file>` (`showMediaUrl`); an engine with one show serves its show whatever the id, and pages that follow no show (video outputs, stage) use `-`; the core finds the folder by the id (`setShowMediaResolver`). (Proposed)
- **No recent shows** (19.2, undone on 2026-11-29, see "Project contexts and networked clients"): `recent.*` and `recent-shows.ts` are gone; the start page shows the open shows (`OpenShowsPanel`), and the import from another show offers the other open shows besides choosing a folder. "Close show" became "Leave the show"; the question about unsaved changes is asked only when the client is the last one in the show (from `show.list`). (Confirmed no recent shows, Proposed rest)
- **Not yet wired:** the core alone does not use `ShowHub` for its network clients until 19.6 brings the new entry of the clients; it was checked by driving it directly (two shows, entering, leaving, the question for the last client, crash with unsaved changes and live state, the 60 s grace and the recovery copy).
- **Not yet:** the single executable and its place in the Electron build need the core in one script; Node.js has no bundler of its own, so this is decided with the distribution (Phase 11). (Proposed)

## Multi-device

Superseded on 2026-11-29 by "Project contexts and networked clients" (decided by the human): the master and nodes model is dropped.

Requested by the human on 2026-11-23 (Phase 15): several machines work on the same show in real time and in sync.

From 2026-11-29 the master and the nodes give way to a core with clients (see Core and clients); the points below stay valid where that section does not change them.

- **Architecture: master and nodes** (confirmed by the human on 2026-11-23). The master holds the show and the clock and is the source of truth; the other machines are full Backshade instances joining as nodes.
- **Two working modes** (requested by the human on 2026-11-23), which can be combined in the same session:
  - **master-slave:** the slaves mirror the master (state and playback); a slave can be an additional operator position or a tracking backup that runs in parallel with its outputs disabled and takes over when needed;
  - **distributed hardware:** the machines are synchronized and each one is dedicated to a task, driving only the hardware connected to it. The show stores a **hardware map** that assigns every output and input device (DMX interfaces and Art-Net universes, video outputs and displays, audio devices, MIDI controllers, timecode inputs) to a machine, identified by a stable machine identifier. Inputs on any machine are forwarded to the master. If a machine fails, its hardware can be reassigned to another machine with the same devices.
- **Only local hardware** (decided by the human on 2026-11-27, replacing the first idea that a machine could also drive hardware connected to other machines through their instances): every machine drives only the hardware physically connected to it (its DMX and USB interfaces, the Art-Net of its own network interface, its displays and video inputs, its audio devices, its MIDI ports and timecode inputs). No machine drives, or relays to, hardware connected to another machine. The hardware map of the show therefore records, for each device, the machine it is connected to, as reported by that machine; it is not a free assignment. A failed machine's devices can only be taken over by another machine where the same devices are physically connected. (Confirmed)
- Each node drives its own outputs locally from the replicated state; frames are never streamed over the network, only state changes and clock data.
- Transport: WebSocket, with the same protocol as IPC and the remote web interface (see Architecture); the server-side WebSocket choice is the one still to be evaluated in Dependencies.
- Discovery: UDP broadcast through Node.js `dgram`, plus manual connection by address.
- Clock sync: NTP-like round trip measurement between node and master, to align cue, timeline, audio and video playback.
- Conflicts: edits go through the master, with edit locks per object.
- Media: missing files are copied from the master and checked by hash.

Status: Confirmed (architecture and the two modes), Proposed (other points).

### Decisions at the start of Phase 15 (2026-11-28)

Decided by the human with polls:

- order: first a master with a mirroring node, which is the base for the other modes;
- a node is joined with the PIN of an operator of the show, no session PIN;
- no roles per machine: the permissions of each operator are enough;
- every machine has its own hardware;
- an operator cannot be on more than one machine at a time; the only other access is remote control of the machine they are managing;
- tests with several instances on one computer for now.

Status: Confirmed.

### Session and access (15.1, 15.2, 15.12, 15.14.1, 2026-11-28)

- **Identity:** `machineId` in the application settings, made once, with the instance name (`core/session/machine.ts`). (Proposed)
- **Session:** an administrator opens and closes it from the "Session" panel of the start page, with the show open; closing the show closes it. A machine without a show joins from the same panel: the search (the UDP discovery of the remote control, which now also tells the show of an open session) or an address, then the PIN keypad. (Confirmed PIN, Proposed rest)
- **One machine per operator:** the master refuses to join with an operator entered on it or on another node, and refuses the login of an operator who is on a node (`operator-busy`). A node whose operator is deleted or changes PIN is put out. (Confirmed)
- **Transport:** `POST /api/session/join` and a WebSocket `/api/session/socket?token=` on the web server, refused to web pages (requests with an Origin); wrong PINs lock as for the remote control (`remote/pin-lock.ts`, shared). The node uses the WebSocket of Node.js: no dependency. (Proposed)
- **One instance per computer** in production (requested by the human on 2026-11-28; tests with several instances are allowed). Today the lock of the application is per system user (`requestSingleInstanceLock`), so two users of a computer could run one each. (Confirmed rule, Proposed note)

### Mirror of the show (15.4, 15.8, 15.13.1, 15.13.2, 2026-11-28)

- **The interface of a node works on the master:** requests of the show go to the master over the session connection and its events come back; the computer, its windows, files and settings stay local (`shared/session/local-methods.ts`). The master runs them with the permissions of the operator of the node and releases what the node held when it goes away. Opening and closing the show, managing operators, imports and uploads are master only; saving from a node saves the show on the master, for operators who can edit something (decided by the human); leaving as operator leaves the session; the start page of a node hides new, open and recent shows and keeps the Save key. This replaces, for the interface, the idea of replicating the state in the node's engine; the node's engine will receive it for its own outputs (15.7). (Proposed)
- **Copy kept with versions** (decided by the human: a copy that stays, versioned by timestamp, as the master may change while nodes are off): `Documents/Backshade/Sessions/<show id>/` with `session-index.json` (date of the save of the master, size and hash of every file). On joining and after every save or media change of the master only the files that differ are taken and checked by hash; replaced and removed files go to `history/<date of the copy before>/`, the last 10 kept. The media of the node come from the copy. Unsaved changes of the master are seen live but are not in the copy. (Confirmed copy and timestamps, Proposed rest)
- **Notices** (decided by the human on 2026-11-28, replacing a dialog at every save): joining with a copy behind, a generic dialog says the show changed while the machine was off; the operator only takes note (not for the first copy). While in, a notice at the top centre (framework `feedback/toast.ts`) tells which operator, on which machine, changed which parts of the show and when it was saved: one per operator and machine, gathering the changes while it is on the page (7 s). It is shown on every machine of the session but the one that made the change, the master included. Playing the show gives no notice. (Confirmed dialog and toast, Proposed rest)
- **Progress and interruptions** (decided by the human on 2026-11-28): joining, a dialog with the file being taken, how many files and how many megabytes, until the copy is complete; during the session only when an update takes more than 3 s. It cannot be closed and has no key to leave the session: the operator waits. Large files go on from the bytes already taken (`.part-<hash>` files, HTTP ranges). Only problems of the connection (master not answering, transfer cut, 15 s without data) are tried again by themselves, after 3 s, 3 times (decided by the human); all the others stop at once. The dialog then has only "Try again". The reason stands out in a red frame (`copy-problem`), already during the attempts, with the file, what to do and the technical detail: disk full (also checked before starting, with the megabytes needed and free), no permission, disk error, master not answering, file refused, transfer silent or cut, content not as announced, unexpected. If the connection to the master itself drops, the session is lost: the pieces stay and the next join goes on (automatic reconnection is 15.10). The update notice of joining comes after the copy. (Confirmed behaviour, Proposed times)
- **Not yet:** the node drives no output of its own (hardware map, next block).

### Hardware per machine: decisions (2026-11-28, before 15.14)

Decided by the human with polls:

- every machine handles its portion of the show and computes it itself; the master gives the times of the timeline and starts and stops scenes, live console values, video and audio, without computing for the others;
- the machines keep measuring the latency between them, to be as precise as possible;
- operators on nodes can make live changes, with their permissions;
- each node chooses the outputs it takes; an output is driven by one machine at a time;
- audio outputs are set in the hardware settings of the project; each player can have its own output;
- a node remembers its outputs for a show and takes them again; a modal tells of I/O problems;
- when a node disconnects, the master shows a serious notice, which can be reduced but not closed until that operator is back (also from another machine);
- the outputs of a machine that is switched off are free at once, so that another machine can take them as a spare (corrected by the human on 2026-11-28);
- the page is an "I/O" section with the audio, video, DMX, Art-Net, MIDI and other inputs and outputs;
- each audio player and audio track of the timelines is an output of its own;
- an output taken by a machine must be left before another one takes it.

Status: Confirmed. It keeps the first idea that every node drives its outputs from the replicated state, without frames over the network.

### Outputs of the machines (15.14, first part, 2026-11-28)

- The "Output" section is now "I/O" (same identifier and permission, `output`). In a session its first panel lists the outputs of the show: universes, video outputs, audio player, audio tracks of the timelines and mixers (keys in `shared/session/hardware.ts`). A node takes and leaves them with `hardware.take`, which needs the section editable; those nobody took are the master's. (Confirmed)
- The master keeps who holds what for the open session. A node going away frees its outputs; the master notices a machine switched off within about 10 s (WebSocket ping). The notice (framework `feedback/alert-card.ts`, a toast at the top centre as asked by the human, above the passing ones; reduced, it becomes a red key in the top bar so it covers nothing; the text of every toast is aligned left, title included) is raised only for nodes that held outputs, and not when the node leaves the session or logs out on purpose; it lists which outputs are free and which were taken over. (Confirmed notice, Proposed rest)
- A node remembers its outputs per show (`sessionOutputs` in its settings) and takes them again on joining; those another machine holds are told by a dialog. (Confirmed)
- Until someone takes them, nobody drives the outputs of a fallen machine, the master included: they stay on the last state, so a machine only cut off from the network does not send together with another one (decided by the human, for 15.7). (Confirmed)
- Taking an output moves it (see below). **Not yet:** the audio, video and MIDI device settings are not yet gathered in the I/O section.

### Lights computed by the nodes (15.7, first part, 2026-11-28)

Decided by the human with polls: master and nodes act at the same instant, the master holding itself back too; Phase 15.7 is done in parts, lights first, then video, then audio and mixers.

- A node that took a universe runs a second, light-only engine (`core/replica/light-engine.ts`: the console, attribute, group, matrix, memory, cue and timeline services on its own router, bus and show session) on its copy of the show, sharing the Art-Net socket and USB interfaces of the machine. Audio, video, mixers and MIDI do nothing in it. (Proposed)
- The master gives every live command an instant ahead of now by the latency of the slowest of those nodes plus 5 ms, at most 50 ms, sends it and runs it then (`RequestRouter.setRunner`, `core/replica/command-relay.ts`, list in `shared/session/replica.ts`); MIDI actions pass there too. Without such nodes nothing is delayed. What depends on chance (random chasers) is drawn from that instant (`console/command-stamp.ts`), the same everywhere. (Confirmed same instant, Proposed times)
- Edits of the show reach the replica as the whole show document (`ShowSession.adopt`); a node that starts gets a picture of what is going on (`shared/session/live-snapshot.ts`, `snapshot`/`restore` of each part); the timeline of the master is sent every second and a node more than 50 ms away moves to it (this also covers MIDI timecode). (Proposed)
- The master goes on computing everything (for its interface) but stops sending a universe once the node says it is ready. If the master closes the session or puts a node out, it stops. The universes of a fallen node are sent by nobody until another node takes them or the master takes them back with a key in the I/O section. (Confirmed nobody and last state, Proposed key)
- The hardware settings of a node are its own (output on or off, network interface, USB interfaces, search of the nodes); problems with them are told by a dialog. (Confirmed dialog, Proposed rest)
- Checked with two instances: frames of master and node equal for console, scenes, random chaser, groups, cues, timeline, grand master, blackout and live edits, changes within about 25 ms.
- **Crossfades of the channels that are not intensity** (fixed on 2026-11-28, as asked by the human; found while testing the sessions): two memories fading on the same channel read each other and made it jump or shake. Now a scene, cue or light clip fading in moves from the output captured when it started; one fading out, and an earlier clip, give those channels to the memory started after them; one stopped half way goes back from where it arrived. Intensity is unchanged.

### Video outputs shown by the nodes (15.7, second part, 2026-11-28)

- The replica of a node (now `core/replica/replica-engine.ts` and `node-replica.ts`) also runs the video engine on its copy: it opens the windows of the outputs the node took, with their mapping, masks, blend, texts, timers and test pattern, and the hidden ones the pixel mapping samples. The master closes the window of an output once the node is ready, and keeps it closed for a fallen node until taken or taken back (`VideoEngine.setHardware`). (Proposed)
- The `video.*` live commands are sent like the light ones; the picture for who starts has the layers, the time each source was put on (videos start where they are on the master, about 25 ms apart on one computer), recalled presets, timers and timeline layers; (Proposed)
- The screen of a video output on a node is chosen there, in the I/O panel (`videoDisplays` in its settings): automatic takes the screen of the show when the computer has it, otherwise one that is not the main one. A chosen screen not connected is told by the output dialog. Position, size and fullscreen stay those of the show. (Proposed)
- A video input of a layer is found on the node by the name of the device. Clocks and countdowns to a time of day follow the clock of each computer. (Proposed)

### Sound and mixers of the nodes (15.7, third part, 2026-11-28)

- The replica also runs the audio player, the audio tracks of the timelines and the mixer recalls, with its own playback window. Every machine plays all the sound and makes silent the buses it does not have (`PlaybackWindow.setRoute`), so positions and ends of the items stay known everywhere and an output taken half way is heard at once from the same point (checked within about 40 ms on one computer; the time spent loading is made up). The master is silent on a bus once the node is ready. (Proposed)
- A mixer is recalled only by the machine that has it; the test key of the mixer dialog always sends from the master. (Proposed)
- The audio device of each player and track taken is chosen on the node, in the I/O panel (`audioDevices` in its settings); automatic takes the device of the show when the computer has it, otherwise the default one. A chosen device not connected is told by the output dialog. (Confirmed own device per player, Proposed rest)
- A node that loses its master goes on: see "Rejoining and monitoring". (Confirmed)
- Not synchronized after the start: the two sound cards run each on its own clock; to be checked on long items.

### Rejoining and monitoring (15.9, 15.10, 2026-11-28)

- **A node that loses its master goes on running the show** with what it took: lights, video and sound, with its chasers, cue follows, timeline and playlist (decided by the human on 2026-11-28 as important, replacing the earlier "last state"). Closing the program of the master is losing it; only closing the session, or the show, stops the nodes. (Confirmed)
- **A master started again** knows nothing of what the nodes run (told apart by an identifier of each opening of the session). A node coming back to it goes on with its own show and obeys the new commands only; its timeline follows the master again once a timeline command is given. The operator of the master aligns it from the machines list when wanted (`hardware.align`). Later edits of the show reach it. (Confirmed goes on by itself, Proposed align key and timeline rule)
- **The restarted master does not send what was of the nodes:** the outputs of the nodes of a show are remembered (`masterHeld` in the settings) until the session or the show is closed on purpose; opening the show after an unexpected end keeps them silent and asks whether to wait for the machines or drive everything. (Confirmed)
- **"Take back" only where the master reaches the devices** (decided by the human on 2026-11-28): universes sent with Art-Net and not through a USB interface of the node, and network mixers. Audio, video, USB DMX and MIDI mixers of a fallen node come back to the master only by closing the session. (Confirmed)
- A node that loses its master (connection closed, or nothing received for 8 s) joins it again by itself every 3 s with the same operator; the PIN stays in memory only, until it leaves the session. At an unreachable address the session is searched on the network by its show name. It gives up when its PIN is refused or its operator is on another machine; a session the master closed is not joined again. (Confirmed automatic, Proposed times)
- Coming back it takes again all its outputs, also those the master took back by hand meanwhile (decided by the human on 2026-11-28); those another node holds are refused and told. The replica is not made again: the same engine takes the picture of now, so output windows stay open and sound already at the right place goes on. (Confirmed outputs, Proposed rest)
- While lost, a notice that stays (as the one of the master) says so on the node; its interface shows no show, so its outputs cannot be controlled from it until it is back. (Proposed)
- The top bar of the master has a key with the number of machines, armed while one with outputs is gone; it opens the list with operator, state of the replica, latency, clock difference and outputs of each. (Proposed)

### Edit locks (15.5, 2026-11-29)

Decided by the human with polls: the lock is taken when an editor opens; who finds an object locked is told who is editing it and where, and sees it read only; locks apply everywhere, also between the computer and its own remote clients; a lock covers the unit the engine saves as a whole.

- **Clients:** every connection is a client of its own (`RequestContext.client`): a window of the computer (`ipc:<page>`), a remote client (`remote:<n>`), a node (`node:<machine>`, its windows and remote clients `node:<machine>/<client>`, carried by the `client` field of its requests). Locks live on the master only, in memory (`core/locks/edit-lock-registry.ts`, `core/services/lock-service.ts`). (Proposed)
- **Keys** (`shared/locks/edit-locks.ts`): `fixture:<id>` (patched fixture), `definition:<id>`, `group:<id>`, `matrix:<id>`, `scene:<id>`, `chaser:<id>`, `cue:<id>`, `audio:<id>` (item of the player), `video:<id>` (output with its mapping and presets), `universe:<n>`, `mixer:<id>`, `timeline:<id>`, `grid`, `stage`. `changedKeys` tells which keys a request changes; a second guard of the router (`addGuard`, after the permissions) refuses it with `object-locked` when another client holds one of them. A request without client (MIDI) is refused by any lock. (Proposed)
- **Methods:** `locks.take` (needs the section of the object editable, so a read-only operator never stops the others; answers taken, or the holder with operator, machine and whether from a remote device), `locks.release` (one key, or all of the client), `locks.list`, event `locks.changed`. (Proposed)
- **Released** when the editor closes, when its page closes or loads again, when the remote client or the node goes away (also a node lost), when the operator of the computer changes (for its windows and remote clients) and when the show changes. (Proposed)
- **Editors:** dialogs of patched fixture, fixture definition, group, matrix, scene, chaser, cue, audio item, video output, mapping editor, universe and mixer take the lock when they open (`lockDialog`); without it the dialog becomes read only (framework `Dialog.setReadOnly`: content inert but scrolling, a notice on top, only Cancel). The timeline shown in its section, the grid in edit mode and the 3D stage in setup hold their lock while they are so (`LockKeeper`): the timeline and the stage stay played and watched, with a notice, and take the lock by themselves as soon as the other operator leaves it; the edit key of the grid tells who holds it and stays in run mode. (Confirmed behaviour, Proposed places)
- **Without locks:** timers and text gobos (saved on the fly from their panels, no editor that opens), new objects, playing the show. (Proposed)
- Checked with a master and a node on one computer and a remote client of the master: refusals, holders told, releases on page reload, leaving the session and closing the remote client.

### Common clock (15.6, 2026-11-28)

- Session time is monotonic (`performance.timeOrigin + performance.now()`, `core/session/clock.ts`): it does not jump when the system clock is corrected. (Proposed)
- A node asks the master the time every 2 s over the session connection (5 quick questions at the start); from the four instants come delay and offset as in NTP: the latency is the middle one of the last 15 delays, halved, the offset that of the fastest exchange. The node reports its latency to the master. Machines and latency are listed in the "Session" panel, with a notice above 30 ms; the node also shows the clock difference. Tested with a simulated master 500 ms ahead and 40 ms of delay: measured 500 ms and 42 ms. (Confirmed recurring measure, Proposed times)

## Detachable sections

Requested by the human on 2026-11-29 (Phase 18), decided with polls: done right away, before the rest of Phase 15; detached with a key or by dragging the tab out of the main window; every window has the full top bar; detached windows remembered per computer and opened again.

- **Windows:** a detached section is the same interface page with `?section=<id>` (`main/window/section-windows.ts`), a client of its own like every window, so it follows the show through the same events and holds its own edit locks. Only the working sections of the status bar can be detached; start and settings stay in the main window. Never in remote control (decided by the human on 2026-11-29): browsers and the remote control view inside the application have no detach key, no mark on the tabs and no tab drag, and the engine refuses the `window.*` methods to remote clients (checked). (Confirmed behaviour, Proposed implementation)
- **Keys:** in the top bar, before the fullscreen key: Detach (Lucide `square-arrow-out-up-right`) in the main window for the section shown, Attach (`square-arrow-down-left`) in a detached window, whose top bar has no start and settings keys. Closing a detached window attaches it again. The tab of a detached section carries the detach icon and brings its window to the front. Dragging a tab with the mouse and releasing it outside the main window detaches it there. (Confirmed keys and drag, Proposed icons)
- **Main window:** when its section is detached it shows the first section still attached (or the start page); a section attached again opens in it. The PIN, the close confirmation and the notices stay in the main window; a detached window says when there is no operator or the section is hidden. (Proposed)
- **Fullscreen:** the fullscreen methods act on the window that asks; detaching while the main window is fullscreen takes it out of fullscreen. (Confirmed)
- **Checked** on one computer: detach, mark and focus of the tab, fullscreen of each window, main window out of fullscreen, attach, windows closed and reopened with the show, closing by hand, a tab dragged out with the mouse.
- **Memory:** `detachedSections` in the settings of the computer: position, size and fullscreen of each detached window, saved as they change. The windows close when the show closes or the application quits, keeping the memory, and open again when a show opens; a position no longer on any screen goes to the screen of the main window. Closing one by hand forgets it. (Confirmed per computer, Proposed details)

## Movement effects (EFX)

Requested by the human on 2026-11-28 (Phase 17), for moving heads. Decided with polls:

- an EFX is a memory of its own, with its keys, and a scene can also start one;
- ready shapes, and shapes of the user both drawn with points and saved as presets of parameters;
- the centre is chosen in each EFX: around the current pointing, or its own;
- built after Phase 15.

Status: Confirmed.

## Touch and external controllers

Requested by the human on 2026-11-23 (Phase 16). These are requirements for **every** component, also before Phase 16:

- **Touch:** components use pointer events only (mouse, pen and touch with the same code), never functions available only on hover; hit areas are at least 48 px even when the visible control is smaller; several controls can be used at the same time with multi-touch (each drag follows its own pointer, as `RangeControl` already does); dragging a control never scrolls or zooms the page (`touch-action: none` on the controls); long press replaces the right click. A touch mode with larger controls can be chosen per device.
- **External MIDI hardware:** every control that changes a value or triggers an action must be mappable with MIDI learn and must send feedback (LEDs, motorized faders) when the controller supports it; faders without motors use pickup to avoid jumps. Mappings are saved per show and per workstation; profiles for common controllers are bundled. MIDI goes through the Web MIDI API, with the permission granted by the main process.
- OSC control surfaces use the OSC layer of Phase 9.2; HID devices such as Stream Deck need a native dependency and are to be evaluated.

Status: Confirmed (requirements), Proposed (details).

### Touch (16.1)

Built on 2026-11-27.

- **Pointer events only:** checked in the whole interface: no mouse events, no right click, hover only changes looks. Drags follow each pointer with its own capture, so several faders, knobs and keys work together with multi-touch.
- **Hit areas:** square keys and knobs have an invisible area of at least 48 px around them (`::before` of the square key, `knob__hit`), with the look unchanged; automation points have an invisible circle of 16 px radius. (Proposed)
- **Long press** (framework `onLongPress`, 500 ms, 8 px of tolerance): the touch replacement of the double click and of the right click. In the timeline it opens a clip, adds a clip on an empty lane, opens a marker, adds a marker on the ruler and removes an automation point. The system menu of a long press is never shown on these controls. (Proposed)
- **Pinch in the timeline:** two fingers zoom the time around the point between them; while they move the lanes are only stretched with a transform (rebuilding them would lose the touch, whose target must stay in the page), the zoom is applied when they lift. One and two fingers scroll the editor natively; the page itself never zooms (`touch-action: pan-x pan-y`). (Proposed)
- **Touch mode** (`src/renderer/preferences/touch-mode.ts`, Application settings): automatic (on when the main pointer is a finger, `pointer: coarse`), always or never, saved per device (`backshade.touchMode`) and applied to every window at once with the class `touch-mode` of the document (framework `base/_touch.scss`): keys and section tabs 48 px high (large keys 64 px), square keys 40 px, fields 48 px, list rows 48 px, clip edges and fade handles of the timeline 16 px. (Proposed sizes)
- **Tests:** touch is tested with the touch emulation of Chromium; the automatic touch mode turns on under emulation and moves the layout, so coordinates must be read with the emulation on.

### MIDI layer: input (16.2a)

Built on 2026-11-27; the order (input first, then feedback, monitor and profiles) and the learn key were decided by the human.

- **Ports:** the hidden playback window, opened at start, hosts Web MIDI (`src/renderer/playback/midi-host.ts`): it reports the inputs and outputs, again at every plug or unplug, and passes the bytes of every input message to the engine (`midiDevices`, `midiMessage` of the playback protocol). The MIDI permission is granted only to the windows of the application; recent Chromium asks `midiSysex` for every Web MIDI access, so it is granted to them too, while the application asks without system exclusive messages. (Confirmed)
- **Mappings** (`src/shared/midi/midi.ts`, `midi` in `show.json`): message (device name, note, control change, program change or pitch bend, channel, number), target and mode (key or level). Targets are the links of the grid widgets (scenes, chasers, cues, masters, groups, DMX channels, desk commands, audio, timers) plus the timeline transport (play and pause, stop, Go, Back). Saved in the show with the device name, so each workstation keeps the mappings of its own controllers in the same show. A message has one target: learning it again replaces the old mapping. (Confirmed)
- **MIDI learn** (decided by the human): the MIDI key of the top bar (Lucide `piano`) turns learn on only with a long press of 800 ms, while a ring fills around the icon (framework `HoldKey`); a short press, or Escape, turns it off. While learning, the controls that MIDI can drive are outlined with a dashed line (mapped ones solid, the chosen one red); touching one chooses it without using it (`markMidi`, attribute `data-midi`, interception in the capture phase), and the next message of a controller is tied to it. Messages do not run actions while learning. The key is shown to who may change the show. (Confirmed key, Proposed outlines and the rest)
- **Engine** (`src/core/midi/`): `parseMidi` reads the messages; `MidiActions` runs the targets through the router, like requests of the interface (every window follows and the access of the operator is checked); `MidiEngine` keeps the ports, learn and the pickup. Learning, deleting and clearing mappings need an administrator. (Proposed)
- **Pickup:** a level mapping moves its target only after the control comes within 3 % of the current level, or crosses it; when the level is moved elsewhere by more than 2 % the control must pick it up again. (Proposed values)
- **Controls marked** so far: Preset A faders and flash keys of the console, masters and grand master (console and output), full on, blind, home, blackout, memory keys, cue keys, audio transport, timer commands, timeline play and stop, Go and Back of the markers panel, grid keys and levels. Preset B faders are not mapped (the grid links drive Preset A). (Proposed)
- **Settings:** the MIDI panel of the show settings lists the connected controllers and the mappings by device, with delete keys.
- **Demo show:** no mappings, since they depend on the controller of each workstation.

### MIDI layer: feedback, encoders, Show Control and monitor (16.2b)

Built on 2026-11-27.

- **Feedback** (`src/core/midi/midi-feedback.ts`): about ten times per second the state of every mapping is read (once per method for all of them, `MidiActions.batch`) and only the changes are sent, to the output port with the same name as the input of the mapping (playback command `midiSend`). Keys send their on state (note or control change, 127 or 0): scenes and chasers on, blackout, full on, blind, timeline playing (Go lit while waiting in go mode), audio playing or paused, timers running, groups and channels above zero; cue keys have no state. Levels send their value (control change, pitch bend for motorized faders). A level moved from the controller is not sent back for 400 ms, so a motorized fader never fights the hand. (Proposed: same port name, rates and states)
- **Echoes:** a message equal to one sent less than 100 ms before to a port of the same name is ignored, so loopback ports and controllers that echo never press keys by themselves. (Proposed)
- **Endless encoders:** a level mapping on a control change has an encoding, chosen in the MIDI panel: absolute, relative in two's complement (1 to 63 up, 127 down to 65 down) or relative with offset 64; a step moves the level by 1 %. (Proposed step)
- **MIDI Show Control** (`parseMsc`): when it is on in the MIDI panel, MSC commands for lighting (command formats 01, 02 and all) sent to the device ID of the show (0 to 111) or to all (127) act on the cue list: Go (to the cue with the given number, when there is one), Stop pauses, Resume goes on after a pause, Reset and Go off release. Saved in `midi.msc` of the show. Web MIDI is asked with system exclusive messages for this. (Proposed)
- **Profiles** (16.2.7, decided by the human on 2026-11-27 after the sources of most controllers could not be verified): `src/shared/midi/midi-profiles.ts`. A guided profile lists the controls of a controller in order with their role (masters A, B, scene, grand, then groups for faders; scene and chaser places for pads and keys; cue Go, Back, Pause, Release, blackout, full on, timeline play and Go for command keys) and the LED value of its keys when the maker documents it (APC mini mk2 green 87, from the Bome forum LED map; Launch Control XL green 60, from its Programmer's Reference); the MIDI panel opens a dialog that asks to touch each control and learns it, so templates and firmware do not matter. Profiles: Akai APC mini and mk2, Novation Launchpad, Novation Launch Control XL, Korg nanoKONTROL2, Behringer X-Touch Mini. Places without a scene, chaser or group in the show are left out. (Proposed layouts)
- **Mackie Control profile:** automatic for a chosen device, from the Mackie Control MIDI map (rncbc.org): strip faders (pitch bend, channels 1 to 8) on groups 1 to 8, master fader (channel 9) on the grand master, V-Pots 1 to 3 (control changes 16 to 18, sign and magnitude, a new encoding) on masters A, B and scene, Select (notes 24 to 31) and Mute (16 to 23) on scenes 1 to 16, Solo (8 to 15) on chasers 1 to 8, transport notes 91 rewind Back, 92 fast forward Go, 93 stop, 94 play, 95 record Release. Motorized faders follow with the pitch bend feedback. The LCD displays and the V-Pot rings are left out: no verified source of their messages. (Confirmed numbers, Proposed roles)
- **MIDI timecode** (9.5, 2026-11-27): when it is on in the MIDI panel (port or any port, start timecode HH:MM:SS:FF at the rate of the show), the loaded timeline follows an incoming MTC (`mtc-reader.ts`, `timecode-chase.ts`): quarter frames (the time of the eight pieces plus two frames) play it from the same point and locate it again beyond 0.1 s of drift; 250 ms without quarter frames pause it; a full frame message while stopped moves the playhead. Rates 24, 25, 29.97 drop frame (counted as 30) and 30. Timecode messages are not shown in the monitor. (Proposed thresholds)
- **Monitor:** a key of the MIDI panel turns it on; the engine sends the messages received and sent in groups every 150 ms (`midi.monitor`), the panel shows the last 40 with time, direction, port and decoded message. It turns off when the panel closes.

## Text gobos

Requested by the human on 2026-11-23 (Phase 7.7), defined on 2026-11-26.

- **Presets of the show** (decided by the human): text gobos are saved in `video.gobos` (`src/shared/video/text-gobo.ts`); a layer uses a preset as its source (`{ kind: 'gobo', gobo }`), so a change of the preset shows on every layer and in the recorded scenes. Deleting a preset leaves its layers empty.
- **Settings:** text (several lines), font (generic families and common fonts), weight (regular or bold), size and outline as parts of the output height, colors, alignment, position, rotation; gobo look: shape mask (none, circle, or an image of the show media whose brightness lets the text through) with size and soft edge, focus (blur), prism of 3, 5, 6 or 8 facets with spread; animations: scroll, rotation, fade, type-on, with speed and direction; countdown for a duration (from when the gobo appears) or to a time of the day.
- **Dynamic texts as placeholders** (decided by the human): `{cue}` (current cue, its note or scene name), `{song}` (audio item playing), `{clock}`, `{timecode}` (shows its empty value until the shared clock of Phase 8.5), `{countdown}`. The engine sends the live data to the output windows with the composition.
- **Drawing** (`src/renderer/video/gobo-renderer.ts`): a canvas per gobo layer drawn every frame at the size of the composition, with a transparent background over the layers below; fonts are the system fonts, so the look can differ between computers (fonts in the show media can come later).
- **Editor in the Video section** (decided by the human): Text gobos panel with one key per preset and the editor with an animated preview (sample cue and song names); changes are saved a moment after the last one. The monitors of the Video section show `{cue}` and `{song}` empty (proposed).
- Shown in the 3D stage and in the pixel mapping with Phases 13 and 14.

Status: Confirmed (presets, editor in the Video section, placeholders), Proposed (canvas drawing, prism and animation formulas, system fonts only, empty live texts in the monitors).

## Timer screens

Requested by the human on 2026-11-26 (Phase 7.8): screens of the current time and countdowns, useful in live shows.

- **Kinds** (decided by the human): current time (seconds and date optional), countdown for a duration, countdown to a time of the day, stopwatch.
- **Presets of the show** (`src/shared/video/show-timer.ts`, `video.timers`), used by layers like the text gobos (`{ kind: 'timer', timer }`): label above the digits, font, colors normal, warning (a number of seconds before the end) and end, background color or transparent.
- **At zero** (decided by the human: a choice per timer): count on with a minus sign or stop at zero; the digits can flash after zero.
- **Live state** (`src/core/video/timer-clock.ts`): countdowns and stopwatches are started, paused, reset and changed by one minute; the state (running, time counted, change, wall clock time of the state) is sent to the output windows, which move the digits on with their own clock. States belong to the running session. Countdowns to a time and clocks follow the wall clock.
- **Controls** (decided by the human): the Timer screens panel of the Video section (preset keys, new timer by kind, editor with live preview, start or pause, reset, plus and minus one minute) and the grid (keys with a timer command, monitors showing the time).
- **Drawing** (`src/renderer/video/timer-renderer.ts`): large digits fitted to the width, label above, date below; the date follows the interface language (output windows read it from the same storage).

Status: Confirmed (kinds, choice at zero, controls in the Video section and the grid), Proposed (one minute changes, colors and layout, flashing every half second).

## Timelines

Defined with the human on 2026-11-26 (Phase 8), after the reference rendering `docs/design/timeline.png`. Editing works as in an audio workstation (requested by the human; reference products are not named in the project).

- **Several timelines per show** (decided by the human), saved in `show.json` under `timelines` (`src/shared/timeline/timeline.ts`): name, tempo (bpm), beats per bar, length; tracks and markers. Times are in seconds; the ruler shows bars and the displays show time (timecode of the show rate), bar (bar.beat.sixteenth) and tempo (decided by the human: bars and seconds).
- **Free tracks** (requested by the human): added, removed, moved by dragging their header (between tracks, or into a folder), grouped in folder tracks that open and close (a deleted folder gives its tracks to its own parent), muted (also through their folders), with their height (32 to 256 px, multiple of 8). Kinds: lights (clips of scenes and chasers), audio (clips of audio files, output device and volume per track), video (clips of videos, images, gobos and timers on an output and layer), automation (curve for a master, a group or a scene), folder.
- **Clips:** start, length, offset into the file, fades, name (empty for the name of the source). In the editor: select (Shift or Ctrl add), move (also to another track of the same kind when only one track is selected), resize from the edges (the start edge moves the offset), fades from the top handles, double click to change, double click on an empty lane to add, snap to bars, beats, half and quarter beats, seconds or frames. Keys: Space play or pause, Delete removes, Ctrl+Z and Ctrl+Shift+Z (or Ctrl+Y) undo and redo, Ctrl+D duplicates, S splits at the playhead, Home goes to the start; Ctrl and the wheel zoom the time.
- **Automation:** points added with a click, moved by dragging, removed with a double click; straight lines between points (`curveValue`).
- **Editing session** (`timeline-session.ts`): the interface edits a copy and sends the whole timeline (`timeline.save`), checked by the engine; undo and redo keep up to 100 steps per window.
- **Shared clock and player** (`src/core/timeline/timeline-player.ts`, 8.5): one timeline loaded at a time; play, pause, stop (to the start, clips leave the outputs), locate, loop (over the selected clips, or four bars from the playhead). While playing, every 25 ms: light clips set the level of their scene or chaser in the memory player (`setClipLevel`, a fade of every channel, scaled by the scene master; clips play lights only, the audio and video of their scenes are not started); audio clips play on the bus of their track in the playback window (`timeline-audio.ts`, a bus per audio track with its device and volume); video clips take their output layer over the program (`VideoEngine.setTimelineLayer`); automation sets masters, groups and scenes (the last value stays after stop). The state is sent with the wall clock time, so every window moves the playhead and the timecode display of the top bar with its own clock.
- **Go mode:** options of the player already sent to the interface; stop markers pause the playback in go mode exactly at their time (fixed on 2026-11-27: the pause added the time passed since the marker); timelines written by hand with 8.7 (below).
- **No recording of live actions** (decided by the human on 2026-11-29, replacing the recording of 8.7): nothing played live (scenes, chasers, cues, faders, audio player, video Take) is written on a timeline; a timeline is written by hand. Removed: the record key, the armed tracks (`armed` is dropped from older files when read), the recorder (`core/timeline/timeline-recorder.ts`), `timeline.setRecording` and `recording` in the player state. It must not be proposed again, also for the Direction timeline (Phase 25). (Confirmed)
- **Waveforms** (8.4, 2026-11-27): the interface reads the audio file from the show media and decodes it once with Web Audio (`OfflineAudioContext` at 11025 Hz, light on memory), keeping 100 peaks per second (highest level of every channel) in memory for the running session (`audio-peaks.ts`); the key of a file includes its size and date, so a replaced file is read again. Each audio clip draws the part of the file it plays (from its offset, for its length) as a shape mirrored around the middle line, about one point every 2 px (`clip-waveform.ts`). Peaks are not saved in the show (proposed).
- **Go, Back and markers panel** (8.6, decided by the human on 2026-11-27): the markers are the cues of the timeline, there is no separate cue list. A panel beside the editor (`marker-panel.ts`) shows the next stop marker, a large Go key, a Back key and the list of the markers (name, time, stop; a row moves the playhead there, its key opens the marker dialog); the marker passed last has the accent color, the next stop the armed bar. Go and Back are actions of the engine (`timeline.transport` with `go` and `back`), so the grid and the remote clients can use them later. Go plays (in go mode up to the next stop marker) and does nothing while playing, so a double press never skips a part of the show (proposed); Back moves the playhead to the previous marker, or to the start, playing or paused as it was, and while playing it skips the marker passed less than one second before (proposed).
- **Markers** (8.4, 2026-11-27): shown in the lower half of the ruler, under the bar numbers (the loop is a band over the whole ruler height). Added at the playhead with the Marker key (Lucide `flag`) or the M key, or with a double click on the ruler (snapped), named "Marker N"; dragged to move (with snap); a press without dragging moves the playhead to the marker; a double click opens the marker dialog (name, time, in go mode play through or pause here, delete). Every change goes through the editing session, so it can be undone.

Status: Confirmed (several timelines, free tracks and folders, editing as in an audio workstation, bars and seconds; recording of live actions removed on 2026-11-29), Proposed (colors per kind, header layout, keyboard shortcuts, clips without media of their scenes, last automation value kept, waveform decoding and peaks kept in memory, marker interactions and ruler layout, Go ignored while playing, Back grace time, markers panel layout, only changes recorded, clips added at the end of a pass, point thinning, mute key in orange).

## Localization

Backshade is multilingual and modular (decided by the human on 2026-11-23). Translator guide: `docs/localization/README.md`.

- **Reference and default language: English** (`en`). Italian (`it`) is included. Keys are typed from `en.json`: a wrong key in `t()` is a compile error.
- **Language packs:** one JSON file per language, `<code>.json`, with `meta` (`code` equal to the file name, `name` in the language itself, `formatVersion` 1) and `messages` (the texts, grouped by area, keys in `camelCase`).
- **Included packs:** `app/src/locales/`. `scripts/build-locales.mts` (part of `npm run build`) checks `meta`, allowed characters and the same keys as `en.json`, then copies them to `dist/web/locales/`.
- **Packs installed by the user:** `locales/` in the user data folder (`app.getPath('userData')`, for example `~/.config/Backshade/locales`), created at startup. They survive application updates and need no administrator rights. A user pack with the same code as an included one replaces it. Invalid packs are ignored with a console warning.
- **Discovery:** the engine (`src/core/locales/locale-registry.ts`) scans both folders at every request; the app protocol and the web server (`src/core/web/locale-routes.ts`) serves `/locales/index.json` (code and name of the available languages) and `/locales/<code>.json`. New packs appear when the interface is reloaded, without restarting. The remote web server will use the same addresses.
- **Missing texts:** a text missing from the active language is taken from English, so partial packs work.
- **Choice of the language:** saved **per device** (`localStorage`, key `backshade.locale`), so each workstation and each remote client can use its own language. Without a saved choice, the system language is used if available (also matching the base language, for example `it-IT` -> `it`), otherwise English.
- **Changing language:** `changeLocale(code)` saves the choice and reloads the interface, so every component is rebuilt with the new texts.
- The generic mechanism is in the TypeScript framework (`src/shared/framework/ts/i18n/`); the application part is `src/renderer/i18n/i18n.ts` (`initI18n()`, `t()`, `availableLocales()`, `currentLocale()`, `changeLocale()`).
- Placeholders use braces: `"Connected to {target}"` with `t('status.connected', { target })`.
- Texts are always inserted as text, never as HTML, and follow the typography rules: no uppercase-only text.

Status: Confirmed (2026-11-23).

## Distribution

- Packaging with `electron-builder`, publishing on GitHub Releases.
- Windows: NSIS installer and portable version. macOS: universal `.dmg` and `.zip`, signed and notarized. Linux: AppImage and `.deb`.
- **Do not use GitHub Actions**: builds run locally through npm scripts.
- Details in Phase 11 of `ROADMAP.md`.

Status: Confirmed.
- **Takeover (26.3.2, 2026-12-09):** the redundancy takes over 2 s (`TAKEOVER_MS`) after its link, that had been linked, closes (the client's own heartbeat silence is 7 s, so about 9 s from the real stop; a client that closes its project on purpose is also taken over: there is no goodbye message yet). `RedundancyManager.armTakeover` needs a standby engine with the copy open; it hands the engine to `handover` (set by `registerRedundancyService().onTakeover`) and stops itself. `SwitchableHardware` (core/platform/hardware.ts) is the hardware of a standby engine: empty until `activate(real)`; the sound player and USB DMX proxies remember what was asked (open, route, listeners, devices) and give it to the real ones at the switch; the video windows ask the hardware each time, so `video.sync()` at wake opens them. `EngineParts.wake()` activates the machine's hardware, lets the mixers and the output send again and starts the locale service. In `main/engine/engine-host.ts` everything bound to an engine (window/stage/multiview/remote-view services, close guard, IPC transport - now returns a detach function -, web server, discovery, Direction, Redundancy) lives in `bind(engine)`; at the takeover the engine of the machine is unbound and stopped FIRST (web server port, USB interfaces and sound device must be free), then the standby engine is woken, bound and the pages reload (as when a project opens). The copy then runs as an ordinary project (same id, operators and PINs, so the Direction links again by itself). Known limits: sounds that were playing on the client do not resume at the takeover (the playback proxy drops commands while in standby); audio devices and video windows open after the wake, not instantly; the copy is the last saved version plus the live state of 1 s ago. Checked headless: client stopped, handover after 2.2 s, outputs off before wake and on after, scene at 0.7. (Proposed)
- **Client coming back (26.3.3, 2026-12-09, decided by the human: automatic, and the project itself becomes the redundancy):** when a redundancy links to a client, `RedundancyLinks.hello` keeps the PIN it entered with `writePin(project id, project id, pin)` in direction-pins.json of the client (kept in clear on this computer, like the other PINs). `ReturnWatcher` (core/redundancy/return-watcher.ts, started by `registerRedundancyService`) searches the network every 5 s while the open project is a client (not Direction, not redundancy) with that PIN saved; when exactly one instance has the same project id, is directing and is not a redundancy, it does `setContexts(['redundancy'])` and `setRedundancy` toward it, and the `RedundancyManager` links with the saved PIN and starts copying. The contexts it had stay in the project. Checked headless with a fake search. (Proposed)
- **Ordered redundancies (26.3.4, 2026-12-09):** the client tells each linked redundancy its place with a `{type:'rank', rank}` notice (RedundancyNotice; sent on every change of the list, `RedundancyLinks.told`). The `RedundancyManager` waits `TAKEOVER_MS + (rank - 1) * RANK_STEP_MS` (2 s + 4 s per place) after the link is lost; then `decide()` searches the network first: if the project is found (the client is back, or a redundancy before took over) it follows it instead of taking over. A better place is applied only after the link lasted `RANK_SETTLE_MS` (3 s), because a client that stops closes its links one by one and each redundancy would see itself move up just before losing the link. Checked headless with a client and two redundancies: the first takes over at 2 s, the second stays and links to the one that took over. (Proposed)
- **Redundancy of the Direction (26.4, 2026-12-09, decided by the human):** a Direction project accepts redundancies on the same channel as a client (`RedundancyLinks`, which refused only redundancy projects); the redundancy no longer skips Directions when it searches the network. The Direction sends a `{type:'pins', pins}` notice (project id -> PIN of its directed clients, `DirectedProjects.pins()`, `RedundancyLinks.setPins`, wired in engine-host) at the link and every 15 s with the files reminder; the redundancy keeps them with `writePin(<project id of the Direction>, client id, pin)`, which is where `DirectedProjects` of the copy (same project id) looks. At the takeover `EngineParts.wake()` also pauses the timeline (the clients go on by hand, the operator plays again) and the new Direction links the clients by itself once they have let go of the old one (their silence limit is 7 s). The `ReturnWatcher` now also covers a returning Direction. Checked headless: Direction with one client, redundancy of the Direction, Direction stopped: takeover after 2.1 s, PIN received, client linked again. (Proposed)
- **Ramps and commands by hand (25.4.1, 2026-12-09, decided by the human):** a Direction never opens or closes the projects of its clients (they open them themselves). Fades of light clips and the curves of automation tracks of clients are sent as timed ramps: directed methods `automation.ramp {target, from, to, seconds}` and `automation.stop` (registered by the timeline service on every engine; `Ramps` in core/timeline/ramps.ts runs them with a 40 ms timer, a new ramp on the same target replaces the old one, `from === to` or 0 seconds sets at once; target is an automation target or `{kind:'chaser', id}`). `RemoteClips` now plans "pieces" (a clip, or a segment between two points of a curve) with steps at instants, a catch-up for a playhead already inside, and a release: a scene or chaser clip with fades is a ramp 0 to 1 at its start, 1 to 0 at its end minus the fade out, and 0 at its end (a ramp to level 0 stops the memory; without fades it is still setActive); a jump into a fade or a segment ramps from the value at the playhead for the time left; before the first point and after the last one a curve is set to the value of the point. The key "By hand" of the Timeline section opens `hand-dialog.ts`: for the linked client chosen, keys for scenes and chasers (on/off), cues, audio items and playlist, video presets (preview) with take, mixer scenes (asks the number), all through `direction.send`. Checked headless: planner output of a clip with fades plus a curve, ramp on a client (0.08 at 100 ms, 1 at the end, stop keeps the value). The dialog was not looked at by eye. (Proposed)
- **Clean-up of the old architecture (2026-12-09):** a search for what the master and node sessions, the show threads and the 3D stage video screens left behind removed: `withStamp` and the shared stamp of `command-stamp.ts` (the seed is now random per start), `OutputEngine.setUniverseFilter`, the gate of the `EventBus`, `ShowSession.adopt` and `resume`, `OutputRuntime.replica`, the method `video.getOnAir` with `VideoEngine.onAir`, the unused `CONNECTION_PROBLEMS` and `COPY_RETRIES`, the nested-client release of the edit locks (`client/...`), and the styles `machine-table`, `open-shows`, `copy-problem`, `stage-composition`; comments that spoke of master, node, thread or core alone now speak of client, redundancy or headless engine. `NO_HARDWARE` stays: the standby engine and the headless tests use it. The words "node" of Art-Net (real nodes of the protocol) stay. (Proposed)
- **Clean-up, second pass (2026-12-09):** the identifiers exported by every file deleted in the removal of the master and node sessions (commit f4e9bb2) were searched in the current code: only `CopyProblem` and `CopyProblemKind` survive, reused by the copy a redundancy keeps. Also removed: 14 unused translation keys (`shell.logo`, `sections.stage`, `sections.placeholder`, `status.connected`, `status.disconnected`, `playback.title`, `playback.back`, `attributes.zoom`, `output.title`, `output.fixtureCount`, `output.monitorUniverse`, `deskConsole.noShow`, `redundancy.title`; the two `mapping.add*` ones are used) and 18 exports that nothing used (the `EMPTY_*` defaults of the show parts, `DEFAULT_OUTPUT`, `FULL_CROP`, `VideoTransition`, `isLevelTarget`, `isFixtureId`, `snapRotation`, `translateKey`, `deleteModel`). The compiler checks the translation keys written in full, so a key removed by mistake would not build.
- **Network demos (27.2, 2026-12-09):** the identifier of a project stays what ties a file of definitions to its client (decided by the human: after a preprogramming, a client whose id does not match is not associated). A template made to be used in a network says `"keepIdentity": true` (and `"pin": "0000"`) in its template.json: `show.create` then keeps the id, contexts and operators of the template (`ShowSession.create` takes null for them), signs in its first operator with that PIN, and the new-project dialog does not ask for contexts and operator (it shows a note instead); `contexts` and `operator` are optional in the request. Included templates: `demo-lights`, `demo-audio`, `demo-video`, `demo-gobo` (clients, cut from the complete demo, each with its own fixed id), `demo-direction` (directs the four clients with their definitions already stored, and a timeline with a track for each: scenes with fades, a group automation, playlist items, mixer scenes, video presets) and `demo-redundancy` (empty, to follow a client); operator Demo with PIN 0000 in all. One copy of each per computer, since the id is the same. The complete `demo` template stays. Generated from the complete demo with throwaway scripts (not kept). Checked headless: the four clients and the Direction made from the templates, the four associated with PIN 0000 with no duplicate projects, the timeline played (scene fade, playlist item) and stopped. (Proposed)
- **EFX engine (17.1, 2026-12-09, decided by the human):** an EFX is not a memory kind: it has its own `EfxPlayer` (core/efx) and its own service (`efx.get`, `efx.set`, `efx.getState`, `efx.setActive`, `efx.stopAll`, events `efx.changed`, `efx.stateChanged`), active only with the Lights context. Saved in show.json under `efx` (`ShowEfx {efx, shapes}`, 12 slots). Each EFX uses a group or a saved selection of fixtures (groups first, then fixtures). It writes to `DmxMixer` with the source `efx:<id>`; pan and tilt are LTP so a running EFX holds them; 16-bit through the fine channels. The size fades in and out; the centre is either the position the fixtures have when it starts (read from the mixer without the EFX source) or a fixed one. Speed is in cycles per minute or follows the shared tempo (beats). Memories with a bank of 12 keys, grid, MIDI and Direction come in 17.5.
- **EFX shapes of the user and presets (17.3, 2026-12-09):** `ShowEfx` has `shapes` (id, name, 3 to 64 points on the square -1..1, `smooth` = Catmull-Rom curve through the points) and `presets` (up to 32: all the parameters of an EFX except slot, fixtures and groups). An EFX uses a shape of the user by putting its id in `shape`; invalid shapes and presets are dropped on read. Applying a preset is a copy of its parameters into an EFX done by the editor, there is no engine method for it.
- **EFX started like the other memories (17.5, 2026-12-09, decided by the human):** a grid link `efx` (key toggles, monitor shows On/Off, no fader), the same target in MIDI mappings; light tracks accept clips with source `{kind:'efx', id}`: the EFX is on from the start of the clip to its end (the fades of the EFX itself apply, not the fades of the clip) and the local `TimelinePlayer` starts and stops it through `setEfx`; for a client track `RemoteClips` sends `efx.setActive` (in `DIRECTED_METHODS`) and the client lists its EFX in `definitions.lights.efx`. `Scene.efx` (up to 12 identifiers) starts EFX when the scene goes on and stops them when it goes off (set in the scene dialog, `memories.updateScene` with `efx`). The live picture has `efx` (identifiers on); a redundancy that takes over starts them at full size from the start of the path, because the picture carries no phase.
- **EFX editor (17.6, 2026-12-09):** the EFX panel is in the Console section after the cue list (`efx-panel.ts`, bank of 12 keys, MIDI-markable); the dialog (`efx-dialog.ts`) reads and writes through `efx.get` and `efx.set` as read-modify-write of the whole `ShowEfx`, so two operators editing different parts do not overwrite each other (the lock is `efx:<id>`, section 'console'; the shapes dialog locks `efx:shapes`). Only moving heads, scanners and fixtures without a category are listed as heads. The path maths (`efx-math.ts`) is in shared/efx so the preview in the dialog draws exactly what the engine plays. `PathEditor` (framework, closed path on the square -1..1 with handles, marks and a drawn line) is the generic control behind the preview and the drawing of shapes. Deleting a shape sends the EFX that used it back to the circle.
- **EFX in the demos and in the import (17.7, 2026-12-09):** the EFX of the templates have fixed identifiers (`demo-efx-circle`, `demo-efx-eight`, `demo-efx-heart`) so the Direction demo can place the clip of `demo-efx-eight` on the light track of its client and list the three in the cached definitions. The import has the kind `efx` in the category `efx`: it needs the fixtures and groups it moves, collides on the slot (add moves it to the first free slot, replace keeps the identifier of the EFX replaced), brings the shape of the user it uses unless the show has a shape with the same identifier, and a scene imported starts only the EFX imported with it.
- **OSC control surfaces (16.3.1, 2026-12-09, decided by the human):** mappings with learning, like MIDI, and feedback to the surface. `ShowOsc {surfaces, mappings}` in show.json under `osc` (`shared/osc/osc.ts`): a surface has a name, the UDP port it sends to on this workstation (`listenPort`, unique) and the address and port it listens on for the feedback; a mapping ties (surface, address) to the same `MidiTarget` as MIDI, in mode button or level. `OscInput` opens one dgram socket per surface and sends the feedback from the same socket; `parseOsc` reads messages and bundles (value of the first numeric argument; true/false as 1/0; no argument is a trigger); `OscEngine` runs press (value above 0 down, 0 release) and level (0..1) through `MidiActions`, and sends the state about 10 times per second only when it changes (a level moved from the surface is not sent back for 400 ms). The learn mode is the one of the MIDI layer: `MidiEngine.takePending()` hands the control chosen to the OSC mapping that receives the next message. A standby engine opens no port until it wakes. The actions run as the operator who entered on this workstation, like MIDI. No dependency.
- **Stream Deck (16.3.2, 2026-12-09, decided by the human: our own component, no dependency, second generation family):** the playback window hosts the devices over WebHID (`renderer/playback/hid-host.ts`, with the few WebHID types written there because the TypeScript library has none); the main process grants the `hid` permission and lists only Elgato devices (vendor 0x0fd9) of the internal windows without asking (`setDevicePermissionHandler`). The protocol is pure functions in `shared/hid/stream-deck.ts` (input report 1 with the kind 0, the number of keys on two bytes then a byte per key; output report 2 with the 7 byte header 0x07, key, last, length, page, 1016 bytes of JPEG per report; feature report 3 for brightness 0x08 and reset 0x02; JPEG turned by 180 degrees), checked with simulated tests only. Models: 0x006d, 0x0080, 0x00a5 (5x3, 72 px), 0x006c, 0x008f (XL 8x4, 96 px), 0x009a (Neo 4x2, 96 px; its flip is unverified). `ShowHid {mappings}` in show.json under `hid` (device name, key from 0, target); learn shares the MIDI mode (`takePending`); `HidEngine` computes the faces about five times per second (text of the target from `targetLabel`, in English, lit when the target is on) and sends only the changes; the playback window draws them on a canvas and sends the JPEG. Two devices of the same model are told apart by the order they were found. The Elgato application must be closed: one program at a time holds the device.

## Responsive layout (10.3)

- Breakpoints: 1024 px (tablet) and 720 px (phone), all in `app/src/renderer/styles/shell/_responsive.scss`. Below them the top bar and the status bar scroll sideways, the status text and credit are hidden, panels flow in columns and wrap their rows; the preset strips keep a fixed column width and scroll sideways. Clickable list rows never shrink (`flex-shrink: 0`), so a scroll container scrolls instead of overlapping rows.

## Accepted limits of the redundancy (2026-12-09, decided with the human)

- PINs (the operators of the clients a Direction directs, and the PIN of an operator kept by a client to follow it back) are kept in clear in the data folder and the Direction PINs travel in clear on the local network: they only tell the operators apart, they hide nothing delicate. (Confirmed)
- The lost-link notice waits 3 seconds to ignore the temporary link of an association; the copy is the last saved version plus the live state of 1 second ago; audio devices and video windows open after the wake, not instantly. (Confirmed)
- A client that comes back becomes a redundancy only if the other instance already directs; if it comes back first the Direction finds two instances and the operator chooses. The second redundancy takes over 4 seconds after the first would have. The client does not tell the places of the redundancies behind it when a place is gone: they keep their number until the client tells them again. (Confirmed)
- Public API methods nothing calls (`locks.list`, `fixtures.validate`) and the event `definitions.changed` stay for remote clients; to be decided at the final review. (Proposed)
- Commands of a Direction that falls during the takeover for clients not yet linked again are lost: the clips already running on the clients go on, what comes next is sent once the client is linked. (Confirmed)
- Redundancy heartbeat: a ping every second, 3 seconds of silence (a Direction link keeps 2 and 7 seconds), then 2 seconds of wait. A client that quits or closes its project tells the redundancies (`bye`) and none takes over. (Confirmed)
- Returning to a client: a project that followed the instance that took over keeps the contexts it had (`returnContexts` in the redundancy of show.bsd) and the Redundancy section has a key to go back to them. The project settings list the redundancies linked to a client or a Direction. (Confirmed)
