<p align="center">
  <img src="assets/logo.svg" alt="Katadacho logo" width="120" />
</p>

<h1 align="center">Katadacho</h1>

<p align="center">
  A Dynamic Island for your desktop: system controls, live stats, clipboard history, an app launcher,<br />
  a Pomodoro timer and notifications, in one pill at the top of the screen.
</p>

<p align="center">
  <img alt="Windows 11" src="https://img.shields.io/badge/Windows-11-0078D4?logo=windows11&logoColor=white" />
  <img alt="Linux" src="https://img.shields.io/badge/Linux-X11%20%7C%20Wayland-FCC624?logo=linux&logoColor=black" />
  <img alt="Tauri 2" src="https://img.shields.io/badge/Tauri-2-24C8DB?logo=tauri&logoColor=white" />
  <img alt="MIT license" src="https://img.shields.io/badge/license-MIT-green" />
</p>

<p align="center">
  <img src="docs/images/pill.png" alt="The collapsed island with Spotify track details, a live waveform and the time" width="420" />
</p>

<p align="center">
  <img src="docs/images/controls.png" alt="The Controls tab: media player, Wi-Fi, Bluetooth, brightness and volume" width="760" />
</p>

> **Status:** version 0.1.0, in active development. Windows 11 is the main platform; Linux works and is
> tested on Fedora. macOS is not supported yet.

## Contents

