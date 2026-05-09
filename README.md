# MotionWall

MotionWall is an open source animated wallpaper manager for Windows. It is inspired by the broad idea of animated desktop wallpapers and taskbar visual customization, but it does not copy code, names, branding, or protected assets from any existing product.

The first version focuses on Windows 10/11 and is structured so Linux and macOS integrations can be added later without rewriting the UI or library services.

## Current Scope

- Electron + React + TypeScript + Vite.
- Tailwind CSS based interface with dark and light themes.
- Local SQLite library using `better-sqlite3`.
- Local import for `.gif`, `.mp4`, `.webm`, `.png`, `.jpg`, `.jpeg`, `.html`, and `.htm`.
- Library grid, categories, search, favorites, and sorting.
- Local file copy into the app wallpaper directory.
- Basic thumbnail handling:
  - GIF/images use the imported file as thumbnail.
  - Video/web files receive a generated placeholder thumbnail.
- Animated wallpaper playback window.
- Windows desktop attachment through an isolated Win32 bridge implemented with bundled PowerShell/C# P-Invoke scripts.
- Pause, resume, stop, monitor selection, volume, quality settings, and power/fullscreen pause hooks.
- Taskbar style bridge for normal, transparent, translucent, and acrylic-like modes where Windows allows it.

## Technical Viability

Most of the application is straightforward in Electron:

- Library UI, import flow, metadata, settings, previews, and local persistence are fully viable.
- GIF/video/image/web playback is viable with Chromium media elements.
- SQLite is viable in the Electron main process through a native Node module.

The platform-specific work is the sensitive part:

- Placing a window behind desktop icons on Windows requires Win32 calls such as `FindWindow`, `SendMessageTimeout`, `SetParent`, and `SetWindowPos`.
- Taskbar effects require Windows composition APIs such as `SetWindowCompositionAttribute`. Some modes rely on undocumented behavior and can vary across Windows builds.
- Fullscreen app detection also needs native Win32 inspection of the foreground window.

MotionWall keeps those calls in `scripts/windows` and wraps them from `src/main/windows`. If a bridge fails, the UI reports the native result instead of pretending the feature succeeded.

## Architecture

```text
src/
  main/
    db/                 SQLite schema, migrations, seeded bundled wallpapers
    files/              import validation, copy, thumbnails
    performance/        battery and fullscreen pause orchestration
    settings/           app settings and Windows startup
    wallpaper/          wallpaper playback BrowserWindow
    windows/            Win32 bridge wrappers
    index.ts            Electron bootstrap
    ipc.ts              IPC contract
    preload.ts          safe renderer API
  renderer/
    components/         React UI components
    hooks/              renderer state orchestration
    pages/              reserved for future route split
    App.tsx             first app shell
    styles.css          Tailwind layers and app styling
  shared/
    types.ts            shared TypeScript contracts
scripts/
  windows/              Win32 PowerShell/C# bridge scripts
public/
  default-wallpapers/   generated, copyright-safe bundled wallpapers
docs/
  ARCHITECTURE.md       implementation notes and roadmap
```

## Install

Requirements:

- Windows 10 or Windows 11.
- Node.js 20 or newer.
- npm 10 or newer.
- Visual Studio Build Tools may be required because `better-sqlite3` is a native dependency.

```bash
npm install
```

`postinstall` runs `electron-builder install-app-deps` so native modules such as SQLite are rebuilt for Electron.

## Run In Development

```bash
npm run dev
```

The command starts Vite, compiles the Electron main process, and opens the desktop app.

## Build

```bash
npm run build
```

## Package For Windows

```bash
npm run dist
```

Build artifacts are written to `release/`.

## First Version Workflow

1. Open MotionWall.
2. Browse the default generated wallpapers.
3. Use `Importar` to add a GIF, video, image, or local HTML animation.
4. Select the wallpaper in the library.
5. Preview it in the right panel.
6. Press `Establecer`.
7. Use pause/resume/stop controls from the preview panel.
8. Configure taskbar style and performance settings from the settings pages.

## Legal Notice

MotionWall does not include copyrighted series, film, game, anime, or brand assets. Bundled wallpapers are generated placeholders owned by the project. Users are responsible for ensuring they have the rights to any files they import locally.

## Native Integration Notes

The Windows bridge scripts are intentionally small and isolated. A production hardening pass could replace them with a signed native helper module, for example:

- a Node-API addon written in Rust/C++,
- a small signed companion executable,
- or a maintained internal package such as `@motionwall/windows-bridge`.

That helper would expose:

- desktop WorkerW/Progman attachment,
- taskbar composition effects,
- foreground fullscreen detection,
- multi-monitor wallpaper host management,
- and safer native error reporting.

## License

MIT. See [LICENSE](LICENSE).
