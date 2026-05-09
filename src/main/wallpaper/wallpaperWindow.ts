import { BrowserWindow, screen } from "electron";
import path from "node:path";
import type { AppSettings, NativeOperationResult, Wallpaper } from "../../shared/types";
import { toMotionWallMediaUrl } from "../mediaProtocol";
import type { WindowsNativeBridge } from "../windows/nativeBridge";

export class WallpaperWindowController {
  private window: BrowserWindow | null = null;
  private lastNativeMessage: string | null = null;
  private currentWallpaper: Wallpaper | null = null;
  private currentSettings: AppSettings | null = null;
  private reattachTimer: NodeJS.Timeout | null = null;
  private reattachInFlight = false;
  private isDestroying = false;

  constructor(
    private readonly nativeBridge: WindowsNativeBridge,
    private readonly onClosed?: () => void
  ) {
    screen.on("display-added", () => this.requestReattach("monitor añadido"));
    screen.on("display-removed", () => this.requestReattach("monitor eliminado"));
    screen.on("display-metrics-changed", () => this.requestReattach("cambio de monitor"));
  }

  getLastNativeMessage(): string | null {
    return this.lastNativeMessage;
  }

  async setWallpaper(wallpaper: Wallpaper, settings: AppSettings, elevated = false): Promise<NativeOperationResult> {
    this.destroy();
    this.isDestroying = false;

    const targetDisplay = this.resolveDisplay(settings.monitorId);
    const bounds = targetDisplay.bounds;
    console.log("[MotionWall:wallpaperWindow] creating wallpaper window", {
      id: wallpaper.id,
      title: wallpaper.title,
      filePath: wallpaper.filePath,
      fileType: wallpaper.fileType,
      monitorId: settings.monitorId,
      displayId: targetDisplay.id,
      bounds
    });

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

    win.setMenuBarVisibility(false);
    win.setIgnoreMouseEvents(true, { forward: true });
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    win.setAlwaysOnTop(false);
    this.window = win;
    this.currentWallpaper = wallpaper;
    this.currentSettings = settings;

    win.on("closed", () => {
      if (this.window === win) {
        this.window = null;
        this.stopReattachLoop();
        this.onClosed?.();
      }
    });

    (win as unknown as { on(event: string, listener: (...args: unknown[]) => void): void }).on("minimize", (event) => {
      if (event && typeof event === "object" && "preventDefault" in event && typeof event.preventDefault === "function") {
        event.preventDefault();
      }
      void this.ensureVisibleAndAttached("host minimizado por Windows");
    });

    win.on("hide", () => {
      if (!this.isDestroying) {
        void this.ensureVisibleAndAttached("host ocultado por Windows");
      }
    });

    win.on("restore", () => {
      void this.ensureVisibleAndAttached("host restaurado");
    });

    await win.loadURL(this.buildPlayerHtml(wallpaper, settings));
    const playerStatus = await this.waitForPlayerReady(win);
    console.log("[MotionWall:wallpaperWindow] player status", playerStatus);
    if (!playerStatus.ok) {
      throw new Error(playerStatus.message);
    }

    win.setBounds(bounds);
    win.showInactive();
    console.log("[MotionWall:wallpaperWindow] window shown", {
      id: win.id,
      bounds: win.getBounds(),
      nativeHandle: win.getNativeWindowHandle().toString("hex")
    });

    let nativeResult: NativeOperationResult = {
      ok: true,
      message: "Wallpaper cargado en modo ventana."
    };

    if (process.platform === "win32") {
      nativeResult = elevated
        ? await this.nativeBridge.attachWallpaperWindowElevated(win.getNativeWindowHandle())
        : await this.nativeBridge.attachWallpaperWindow(win.getNativeWindowHandle());
      this.lastNativeMessage = nativeResult.message;
    } else {
      this.lastNativeMessage = "Modo wallpaper real pendiente para Linux/macOS.";
    }

    if (!nativeResult.ok && process.platform === "win32") {
      win.close();
      this.window = null;
      this.stopReattachLoop();
    } else {
      this.startReattachLoop();
    }

    return nativeResult;
  }

  pause(): void {
    void this.window?.webContents.executeJavaScript("window.motionWallPlayer?.pause?.()", true);
  }

  resume(): void {
    void this.window?.webContents.executeJavaScript("window.motionWallPlayer?.resume?.()", true);
  }

