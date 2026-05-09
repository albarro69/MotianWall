import { app, BrowserWindow, screen } from "electron";
import path from "node:path";
import type { AppSettings, NativeOperationResult, Wallpaper } from "../../shared/types";
import { registerMotionWallProtocol, toMotionWallMediaUrl } from "../mediaProtocol";
import { getMotionWallPaths } from "../paths";
import { WindowsNativeBridge } from "../windows/nativeBridge";

interface HostPayload {
  wallpaper: Wallpaper;
  settings: AppSettings;
  elevated: boolean;
}

let hostWindow: BrowserWindow | null = null;
let nativeBridge: WindowsNativeBridge | null = null;
let currentSettings: AppSettings | null = null;
let reattachTimer: NodeJS.Timeout | null = null;
let reattachInFlight = false;

export async function runWallpaperHost(): Promise<void> {
  registerMotionWallProtocol();
  const payload = await readPayload();
  currentSettings = payload.settings;
  nativeBridge = new WindowsNativeBridge(getMotionWallPaths());

  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (chunk) => {
    for (const line of String(chunk).split(/\r?\n/)) {
      if (!line.trim()) {
        continue;
      }
      handleCommand(line);
    }
  });

  try {
    const result = await createHostWindow(payload);
    emit("ready", result);
    if (!result.ok) {
      app.quit();
    }
  } catch (error) {
    emit("ready", {
      ok: false,
      message: error instanceof Error ? error.message : String(error)
    });
    app.quit();
  }
}

async function createHostWindow(payload: HostPayload): Promise<NativeOperationResult> {
  const display = resolveDisplay(payload.settings.monitorId);
  const bounds = display.bounds;
  const win = new BrowserWindow({
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
    frame: false,
    show: false,
    skipTaskbar: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    closable: true,
    focusable: false,
    backgroundColor: "#000000",
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: false
    }
  });

  hostWindow = win;
  win.setMenuBarVisibility(false);
  win.setIgnoreMouseEvents(true, { forward: true });
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.setAlwaysOnTop(false);

  win.on("hide", () => {
    void ensureAttached("host ocultado");
  });

  win.on("restore", () => {
    void ensureAttached("host restaurado");
  });

  win.on("closed", () => {
    stopReattachLoop();
    hostWindow = null;
    app.quit();
  });

  await win.loadURL(buildPlayerHtml(payload.wallpaper, payload.settings));
  const playerStatus = await waitForPlayerReady(win);
  if (!playerStatus.ok) {
    return playerStatus;
  }

  win.setBounds(bounds);
  win.showInactive();

  const result = payload.elevated
    ? await nativeBridge!.attachWallpaperWindowElevated(win.getNativeWindowHandle())
    : await nativeBridge!.attachWallpaperWindow(win.getNativeWindowHandle());

  if (result.ok) {
    startReattachLoop();
  }

  return result;
}

function handleCommand(line: string): void {
  try {
    const command = JSON.parse(line) as { type: string; value?: unknown; reason?: string };
    if (command.type === "pause") {
      void hostWindow?.webContents.executeJavaScript("window.motionWallPlayer?.pause?.()", true);
    }
    if (command.type === "resume") {
      void hostWindow?.webContents.executeJavaScript("window.motionWallPlayer?.resume?.()", true);
    }
    if (command.type === "volume") {
      const volume = Math.max(0, Math.min(1, Number(command.value ?? 0)));
      void hostWindow?.webContents.executeJavaScript(`window.motionWallPlayer?.setVolume?.(${volume})`, true);
    }
    if (command.type === "ensure") {
      void ensureAttached(command.reason ?? "comando externo");
    }
    if (command.type === "stop") {
      app.quit();
    }
  } catch (error) {
    emit("log", {
      ok: false,
      message: error instanceof Error ? error.message : String(error)
    });
  }
}

async function ensureAttached(reason: string): Promise<void> {
  if (reattachInFlight || !hostWindow || hostWindow.isDestroyed() || !currentSettings || !nativeBridge) {
    return;
  }

  reattachInFlight = true;
  try {
    const bounds = resolveDisplay(currentSettings.monitorId).bounds;
    if (hostWindow.isMinimized()) {
      hostWindow.restore();
    }
    hostWindow.setBounds(bounds);
    hostWindow.showInactive();
    const result = await nativeBridge.attachWallpaperWindow(hostWindow.getNativeWindowHandle());
    emit("log", {
      ...result,
      message: `${result.message} Ensure=${reason}`
    });
  } finally {
    reattachInFlight = false;
  }
}

function startReattachLoop(): void {
  stopReattachLoop();
  reattachTimer = setInterval(() => {
    void ensureAttached("comprobación periódica");
  }, 5000);
  reattachTimer.unref?.();
}

function stopReattachLoop(): void {
  if (reattachTimer) {
    clearInterval(reattachTimer);
    reattachTimer = null;
  }
}

