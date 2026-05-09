# MotionWall

MotionWall is an open source Windows desktop app for managing local animated wallpapers. It lets users import their own GIFs, short videos, images, and web animations, preview them, and run them as a live desktop background through a native Windows desktop host.

The project is inspired by the general idea of animated wallpaper managers and native taskbar visual customization, but it does not copy protected code, names, branding, or assets from any existing product.

## Status

MotionWall is an early 1.0-oriented build. The main focus is stability:

- reliable wallpaper hosting on Windows 10/11,
- local user-imported wallpapers,
- a safe Electron/React UI,
- local SQLite metadata,
- native Win32 taskbar styling,
- and clear diagnostics when Windows rejects a native operation.

## Features

- Wallpaper library with grid view, search, categories, favorites, and sorting.
- Import support for `.gif`, `.mp4`, `.webm`, `.png`, `.jpg`, `.jpeg`, `.html`, and `.htm`.
- Imported files are copied into the local MotionWall app data folder.
- Local SQLite database powered by `better-sqlite3`.
- Wallpaper preview and “set as wallpaper” flow.
- Separate Electron wallpaper host process so the wallpaper can continue while the main UI is minimized to the Windows tray.
- Tray menu for showing MotionWall, reattaching the wallpaper, stopping the wallpaper, and exiting.
- Windows taskbar styling through native Win32 APIs:
  - `normal`
  - `transparent`
  - `blur`
  - `acrylic`
- Battery and fullscreen pause hooks.
- Dark UI by default with a light theme option.
- Copyright-safe bundled abstract wallpapers.

## Important Windows Note

Windows does not natively support animated wallpapers through the normal Settings wallpaper API. Static wallpapers can be registered through Windows settings, but animated wallpapers require a live window hosted behind desktop icons.

MotionWall uses a Win32 WorkerW/Progman host strategy for animated wallpapers. This is the same general class of technique used by many animated wallpaper tools, but Windows Explorer can reset or reject this behavior on some systems. MotionWall includes reattach logic and logs native errors so failures are visible instead of silent.

## Tech Stack

- Electron
- React
- TypeScript
- Vite
- Tailwind CSS
- SQLite via `better-sqlite3`
- PowerShell/C# P-Invoke helpers for Win32 integration

## Project Structure

```text
src/
  main/
    db/                 SQLite schema and wallpaper metadata
    files/              import, validation, deletion, thumbnails
    performance/        battery/fullscreen pause behavior
    settings/           persisted app settings
    wallpaper/          wallpaper host controller and host runner
    windows/            native Windows bridge wrappers
    ipc.ts              Electron IPC handlers
    preload.ts          safe renderer API
  renderer/
    components/         React components
    hooks/              renderer state hooks
    lib/                UI helpers
    App.tsx             app shell
    styles.css          app styling
  shared/
    types.ts            shared contracts
scripts/
  windows/              Win32 PowerShell/C# scripts
public/
  default-wallpapers/   generated placeholder wallpapers
docs/
  ARCHITECTURE.md       architecture notes and roadmap
```

## Requirements

- Windows 10 or Windows 11.
- Node.js 20 or newer.
- npm 10 or newer.
- Visual Studio Build Tools may be required for native SQLite dependencies.

## Install

```powershell
npm install
```

The `postinstall` script runs:

```powershell
electron-builder install-app-deps
```

This rebuilds native dependencies for Electron.

## Run In Development

```powershell
npm run dev
```

This starts:

- Vite for the React UI,
- TypeScript watch mode for the Electron main process,
- and Electron itself.

## Build

```powershell
npm run build
```

## Package For Windows

```powershell
npm run dist
```

Build artifacts are written to `release/`.

## Usage

1. Open MotionWall.
2. Select a bundled wallpaper or import your own file.
3. Press `Establecer`.
4. Minimize MotionWall; it stays available in the Windows tray.
5. Use the tray menu to show the app, reattach the wallpaper, stop the wallpaper, or exit.

## Diagnostics

When setting a wallpaper, MotionWall logs the full flow:

- renderer button click,
- IPC call,
- wallpaper ID,
- file path,
- file existence,
- wallpaper host process,
- Electron host window,
- PowerShell helper execution,
- and native Win32 result.

Logs appear in the terminal running `npm run dev`.

## Legal Notice

MotionWall does not include copyrighted series, film, game, anime, or brand assets. Bundled wallpapers are generated abstract placeholders. Users are responsible for ensuring they have the rights to any files they import locally.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT. See [LICENSE](LICENSE).