  setVolume(volume: number): void {
    const safeVolume = Math.max(0, Math.min(1, volume));
    void this.window?.webContents.executeJavaScript(`window.motionWallPlayer?.setVolume?.(${safeVolume})`, true);
  }

  destroy(): void {
    this.stopReattachLoop();
    this.isDestroying = true;
    if (this.window && !this.window.isDestroyed()) {
      this.window.close();
    }
    this.window = null;
    this.currentWallpaper = null;
    this.currentSettings = null;
    this.isDestroying = false;
  }

  isRunning(): boolean {
    return Boolean(this.window && !this.window.isDestroyed());
  }

  private resolveDisplay(monitorId: string | null) {
    const displays = screen.getAllDisplays();
    if (monitorId) {
      const match = displays.find((display) => String(display.id) === monitorId);
      if (match) {
        return match;
      }
    }

    return screen.getPrimaryDisplay();
  }

  private startReattachLoop(): void {
    this.stopReattachLoop();

    if (process.platform !== "win32") {
      return;
    }

    this.reattachTimer = setInterval(() => {
      this.requestReattach("comprobación de Explorer");
    }, 12000);
    this.reattachTimer.unref?.();
  }

  private stopReattachLoop(): void {
    if (this.reattachTimer) {
      clearInterval(this.reattachTimer);
      this.reattachTimer = null;
    }
  }

  private requestReattach(reason: string): void {
    if (process.platform !== "win32" || this.reattachInFlight || !this.window || this.window.isDestroyed() || !this.currentSettings) {
      return;
    }

    this.reattachInFlight = true;
    void this.reattach(reason).finally(() => {
      this.reattachInFlight = false;
    });
  }

  async ensureVisibleAndAttached(reason: string): Promise<NativeOperationResult> {
    if (!this.window || this.window.isDestroyed()) {
      return {
        ok: false,
        message: `No hay ventana de wallpaper para reanclar (${reason}).`
      };
    }

    if (!this.currentSettings) {
      return {
        ok: false,
        message: `No hay ajustes activos para reanclar el wallpaper (${reason}).`
      };
    }

    const bounds = this.resolveDisplay(this.currentSettings.monitorId).bounds;
    if (this.window.isMinimized()) {
      this.window.restore();
    }
    this.window.setBounds(bounds);
    this.window.showInactive();

    if (process.platform !== "win32") {
      return {
        ok: true,
        message: `Wallpaper visible (${reason}).`
      };
    }

    const result = await this.nativeBridge.attachWallpaperWindow(this.window.getNativeWindowHandle());
    this.lastNativeMessage = result.ok
      ? `${result.message} Ensure=${reason}.`
      : `No se pudo asegurar el wallpaper (${reason}): ${result.message}`;

    return result;
  }

  private async reattach(reason: string): Promise<void> {
    if (!this.window || this.window.isDestroyed() || !this.currentSettings) {
      return;
    }

    const result = await this.ensureVisibleAndAttached(reason);
    this.lastNativeMessage = result.ok
      ? `${result.message} Reattach=${reason}.`
      : `No se pudo reanclar el wallpaper (${reason}): ${result.message}`;
  }

  private async waitForPlayerReady(win: BrowserWindow): Promise<{ ok: boolean; message: string }> {
    try {
      return await win.webContents.executeJavaScript(`
        Promise.race([
          window.motionWallPlayer?.ready ?? Promise.resolve({ ok: false, message: "El reproductor no se inicializó." }),
          new Promise((resolve) => setTimeout(() => resolve({ ok: false, message: "Timeout cargando el wallpaper." }), 8000))
        ])
      `, true) as { ok: boolean; message: string };
    } catch (error) {
      return {
        ok: false,
        message: error instanceof Error ? error.message : String(error)
      };
    }
  }

  private buildPlayerHtml(wallpaper: Wallpaper, settings: AppSettings): string {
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
      html, body, #root {
        width: 100%;
        height: 100%;
        margin: 0;
        overflow: hidden;
        background: #000;
      }
      body {
        user-select: none;
      }
      video, img, iframe {
        position: fixed;
        inset: 0;
        width: 100%;
        height: 100%;
        border: 0;
        background: #000;
      }
      video, img {
        object-fit: contain;
      }
      .low video, .low img, .low iframe {
        filter: saturate(.92) contrast(.96);
      }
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
        ready: new Promise((resolve) => {
          resolveReady = resolve;
        })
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
}
