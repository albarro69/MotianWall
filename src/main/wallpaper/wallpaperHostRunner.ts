import { app, BrowserWindow, screen } from "electron";
import path from "node:path";
import { pathToFileURL } from "node:url";
import type { AppSettings, NativeOperationResult, Wallpaper } from "../../shared/types";
import { registerMotionWallProtocol } from "../mediaProtocol";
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
    paintWhenInitiallyHidden: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: false,
      backgroundThrottling: false
    }
  });

  hostWindow = win;
  win.setMenuBarVisibility(false);
  win.setIgnoreMouseEvents(true, { forward: true });
  win.setAlwaysOnTop(false);

  win.webContents.on("render-process-gone", (_event, details) => {
    emit("log", {
      ok: false,
      message: `El render del wallpaper se cerro: ${details.reason}.`,
      details: `ExitCode=${details.exitCode}`
    });
  });

  win.webContents.on("did-fail-load", (_event, errorCode, errorDescription, validatedURL) => {
    emit("log", {
      ok: false,
      message: `No se pudo cargar el wallpaper. Code=${errorCode}`,
      details: `${errorDescription} ${validatedURL}`
    });
  });

  win.on("closed", () => {
    hostWindow = null;
    app.quit();
  });

  const playerStatus = payload.wallpaper.fileType === "web"
    ? await loadWebWallpaper(win, payload.wallpaper)
    : await loadMediaWallpaper(win, payload.wallpaper, payload.settings);
  if (!playerStatus.ok) {
    return playerStatus;
  }

  win.setBounds(bounds);

  const result = payload.elevated
    ? await nativeBridge!.attachWallpaperWindowElevated(win.getNativeWindowHandle())
    : await nativeBridge!.attachWallpaperWindow(win.getNativeWindowHandle());
  if (result.ok) {
    win.showInactive();
    win.setIgnoreMouseEvents(true, { forward: true });
  }

  return result;
}

