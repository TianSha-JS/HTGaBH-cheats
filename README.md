# HTG Black Hole Cheat Tool

[中文文档](README.zh-CN.md)

A cheat/editor tool for the Steam game **"How To Grow a Black Hole"** (App ID: 4562150).

Works by connecting to the game's Electron renderer via **Chrome DevTools Protocol (CDP)** and dispatching React state updates directly into the game's runtime memory.

## Requirements

- [Node.js](https://nodejs.org/) v18+
- Game running with remote debugging enabled

## Quick Start

### 1. Install dependencies

```bash
npm install
```

### 2. Launch the game with debug port

**Option A** — run the batch file (edit the path inside if your Steam library is not `D:\Steam`):

```bash
htg_debug_launcher.bat
```

**Option B** — manually:

```bash
"<your-steam-path>\How To Grow a Black Hole\How To Grow a Black Hole.exe" --remote-debugging-port=9222 --remote-allow-origins=*
```

**Option C** — via Steam launch options:

1. Right-click game in Steam → Properties → Launch Options
2. Add: `--remote-debugging-port=9222 --remote-allow-origins=*`
3. Launch game normally

### 3. Use the cheat tool

```bash
# View current game state
node htg_cheat.js read

# Modify values
node htg_cheat.js energy 999999
node htg_cheat.js curvature 9999
node htg_cheat.js mass 1e30
node htg_cheat.js runtime 999999

# Max everything at once
node htg_cheat.js max-all

# Max all upgrades
node htg_cheat.js upgrades

# Set any value by dot path
node htg_cheat.js set run.diskMatter 999999
node htg_cheat.js set permanent.research.collapse-protocols true
node htg_cheat.js set run.feedSources.meteoroids.unlocked true

# Real-time monitoring (Ctrl+C to stop)
node htg_cheat.js watch
```

## All Commands

| Command | Description | Default |
|---------|-------------|---------|
| `read` | Show current game state | — |
| `energy [n]` | Set accretion energy | 999999 |
| `curvature [n]` | Set curvature points | 9999 |
| `mass [n]` | Set black hole mass (kg) | 1e30 |
| `runtime [n]` | Set longest run time (seconds) | 99999 |
| `max-all` | Max all values | — |
| `upgrades` | Set all 19 upgrades to level 100 | — |
| `set <path> <val>` | Set any field by dot notation | — |
| `watch` | Real-time state monitor | — |

## Other Tools

### htg_save_editor.js

Read/write game state through the Electron IPC save API (alternative approach):

```bash
node htg_save_editor.js read
node htg_save_editor.js mass 1e30
node htg_save_editor.js energy 999999
node htg_save_editor.js curvature 9999
node htg_save_editor.js max-upgrades
node htg_save_editor.js unlock-all
node htg_save_editor.js set <dot.path> <value>
```

### htg_inject.js

Low-level CDP injection for exploring the game's internals:

```bash
node htg_inject.js keys    # List all window properties
node htg_inject.js status  # Read game state
node htg_inject.js exec <js>  # Execute arbitrary JS in renderer
```

## Tested Fields

These fields have been verified to work via `htg_cheat.js`:

| Field | Type | Notes |
|-------|------|-------|
| `run.blackHoleMass` | number | Instant effect |
| `run.accretionEnergy` | number | Instant effect |
| `permanent.curvature` | number | Instant effect |
| `permanent.upgrades.*` | number | All 19 upgrades, 0-100 |
| `lifetime.longestRunSeconds` | number | — |
| `lifetime.longestCollapsedRunSeconds` | number | — |
| `run.elapsedSeconds` | number | Use with runStartedAt |
| `run.runStartedAt` | number | Unix timestamp (ms) |
| `lifetime.highestMassEver` | number | — |
| `lifetime.totalCollapses` | number | — |
| `lifetime.totalMassEarned` | number | — |
| `lifetime.totalEnergyEarned` | number | — |

## How It Works

1. The game is built with **Electron + React + Three.js**
2. Launching with `--remote-debugging-port=9222` exposes the Chrome DevTools Protocol
3. The tool connects via WebSocket, walks the React fiber tree to find the game state hook
4. State is modified by calling `dispatch(prevState => newState)` — the reducer accepts functions
5. React re-renders with the modified state, updating the game instantly

## Troubleshooting

**"Cannot connect to game"**
- Make sure the game is running
- Make sure you launched with `--remote-debugging-port=9222`
- Check if port 9222 is not blocked: `curl http://127.0.0.1:9222/json`

**"No game page found"**
- Wait a few seconds after launching, the game needs time to initialize
- Try opening `http://127.0.0.1:9222/json` in your browser

**Changes not persisting**
- The game auto-saves every ~10 seconds
- If the game reverts your changes, try modifying the value again right before a save tick

**"state not found"**
- The game may have reset or transitioned (e.g. after a collapse)
- Re-run the command — the tool re-discovers the state each time

## Notes

- Game auto-saves every ~10 seconds, so changes persist automatically
- Some fields (like `settings.*`) may have separate persistence and might not stick
- The game uses HMAC-signed save files — this tool bypasses that entirely by modifying runtime memory

## Disclaimer

For single-player entertainment only. Use at your own risk.