function resolveDisplay(monitorId: string | null) {
  const displays = screen.getAllDisplays();
  if (monitorId) {
    const match = displays.find((display) => String(display.id) === monitorId);
    if (match) {
      return match;
    }
  }
  return screen.getPrimaryDisplay();
}

async function waitForPlayerReady(win: BrowserWindow): Promise<NativeOperationResult> {
  try {
    return await win.webContents.executeJavaScript(`
      Promise.race([
        window.motionWallPlayer?.ready ?? Promise.resolve({ ok: false, message: "El reproductor no se inicializó." }),
        new Promise((resolve) => setTimeout(() => resolve({ ok: false, message: "Timeout cargando el wallpaper." }), 8000))
      ])
    `, true) as NativeOperationResult;
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : String(error)
    };
  }
}

async function readPayload(): Promise<HostPayload> {
  const arg = process.argv.find((value) => value.startsWith("--motionwall-host-payload="));
  if (!arg) {
    throw new Error("No se recibió payload para el host de wallpaper.");
  }

  const payloadPath = arg.slice("--motionwall-host-payload=".length);
  const fs = await import("node:fs/promises");
  return JSON.parse(await fs.readFile(payloadPath, "utf8")) as HostPayload;
}

function emit(type: string, payload: NativeOperationResult): void {
  process.stdout.write(`${JSON.stringify({ motionwallHost: true, type, payload })}\n`);
}

function buildPlayerHtml(wallpaper: Wallpaper, settings: AppSettings): string {
  const source = toMotionWallMediaUrl(path.resolve(wallpaper.filePath));
  const payload = JSON.stringify({
    title: wallpaper.title,
    source,
    fileType: wallpaper.fileType,
    mimeType: wallpaper.mimeType,
    volume: settings.volume,
    quality: settings.playbackQuality
  }).replace(/</g, "\\u003c");

  const html = `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta http-equiv="Content-Security-Policy" content="default-src 'self' motionwall: file: data: blob:; img-src 'self' motionwall: file: data: blob:; media-src 'self' motionwall: file: data: blob:; frame-src 'self' motionwall: file: data: blob:; style-src 'unsafe-inline'; script-src 'unsafe-inline';" />
    <style>
      html, body, #root { width: 100%; height: 100%; margin: 0; overflow: hidden; background: #000; }
      body { user-select: none; }
      video, img, iframe { position: fixed; inset: 0; width: 100%; height: 100%; border: 0; background: #000; }
      video, img { object-fit: contain; }
      .low video, .low img, .low iframe { filter: saturate(.92) contrast(.96); }
    </style>
  </head>
  <body>
    <div id="root"></div>
    <script>
      const config = ${payload};
      const root = document.getElementById("root");
      document.body.classList.toggle("low", config.quality === "baja");

      let media = null;
      let resolveReady = null;
      window.motionWallPlayer = {
        ready: new Promise((resolve) => { resolveReady = resolve; })
      };
      const ready = (ok, message) => {
        if (resolveReady) {
          resolveReady({ ok, message });
          resolveReady = null;
        }
      };

      if (config.fileType === "video") {
        media = document.createElement("video");
        media.autoplay = true;
        media.loop = true;
        media.playsInline = true;
        media.volume = Math.max(0, Math.min(1, Number(config.volume || 0)));
        media.muted = media.volume === 0;
        media.addEventListener("loadeddata", () => ready(true, "Video cargado."));
        media.addEventListener("error", () => ready(false, "No se pudo cargar el video."));
        media.src = config.source;
        root.appendChild(media);
        media.play().catch(() => undefined);
      } else if (config.fileType === "web") {
        media = document.createElement("iframe");
        media.setAttribute("sandbox", "allow-scripts allow-same-origin");
        media.addEventListener("load", () => ready(true, "HTML cargado."));
        media.addEventListener("error", () => ready(false, "No se pudo cargar el HTML."));
        media.src = config.source;
        root.appendChild(media);
      } else {
        media = document.createElement("img");
        media.alt = config.title;
        media.addEventListener("load", () => ready(true, "Imagen cargada."));
        media.addEventListener("error", () => ready(false, "No se pudo cargar la imagen."));
        media.src = config.source;
        root.appendChild(media);
      }

      Object.assign(window.motionWallPlayer, {
        pause() {
          if (media && typeof media.pause === "function") media.pause();
          if (media && media.tagName === "IFRAME") media.style.visibility = "hidden";
        },
        resume() {
          if (media && typeof media.play === "function") media.play().catch(() => undefined);
          if (media && media.tagName === "IFRAME") media.style.visibility = "visible";
        },
        setVolume(value) {
          if (media && "volume" in media) {
            media.volume = Math.max(0, Math.min(1, Number(value || 0)));
            media.muted = media.volume === 0;
          }
        }
      });
    </script>
  </body>
</html>`;

  return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
}
