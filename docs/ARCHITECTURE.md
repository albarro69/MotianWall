# MotionWall Architecture

## Phase 1: Functional Core

Implemented in this scaffold:

- Electron main process owns filesystem, SQLite, Windows bridge calls, settings, and wallpaper windows.
- React renderer owns navigation, library filtering, previews, import forms, and settings controls.
- `preload.ts` exposes a narrow `window.motionWall` API.
- SQLite stores wallpaper metadata and settings.
- Imported files are copied into Electron `userData/wallpapers`.
- Bundled wallpapers live in `public/default-wallpapers` during development and are copied into app resources during packaging.

## Phase 2: Native Hardening

The current Windows integration is real Win32 P-Invoke executed through bundled PowerShell scripts. This is useful for an open source first version because it avoids opaque binaries, but a mature release should move to a signed native layer.

Recommended native module boundary:

```ts
interface WindowsBridge {
  attachWallpaperWindow(hwnd: Buffer): Promise<NativeOperationResult>;
  setTaskbarStyle(style: TaskbarStyle): Promise<NativeOperationResult>;
  isForegroundFullscreen(): Promise<boolean>;
}
```

The renderer should never call this directly. It should remain behind IPC and services in `src/main`.

## Phase 3: Library Improvements

Planned improvements:

- FFmpeg-backed thumbnails for video.
- Duration and resolution extraction in main process.
- Deleting imported wallpapers with safe filesystem cleanup.
- Tagging beyond the initial category set.
- Wallpaper packs with a manifest format:

```json
{
  "id": "motionwall-pack-example",
  "name": "Example Pack",
  "license": "MIT",
  "wallpapers": []
}
```

## Phase 4: Multi-Platform Desktop Backends

The app is structured for future desktop backends:

- Windows: WorkerW/Progman bridge and taskbar composition.
- Linux: compositor-specific wallpaper windows or desktop environment hooks.
- macOS: Spaces-aware desktop level windows or a native helper.

Each backend should implement the same high-level wallpaper service contract.

## Security Model

- Renderer has no direct Node access.
- File import happens in main process with extension and size validation.
- Imported HTML runs in an isolated Chromium context without Node integration.
- Windows scripts are bundled project files, not user-provided scripts.
- The app stores user media locally and does not upload wallpapers.

## Known Limitations

- Taskbar acrylic/translucency depends on Windows build behavior.
- Video thumbnails are placeholders until FFmpeg support is added.
- The first wallpaper host targets one selected monitor.
- Imported HTML can run browser JavaScript, so it should be treated as local user content and kept isolated from Node.