- [Features](#features)
- [The mascot](#the-mascot)
- [Claude Desktop integration](#claude-desktop-integration)
- [Platform support](#platform-support)
- [Installation](#installation)
- [Building from source](#building-from-source)
- [Usage](#usage)
- [Privacy](#privacy)
- [Architecture](#architecture)
- [Testing](#testing)
- [Known limitations](#known-limitations)
- [Contributing](#contributing)
- [License](#license)

## Features

The island lives at the top of the screen as a small pill. Hover it (or click it) and it opens into a menu
with a row of tabs. Transparent areas let clicks through to the windows below, so it never gets in the way.

### Controls

Volume and output device, brightness (laptop panels and external monitors over DDC/CI), Wi-Fi and
Bluetooth, and media playback with album art, seek bar and play, pause, next and previous.
The player picks up colors from the cover. The closed pill shows the title and artist for Spotify Desktop.

#### Live lyrics

Play a song and choose **Controls → Lyrics → Spotify only**. Choose **All players** instead for a browser
or another desktop player. The player highlights the current line. Click a line to jump to that point
if the player supports seeking. Click **Lyrics** again to turn lookups off.

With **Media in the pill** enabled, the current line stays visible during playback, even past the
auto-hide delay. Game mode and notifications still take priority. You can change both lyric settings
under **Settings → Island**.

Lyrics are off by default. Katadacho uses the active system media session and looks up the title and
artist on LRCLIB. The service has its own catalog, so a song with lyrics in Spotify may have no timed
match here. In that case the pill keeps showing the track details.

<p align="center">
  <img src="docs/images/player.png" alt="The Spotify player with a highlighted lyric between the previous and next lines" width="760" />
</p>

The **mixer** sets the volume of each app on its own, with the app's real name and icon. Apps that open
several audio streams (a browser, a voice chat) get a single slider.

<p align="center">
  <img src="docs/images/mixer.png" alt="The mixer: one volume slider per app, with its icon" width="760" />
</p>

### Dashboard

CPU, RAM, GPU and disk in real time with history, network and disk throughput, the top processes grouped
by app (with a button to end them), a built-in speed test, and a RAM cleaner.

<p align="center">
  <img src="docs/images/dashboard.png" alt="The Dashboard tab: usage rings, memory cleaner, network, top processes and speed test" width="760" />
</p>

### Live Activities

The pill shows progress during phone transfers and Katadacho updates. Click the chip to see all
running activities, then pin one to keep it in the pill. A percentage appears when the total size is
known. For a resumed transfer to a phone, progress covers the requested part of the file.

Two optional sources are available in **Settings → Live Activities**.

- **Browser downloads** shows the size of growing `.crdownload` and `.part` files in the system
  Downloads folder. An entry disappears when the file is renamed, removed or stops growing for 10 seconds.
- **Builds and installers** shows elapsed time since Katadacho spotted a supported tool, including
  Rust, C/C++, Java compilers, Ninja, Windows Installer, Setup and dpkg. Workers of the same type share
  one entry. Detection uses process names, so short jobs can be missed and an open installer can show
  up while waiting for input.

<p align="center">
  <img src="docs/images/activities.png" alt="Progress for a phone transfer, a download, a Rust build and an installer" width="760" />
</p>

### Day

- **Weather** now and for the next four days, in the city you choose.
- **Calendar** from its secret iCal link (Google, Outlook, iCloud and others have one): a month view, the events
  of the day, and a reminder 10 minutes before each one.
- **Mail:** the number of unread messages in your inbox, over IMAP with an app password (Windows only for now).

### Claude chat

Ask Claude something without leaving what you are doing. It uses the Claude Code CLI installed on your PC and
your own account. Claude has no tools here: it cannot see your files or your screen.

### T3 Code

If [T3 Code](https://github.com/pingdotgg/t3code) is installed, the island follows its agents: a chip in the pill
shows how many are working, and a notification tells you when one finishes, fails or needs you. Connect it once in
the **T3 Code** tab, with a pairing link made in T3 Code under Settings, Sharing & access. Katadacho only asks to
read: it cannot answer, start or stop an agent. The access lasts 30 days (Windows only for now).

### Files and Smart Drop

Hold files over the island, then release them on a highlighted action. A quick drop keeps their paths
in the tray. Open an item, drag it into another app or use the sparkle button to bring back its actions.

<p align="center">
  <img src="docs/images/smart-drop.png" alt="Smart Drop with Compress to ZIP highlighted for a PNG image" width="760" />
</p>

- **Copy path** copies one full path per line to the system clipboard.
- **Compress to ZIP** packs files and folders into one archive. Live Activities shows progress as the
  files are read. Folder links and special files are rejected. The limit is 50,000 entries and 64 folder levels.
- **Convert** saves a single PNG as a JPEG with a white background, or a JPEG or BMP as a PNG.
  Images can be up to 128 MB and 32 megapixels, with a maximum of 16,384 pixels per side.
- **Send to phone** shares files with paired phones when the phone link is enabled. Dropping on
  the open Phone tab still sends directly.

ZIP files and converted images go to `Downloads/Katadacho` and appear in the tray. Existing files
keep their names and contents. Removing an item from the tray only removes the reference.

### Phone

The Android app in [`mobile/`](mobile) links your phone to the PC over the Wi-Fi, with no account and no cloud.
Turn the link on in Settings, Phone, then scan the QR code with the app and allow the phone on the PC. Only phones
you allow can connect, and you can remove one at any time. How the two talk is described in
[docs/phone-protocol.md](docs/phone-protocol.md).

- **Home** sends files to the PC (or share them from any app), downloads the files the PC shares, and shows what
  the PC is busy with: its Live Activities and the agents of T3 Code.
- **Monitor** shows the CPU, memory, GPU, disk and network of the PC, with the busiest apps, like the Dashboard tab.
- **Deck** is a grid of keys, like a Stream Deck: play or pause, previous and next track, volume, lock the PC, and
  the apps you pick on the PC. Turn it on in Settings, Phone, Deck. The phone only sends which key was pressed: it
  can never start anything you did not put on the deck.
- **Shared clipboard** sends the text copied on the phone to the PC, or takes the last text copied on the PC. Turn
  it on in Settings, Phone. Texts from a password manager or that look like a secret are never sent.
- **Notify me when closed**, in the menu of the app, keeps a lasting notification while it watches the PC. The phone
  then tells you when an agent of T3 Code needs you or finished, and when the PC shares a file.
- **A home screen widget** shows the PC, its CPU and memory, and the agents of T3 Code.

### Clipboard

An unlimited history of everything you copy (text, links, colors, code, images) with instant search,
filters, pinning, and one-click paste back into the previous window. Copies made from a password manager
are never saved, and secrets copied by hand (API keys, tokens) are hidden and erased after a few minutes.

<p align="center">
  <img src="docs/images/clipboard.png" alt="The Clipboard tab: search, filters and the history with a hidden secret" width="760" />
</p>

### Launcher

A fast launcher for your apps, files and folders, with fuzzy search, opened from anywhere with a global
shortcut (Alt + Space by default, or the Copilot key on Windows).

<p align="center">
  <img src="docs/images/launcher.png" alt="The Launcher tab with fuzzy search results" width="760" />
</p>

### Timer

Pomodoro (focus, short break, long break) and a plain countdown. While it runs, a chip with the time left
stays in the pill, and a sound plays at the end of each phase.

<p align="center">
  <img src="docs/images/timer.png" alt="The Timer tab during a focus session" width="760" />
</p>

### Focus modes and focus guard

**Work**, **Study**, **Sleep** and **Game** start a timer, hold back notifications, set distractions aside and
pause your music, as you choose for each mode.

The **focus guard** works on its own too. When you open something that distracts you (YouTube, TikTok, Instagram,
X, Reddit, Facebook, Netflix, Twitch, Discord or your own words), its window is minimized while you take a breath.
Then you decide: turn back, or go on for 5, 15 or 30 minutes.

### Note

One quick note, saved as you type. A line that starts with `[ ]` becomes a checkbox.

### Notifications and settings

Notifications from other apps appear as a banner in the pill, with a queue, an adjustable display time and
a list of apps to ignore. Each kind (apps, Claude, calendar, phone, updates) has its own rule: shown or not,
with a sound or not, also during a focus mode, also during games. **Game mode** hides the island while a game or
a video is full screen, and **lyrics** can follow the song in the pill. Everything is configurable: animation speed and delays, auto-hide, Pomodoro
durations, the mascot's behavior, launch at sign-in and the launcher shortcut.

### Appearance

Open **Settings → Appearance** to try Classic, Lagoon, Iris, Ember, Rose or Glacier. Click the preview
to expand and collapse a miniature island. Changes also apply to the real island and save automatically.

<p align="center">
  <img src="docs/images/settings.png" alt="The Iris theme with a live island preview, color pickers, effects, shape and opening controls" width="760" />
</p>

- Choose surface and accent colors using the swatches or six-digit hex codes. Very bright surfaces
  and dark accents are adjusted for readability.
- Adjust background opacity, blur and edge glow. Text and controls stay opaque. Blur softens the
  island's tint and any backdrop available to the webview. It never takes a screenshot of the desktop.
- Choose a pill, rounded rectangle or notch. Opening and closing can use a spring, a smooth transition
  or an instant change. The main animation switch and speed still apply.
- **Reset appearance** restores Classic and leaves your other settings alone.

## The mascot

Click the ghost in the expanded island or open **Settings > Mascot** to choose one of ten animated designs.
Preview all nine moods at full size and in the pill. Click the preview to make your ghost bounce.

Each design remembers its own tint, movement intensity and spring setting on this device. Set **Energy**
to **0%** to keep one ghost still, or turn off **Animations** for all of them. **Reset this design**
restores only the selected ghost.

Cosmos fills with stars as your timer runs, Origami unfolds when you drag files over the island, and
Aurora follows your accent color. In music mode, the ghosts move to a steady rhythm. On Windows they
also respond to the output volume measured by the existing audio meter.

<p align="center">
  <img src="docs/images/mascot-studio.png" alt="Mascot settings with ten ghost designs and a live mood preview" width="760" />
</p>

## Claude Desktop integration

Katadacho can act as a local [MCP](https://modelcontextprotocol.io) server for Claude Desktop, with no API
key. In **Settings**, under **Claude Desktop**, click **Connect**, then restart Claude Desktop. Claude gets
two tools:

| Tool | What it does |
|---|---|
| `notify_island` | Shows a notification in the island, for example when a long task finishes. |
| `ask_user_in_island` | Asks you a question with 2 to 4 answer buttons and waits for your choice. |

The bridge only listens on `127.0.0.1`, with a random port and a secret token.

## Platform support

| Feature | Windows 11 | Linux |
|---|---|---|
| Island, tabs, tray icon, launch at sign-in | Yes | Yes (see the Wayland note below) |
| Volume, output device, mixer | Core Audio | `pactl` (PipeWire or PulseAudio) |
| Brightness | WMI and DDC/CI | Backlight through logind, or `brightnessctl` |
| Wi-Fi and Bluetooth | Native APIs | `nmcli` and `bluetoothctl` |
| Now playing and media keys | System media controls | MPRIS |
| Clipboard history | Yes | Yes (X11 and Wayland) |
| Notifications in the pill | Yes, after granting access | Yes, read from D-Bus |
| RAM cleaner | Quick and deep | Deep only, asks for your password |
| Live waveform, idle and fullscreen detection, Copilot key | Yes | Not yet |

**Wayland:** the island uses the layer-shell protocol, so it stays pinned at the top of the screen on
compositors that support it, such as KDE Plasma, niri, Hyprland and Sway (tested on Sway). GNOME does not
support layer-shell: there the island is an ordinary window that the desktop may place elsewhere. Set
`KATADACHO_NO_LAYER_SHELL=1` to turn layer-shell off.

## Installation

Download the latest version from the [Releases](https://github.com/CrOwOleyy/Katadacho/releases) page:

- **Windows:** `katadacho_<version>_x64-setup.exe`. It bundles WebView2, so it works on a fresh machine, and
  installs for the current user without administrator rights.
- **Linux:** the `.AppImage` runs on most distributions (`chmod +x`, then run it). Use the `.deb` on Debian and
  Ubuntu, and the `.rpm` on Fedora.

The installers are not code-signed yet, so Windows SmartScreen may warn about an unknown publisher on first
launch: choose **More info**, then **Run anyway**.

### Updates

Katadacho checks for a new version at startup and every 6 hours, and tells you in the island when one is
out. Install it from **Settings, Updates**: the app downloads it, checks its signature and restarts. Pick a
channel there too:

- **Stable:** official releases only.
- **Beta:** a new test version each time the code changes, plus every official release. They may have bugs.

Updates start with the version after 0.1.0: if you run 0.1.0, install the next version by hand once.

## Building from source

### Requirements

| Tool | Version |
|---|---|
| Rust | 1.85 or later (the project uses the 2024 edition) |
| Node.js | 20.19 or later, or 22.12 or later (required by Vite) |
| pnpm | Recent |

**Windows:** Visual Studio Build Tools 2022 with the "Desktop development with C++" workload. WebView2 is
already part of Windows 11.

> Smart App Control blocks unsigned executables, including the one Cargo builds, and `pnpm tauri dev` then
> fails with `os error 4551`. To develop, turn it off in Windows Security, under App & browser control. This
> cannot be undone without reinstalling Windows.

**Linux:** WebKitGTK 4.1, GTK layer-shell and the usual build tools.

```bash
# Fedora (tested)
sudo dnf install webkit2gtk4.1-devel openssl-devel libappindicator-gtk3-devel librsvg2-devel libxdo-devel gtk-layer-shell-devel gcc gcc-c++ make
```

```bash
# Debian and Ubuntu
sudo apt install libwebkit2gtk-4.1-dev build-essential libssl-dev libayatana-appindicator3-dev librsvg2-dev libxdo-dev libgtk-layer-shell-dev
```

```bash
# Arch
sudo pacman -S --needed webkit2gtk-4.1 base-devel openssl libappindicator-gtk3 librsvg xdotool gtk-layer-shell
```

Only the Fedora list is tested; the other two follow the Tauri prerequisites.

At runtime, the Linux features call standard tools: `pactl`, `nmcli`, `bluetoothctl` and `pkexec` (polkit).
Optional: `xdotool` (X11) or `wtype` (Wayland) to paste automatically from the clipboard history, and
`wl-paste` or `xclip` to recognize password manager copies. A missing tool shows a clear message instead of
breaking the app.

### Run and build

```bash
pnpm install
```

```bash
pnpm tauri dev
```

The first Rust build takes several minutes. To build the installers:

```bash
pnpm tauri build
```

Linux packages can also be built in a Fedora container, from any host with Docker:

```bash
docker build -t katadacho-fedora -f packaging/linux/fedora.Dockerfile packaging/linux
```

```bash
docker run --rm -v "$PWD:/repo:ro" -v "$PWD/out:/out" katadacho-fedora bash /repo/packaging/linux/build-in-container.sh bundle appimage
```

## Usage

- **Open the menu:** hover the pill for a moment, or click it. The delay is set in Settings.
- **Close the menu:** move the pointer away, press `Esc`, or click the cross.
- **Launcher:** press the shortcut from any app, then `↑` `↓` to move, `Enter` to launch,
  `Ctrl + Enter` to launch as administrator and `Tab` to open the file location.
- **Hidden island:** when the island hides, a thin bar stays at the top of the screen; hover it to bring
  the island back.
- **Tray icon:** left click opens the island; right click shows Settings, Restart and Quit.
- **Notifications on Windows:** grant access once in Settings, under Notifications.

## Privacy

Everything stays on your machine, in `%LocalAppData%\Katadacho` on Windows and `~/.local/share/Katadacho`
on Linux: a SQLite database (clipboard history and settings), copied images, and cached app icons.

- **The clipboard history records what you copy.** Password manager copies are skipped, and text that looks
  like a secret is hidden and erased automatically, but other sensitive text you copy is kept until you
  delete it.
- **Notifications can show their content** in the pill. If you share your screen, turn off "Show content"
  in Settings.
- **Live Activities** checks the Downloads folder and process names only when you enable the respective
  options. It reads no file contents or command lines for detection. Activity details stay in memory
  on this PC and the pill receives no file names or paths.
- **The focus guard reads the name of the window in front**, on this PC only. Nothing is recorded except how many
  pauses you had today.
- **Your calendar link** is stored in the database. Anyone who has it can read your calendar, so treat it like a
  password. **Your mail password** is kept by the Windows Credential Manager (the Secret Service on Linux), and only the unread count is read.
- **T3 Code** is read from its server on this PC, and nothing is sent elsewhere. The access token is kept by the
  Windows Credential Manager (the Secret Service on Linux).
- **Paired phones** can read, over the local network only, the titles and projects of the T3 Code agents, the
  Live Activities (kind and progress, no file names), and the system stats with the names of the busiest apps.
  The deck and the shared clipboard stay off until you turn them on.
- **Network calls:** the speed test contacts `speed.cloudflare.com` when you run it. On Linux, when a
  player publishes its album art as a web address (Spotify does), the cover is downloaded from there.
  The update check downloads a small file from GitHub (it can be turned off in Settings). These only
  happen once you set them up: the weather sends the city to `open-meteo.com`, lyrics send only the title and artist from selected players
  to `lrclib.net`, the calendar and the mail count contact your own provider, and the chat goes through
  Claude Code to Anthropic. Nothing else leaves your machine.

## Architecture

```text
React (WebView)  <--- Tauri commands and events --->  Rust (native system APIs)
```

- A single transparent, undecorated, always-on-top window named `island`. The pill only fills part of it.
- **Click-through:** the frontend sends Rust the exact rectangle of the pill. On Windows and X11, a Rust
  thread follows the cursor and only lets the window take the mouse over the pill. Under Wayland
  layer-shell, the input region is set to the pill directly.
- **One-off actions** are async `#[tauri::command]` functions that run on worker threads, so the interface
  never blocks.
- **Live data** comes through Tauri events (`system-stats`, `clipboard-updated`, `media-changed`,
  `audio-level`, `timer-update`, `notification-arrived`, `settings-changed`, `live-activities`) and a `Channel` for the speed
  test progress.
- **No PowerShell:** Windows features use the `windows` crate (Win32, COM and WinRT). Each platform-specific
  module has a Windows and a Linux implementation behind a shared interface.
- Collectors only run when needed: telemetry while the Dashboard is open, the audio level while media
  plays, the timer only during a countdown.

```text
src/                        React interface
  island/IslandApp.tsx      Pill, tabs, opening and closing
  features/                 controls, dashboard, day, chat, t3code, files, clipboard, launcher, media, timer,
                            focus, note, phone, notifications, settings, ai, activities
  components/               UI building blocks and the mascot
  hooks/                    Tauri hooks (stats, media, timer, notifications, icons)
  store/SettingsContext.tsx Shared settings with debounced saving
  screenshots/              Page that renders the island with mock data (README images)

src-tauri/src/              Rust backend
  activities/               Active transfers, updates, file operations and optional local activity detection
  smart_drop/               ZIP creation, image conversion and copying paths
  window/                   Positioning, click-through, Wayland layer-shell
  controls/                 Audio, mixer, brightness, Wi-Fi, Bluetooth
  telemetry/                CPU, RAM, disk, network, processes, GPU
  clipboard/                Capture, storage, secrets, paste
  launcher/                 Index, fuzzy search, icons, global shortcut
  media/                    Now playing, playback controls, audio level
  notifications/            Windows toasts and Linux D-Bus notifications
  mcp/                      MCP server and local bridge for Claude Desktop
  chat.rs, t3code.rs, calendar.rs, mail.rs, vault.rs, file_tray.rs, documents.rs
                            Claude chat, T3 Code agents, iCal download, unread count, passwords, file tray, note
  memory/, timer/, speedtest/, db/, settings.rs, tray.rs

packaging/linux/            Fedora build image, container scripts and smoke tests
```

## Testing

```bash
pnpm test
```

```bash
cd src-tauri && cargo test --lib
```

Some Rust tests are ignored by default because they need real hardware or apps, for example the mixer test
that reads the audio sessions of the apps playing right now. Run them by name with `-- --ignored`.

The Linux code is tested in the Fedora container: `build-in-container.sh test` runs the Rust tests,
`wayland-smoke-test.sh` starts the app in a headless Sway session and checks the island is a layer-shell
surface, and `mixer-smoke-test.sh` drives the mixer against a real PipeWire server.

The README images come from `screenshots.html`: run `pnpm dev`, then open
`http://localhost:1420/screenshots.html?scene=controls` (scenes: `pill`, `activity-pill`, `activities`, `controls`, `mixer`, `dashboard`,
`clipboard`, `launcher`, `timer`, `files`, `smart-drop`, `note`, `guard`, `day`, `chat`, `t3code`, `t3code-pair`, `lyrics`, `player`, `settings`, `appearance`, `mascot`). The page renders the real interface with fictional data.

## Known limitations

- The installers are not code-signed.
- On GNOME (Wayland), the island cannot be pinned to the top of the screen.
- Some features are Windows only for now: the live waveform, idle and fullscreen detection, the focus guard, the Copilot key,
  quick RAM cleaning and launching as administrator.
- On Linux, the mail count and T3 Code keep their password in the Secret Service (GNOME Keyring or KWallet): without
  one running, they cannot connect.
- The launcher indexes apps and a few folders of your profile, not the whole disk.
- macOS is not supported.

## Contributing

Contributions are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) for the setup, conventions and pull
request checklist, and [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md). To report a vulnerability, see
[SECURITY.md](SECURITY.md).

## License

Katadacho is released under the [MIT License](LICENSE). Copyright (c) 2026 Leyy.