function handleCommand(line: string): void {
  try {
    const command = JSON.parse(line) as { type: string; value?: unknown; reason?: string; settings?: AppSettings };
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
    if (command.type === "settings" && command.settings) {
      currentSettings = command.settings;
      void applyVisualSettings(command.settings);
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
    const result = await nativeBridge.attachWallpaperWindow(hostWindow.getNativeWindowHandle());
    emit("log", {
      ...result,
      message: `${result.message} Ensure=${reason}`
    });
  } finally {
    reattachInFlight = false;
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

async function loadWebWallpaper(win: BrowserWindow, wallpaper: Wallpaper): Promise<NativeOperationResult> {
  try {
    await win.loadFile(path.resolve(wallpaper.filePath));
    await win.webContents.insertCSS(buildWallpaperCss(currentSettings ?? DEFAULT_HOST_SETTINGS));
    await win.webContents.executeJavaScript(buildWebControlScript(currentSettings ?? DEFAULT_HOST_SETTINGS), true);
    await waitForPaint(win);
    return { ok: true, message: "HTML cargado como wallpaper." };
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : String(error)
    };
  }
}

async function loadMediaWallpaper(win: BrowserWindow, wallpaper: Wallpaper, settings: AppSettings): Promise<NativeOperationResult> {
  await win.loadURL(buildPlayerHtml(wallpaper, settings));
  const result = await waitForPlayerReady(win);
  if (result.ok) {
    await waitForPaint(win);
  }
  return result;
}

async function waitForPaint(win: BrowserWindow): Promise<void> {
  await win.webContents.executeJavaScript(`
    new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  `, true).catch(() => undefined);
}

async function applyVisualSettings(settings: AppSettings): Promise<void> {
  if (!hostWindow || hostWindow.isDestroyed()) {
    return;
  }
  const payload = JSON.stringify(toPlayerConfig(settings)).replace(/</g, "\\u003c");
  const hasPlayer = await hostWindow.webContents.executeJavaScript("Boolean(window.motionWallPlayer?.configure)", true).catch(() => false);
  if (hasPlayer) {
    await hostWindow.webContents.executeJavaScript(`window.motionWallPlayer.configure(${payload})`, true).catch(() => undefined);
    return;
  }
  await hostWindow.webContents.insertCSS(buildWallpaperCss(settings)).catch(() => undefined);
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
  const source = pathToFileURL(path.resolve(wallpaper.filePath)).toString();
  const payload = JSON.stringify({
    title: wallpaper.title,
    source,
    fileType: wallpaper.fileType,
    mimeType: wallpaper.mimeType,
    ...toPlayerConfig(settings)
  }).replace(/</g, "\\u003c");

  const html = `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta http-equiv="Content-Security-Policy" content="default-src 'self' motionwall: file: data: blob:; img-src 'self' motionwall: file: data: blob:; media-src 'self' motionwall: file: data: blob:; frame-src 'self' motionwall: file: data: blob:; style-src 'unsafe-inline'; script-src 'unsafe-inline';" />
    <style>
      html, body, #root { width: 100%; height: 100%; margin: 0; overflow: hidden; background: #000; }
      body { user-select: none; }
      video, img, iframe, canvas { position: fixed; inset: 0; width: 100%; height: 100%; border: 0; background: #000; }
      video, img, canvas { object-fit: var(--motionwall-fit, cover); filter: var(--motionwall-filter, none); }
      iframe { filter: var(--motionwall-filter, none); }
      .low video, .low img, .low iframe, .low canvas { filter: saturate(.92) contrast(.96); }
    </style>
  </head>
  <body>
    <div id="root"></div>
    <script>
      let config = ${payload};
      const root = document.getElementById("root");
      const applyConfig = () => {
        document.body.classList.toggle("low", config.quality === "baja");
        document.documentElement.style.setProperty("--motionwall-fit", config.fit || "cover");
        document.documentElement.style.setProperty("--motionwall-filter", config.visualFilter || "none");
        if (media && "playbackRate" in media) {
          media.playbackRate = Number(config.playbackSpeed || 1);
        }
        if (media && "volume" in media) {
          media.volume = Math.max(0, Math.min(1, Number(config.volume || 0)));
          media.muted = media.volume === 0;
        }
      };

      let media = null;
      let gifPlayer = null;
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

      async function startDecodedGif() {
        if (!("ImageDecoder" in window)) {
          return false;
        }

        const canvas = document.createElement("canvas");
        const context = canvas.getContext("2d", { alpha: false });
        if (!context) {
          return false;
        }

        media = canvas;
        root.appendChild(media);
        applyConfig();

        const response = await fetch(config.source);
        const blob = await response.blob();
        const decoder = new ImageDecoder({
          data: blob.stream ? blob.stream() : await blob.arrayBuffer(),
          type: config.mimeType || blob.type || "image/gif"
        });
        await decoder.tracks.ready;
        const track = decoder.tracks.selectedTrack;
        const rawFrameCount = Number(track.frameCount || 1);
        const frameCount = Number.isFinite(rawFrameCount) && rawFrameCount > 0 ? rawFrameCount : 1;
        let frameIndex = 0;
        let paused = false;
        let timer = 0;
        let rendering = false;

        const render = async () => {
          if (paused || rendering) {
            return;
          }
          rendering = true;
          try {
            const result = await decoder.decode({ frameIndex });
            const frame = result.image;
            if (canvas.width !== frame.displayWidth || canvas.height !== frame.displayHeight) {
              canvas.width = frame.displayWidth;
              canvas.height = frame.displayHeight;
            }
            context.drawImage(frame, 0, 0, canvas.width, canvas.height);
            const durationMs = Math.max(16, Number(frame.duration || 100000) / 1000);
            frame.close?.();
            frameIndex = (frameIndex + 1) % frameCount;
            const speed = Math.max(0.1, Number(config.playbackSpeed || 1));
            timer = window.setTimeout(render, durationMs / speed);
          } finally {
            rendering = false;
          }
        };

        gifPlayer = {
          pause() {
            paused = true;
            window.clearTimeout(timer);
          },
          resume() {
            if (!paused) return;
            paused = false;
            void render();
          },
          refreshSpeed() {
            if (!paused) {
              window.clearTimeout(timer);
              timer = window.setTimeout(render, 0);
            }
          }
        };
        void render();
        return true;
      }

      function startImageFallback(isGif) {
        media = document.createElement("img");
        media.alt = config.title;
        media.decoding = "async";
        media.addEventListener("load", () => ready(true, isGif ? "GIF cargado." : "Imagen cargada."));
        media.addEventListener("error", () => ready(false, isGif ? "No se pudo cargar el GIF." : "No se pudo cargar la imagen."));
        media.src = config.source;
        root.appendChild(media);
        applyConfig();
      }

      if (config.fileType === "video") {
        media = document.createElement("video");
        media.autoplay = true;
        media.loop = true;
        media.playsInline = true;
        media.addEventListener("loadeddata", () => ready(true, "Video cargado."));
        media.addEventListener("error", () => ready(false, "No se pudo cargar el video."));
        media.src = config.source;
        root.appendChild(media);
        applyConfig();
        media.play().catch(() => undefined);
      } else if (config.fileType === "web") {
        media = document.createElement("iframe");
        media.setAttribute("sandbox", "allow-scripts allow-same-origin");
        media.addEventListener("load", () => ready(true, "HTML cargado."));
        media.addEventListener("error", () => ready(false, "No se pudo cargar el HTML."));
        media.src = config.source;
        root.appendChild(media);
        applyConfig();
      } else if (config.fileType === "gif") {
        startDecodedGif()
          .then((decoded) => {
            if (decoded) {
              ready(true, "GIF cargado.");
              return;
            }
            startImageFallback(true);
          })
          .catch(() => startImageFallback(true));
      } else if (config.fileType === "image") {
        startImageFallback(false);
      } else {
        ready(false, "Tipo de wallpaper no compatible.");
      }

      Object.assign(window.motionWallPlayer, {
        pause() {
          gifPlayer?.pause?.();
          if (media && typeof media.pause === "function") media.pause();
          if (media && media.tagName === "IFRAME") media.style.visibility = "hidden";
        },
        resume() {
          gifPlayer?.resume?.();
          if (media && typeof media.play === "function") media.play().catch(() => undefined);
          if (media && media.tagName === "IFRAME") media.style.visibility = "visible";
        },
        setVolume(value) {
          if (media && "volume" in media) {
            media.volume = Math.max(0, Math.min(1, Number(value || 0)));
            media.muted = media.volume === 0;
          }
        },
        configure(nextConfig) {
          config = { ...config, ...nextConfig };
          applyConfig();
          gifPlayer?.refreshSpeed?.();
        }
      });
    </script>
  </body>
</html>`;

  return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
}

function buildWebControlScript(settings: Pick<AppSettings, "wallpaperFit" | "imageFilter" | "invertWallpaper" | "playbackSpeed" | "volume" | "playbackQuality">): string {
  const payload = JSON.stringify(toPlayerConfig(settings)).replace(/</g, "\\u003c");
  return `
    (() => {
      let config = ${payload};
      const getAnimations = () => document.getAnimations ? document.getAnimations({ subtree: true }) : [];
      const applyConfig = () => {
        document.documentElement.style.filter = config.visualFilter || "none";
        for (const animation of getAnimations()) {
          animation.playbackRate = Number(config.playbackSpeed || 1);
        }
      };
      window.motionWallPlayer = {
        ready: Promise.resolve({ ok: true, message: "HTML cargado." }),
        pause() {
          for (const animation of getAnimations()) animation.pause();
        },
        resume() {
          for (const animation of getAnimations()) animation.play();
        },
        setVolume() {},
        configure(nextConfig) {
          config = { ...config, ...nextConfig };
          applyConfig();
        }
      };
      applyConfig();
    })();
  `;
}

const DEFAULT_HOST_SETTINGS: Pick<AppSettings, "wallpaperFit" | "imageFilter" | "invertWallpaper" | "playbackSpeed" | "volume" | "playbackQuality"> = {
  wallpaperFit: "cover",
  imageFilter: "none",
  invertWallpaper: false,
  playbackSpeed: 1,
  volume: 0,
  playbackQuality: "media"
};

function toPlayerConfig(settings: Pick<AppSettings, "wallpaperFit" | "imageFilter" | "invertWallpaper" | "playbackSpeed" | "volume" | "playbackQuality">) {
  return {
    fit: settings.wallpaperFit,
    visualFilter: buildVisualFilter(settings),
    playbackSpeed: Math.max(0.5, Math.min(2, Number(settings.playbackSpeed || 1))),
    volume: settings.volume,
    quality: settings.playbackQuality
  };
}

function buildWallpaperCss(settings: Pick<AppSettings, "wallpaperFit" | "imageFilter" | "invertWallpaper">): string {
  return `
    html, body {
      width: 100%;
      height: 100%;
      margin: 0;
      overflow: hidden;
      background: #000;
    }
    html {
      filter: ${buildVisualFilter(settings)};
    }
    video, img {
      object-fit: ${settings.wallpaperFit};
    }
  `;
}

function buildVisualFilter(settings: Pick<AppSettings, "imageFilter" | "invertWallpaper">): string {
  const filters: string[] = [];
  if (settings.imageFilter === "soft") {
    filters.push("saturate(1.08)", "contrast(0.96)", "brightness(1.04)");
  }
  if (settings.imageFilter === "cinematic") {
    filters.push("saturate(1.12)", "contrast(1.08)", "brightness(0.94)");
  }
  if (settings.imageFilter === "mono") {
    filters.push("grayscale(1)", "contrast(1.05)");
  }
  if (settings.invertWallpaper) {
    filters.push("invert(1)");
  }
  return filters.length ? filters.join(" ") : "none";
}
