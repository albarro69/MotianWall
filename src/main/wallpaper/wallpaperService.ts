import type {
  AppSettings,
  NativeOperationResult,
  WallpaperRuntimeMode,
  WallpaperRuntimeState
} from "../../shared/types";
import fs from "node:fs";
import type { MotionWallDatabase } from "../db/database";
import type { MotionWallPaths } from "../paths";
import type { SettingsService } from "../settings/settingsService";
import type { WindowsNativeBridge } from "../windows/nativeBridge";
import { WallpaperHostController } from "./wallpaperHostController";

export class WallpaperService {
  private readonly controller: WallpaperHostController;
  private activeWallpaperId: string | null = null;
  private activeMode: WallpaperRuntimeMode = "none";
  private isPaused = false;
  private lastNativeMessage: string | null = null;
  private isReplacingWallpaper = false;
  private isStoppingWallpaper = false;
  private restoreTimer: NodeJS.Timeout | null = null;
  private operationQueue: Promise<void> = Promise.resolve();

  constructor(
    private readonly database: MotionWallDatabase,
    private readonly settingsService: SettingsService,
    private readonly nativeBridge: WindowsNativeBridge,
    paths: MotionWallPaths
  ) {
    this.controller = new WallpaperHostController(paths, (message) => this.handleHostExit(message));
  }

  async setWallpaper(id: string): Promise<{ state: WallpaperRuntimeState; native: NativeOperationResult }> {
    console.log("[MotionWall:service] setWallpaper called", { id });
    return this.enqueueSetWallpaper(id, false);
  }

  async setWallpaperElevated(id: string): Promise<{ state: WallpaperRuntimeState; native: NativeOperationResult }> {
    console.log("[MotionWall:service] setWallpaperElevated called", { id });
    return this.enqueueSetWallpaper(id, false);
  }

  private enqueueSetWallpaper(id: string, elevated: boolean): Promise<{ state: WallpaperRuntimeState; native: NativeOperationResult }> {
    const operation = this.operationQueue.then(() => this.setWallpaperInternal(id, elevated));
    this.operationQueue = operation.then(() => undefined, () => undefined);
    return operation;
  }

  private async setWallpaperInternal(id: string, elevated: boolean): Promise<{ state: WallpaperRuntimeState; native: NativeOperationResult }> {
    const wallpaper = this.database.getWallpaper(id);
    if (!wallpaper) {
      throw new Error("No se encontró el fondo seleccionado.");
    }

    const fileExists = Boolean(wallpaper.filePath && fs.existsSync(wallpaper.filePath));
    console.log("[MotionWall:service] wallpaper resolved", {
      id,
      elevated,
      filePath: wallpaper.filePath,
      fileType: wallpaper.fileType,
      mimeType: wallpaper.mimeType,
      fileExists
    });

    if (!wallpaper.filePath) {
      throw new Error(`El fondo ${id} no tiene ruta de archivo.`);
    }

    if (!fileExists) {
      throw new Error(`El archivo del fondo no existe: ${wallpaper.filePath}`);
    }

    const settings = this.settingsService.getSettings();
    const useStaticWallpaper = process.platform === "win32"
      && wallpaper.fileType === "image"
      && settings.imageFilter === "none"
      && !settings.invertWallpaper;
    const nextMode: WallpaperRuntimeMode = useStaticWallpaper ? "static" : "animated";
    if (this.activeWallpaperId === id && this.activeMode === nextMode && (nextMode === "static" || this.controller.isRunning())) {
      const native = {
        ok: true,
        message: "Wallpaper ya activo."
      };
      this.lastNativeMessage = native.message;
      return {
        state: this.getState(),
        native
      };
    }

    this.clearRestoreTimer();
    this.isReplacingWallpaper = true;
    this.activeWallpaperId = null;
    this.activeMode = "none";
    this.isPaused = false;

    let native: NativeOperationResult = {
      ok: false,
      message: "No se pudo iniciar el motor de wallpaper."
    };
    try {
      if (useStaticWallpaper) {
        await this.controller.destroy();
        const staticStyle = mapWallpaperFitToWindowsStyle(settings.wallpaperFit);
        native = elevated
          ? await this.nativeBridge.setStaticWallpaperElevated(wallpaper.filePath, staticStyle)
          : await this.nativeBridge.setStaticWallpaper(wallpaper.filePath, staticStyle);
      } else {
        native = await this.controller.setWallpaper(wallpaper, settings, elevated);
      }
      console.log("[MotionWall:service] native result", native);
    } finally {
      this.isReplacingWallpaper = false;
    }

    if (native.ok || process.platform !== "win32") {
      this.database.markUsed(id);
      this.activeWallpaperId = id;
      this.activeMode = nextMode;
      this.isPaused = false;
    }

    this.lastNativeMessage = native.message;
    return {
      state: this.getState(),
      native
    };
  }

  pause(): WallpaperRuntimeState {
    this.controller.pause();
    this.isPaused = this.activeMode === "animated";
    return this.getState();
  }

  resume(): WallpaperRuntimeState {
    this.controller.resume();
    this.isPaused = false;
    return this.getState();
  }

  stop(): WallpaperRuntimeState {
    this.clearRestoreTimer();
    this.isStoppingWallpaper = true;
    try {
      void this.controller.destroy();
      this.activeWallpaperId = null;
      this.activeMode = "none";
      this.isPaused = false;
    } finally {
      this.isStoppingWallpaper = false;
    }
    return this.getState();
  }

  syncVolume(): void {
    this.controller.setVolume(this.settingsService.getSettings().volume);
  }

  syncSettings(partial?: Partial<AppSettings>): void {
    const relevantKeys: Array<keyof AppSettings> = [
      "volume",
      "playbackQuality",
      "wallpaperFit",
      "imageFilter",
      "invertWallpaper",
      "playbackSpeed"
    ];
    if (partial && !relevantKeys.some((key) => key in partial)) {
      return;
    }

    const settings = this.settingsService.getSettings();
    if (this.activeMode === "animated") {
      if (this.activeWallpaperId) {
        const activeWallpaper = this.database.getWallpaper(this.activeWallpaperId);
        if (
          activeWallpaper?.fileType === "image"
          && settings.imageFilter === "none"
          && !settings.invertWallpaper
        ) {
          void this.enqueueSetWallpaper(activeWallpaper.id, false).catch((error) => {
            this.lastNativeMessage = error instanceof Error ? error.message : String(error);
          });
          return;
        }
      }
      this.controller.updateSettings(settings);
      return;
    }

    if (!this.activeWallpaperId || this.activeMode !== "static") {
      return;
    }

    const wallpaper = this.database.getWallpaper(this.activeWallpaperId);
    if (!wallpaper || wallpaper.fileType !== "image") {
      return;
    }

    if (settings.imageFilter !== "none" || settings.invertWallpaper) {
      void this.enqueueSetWallpaper(wallpaper.id, false).catch((error) => {
        this.lastNativeMessage = error instanceof Error ? error.message : String(error);
      });
      return;
    }

    void this.nativeBridge.setStaticWallpaper(wallpaper.filePath, mapWallpaperFitToWindowsStyle(settings.wallpaperFit))
      .then((result) => {
        this.lastNativeMessage = result.message;
      })
      .catch((error) => {
        this.lastNativeMessage = error instanceof Error ? error.message : String(error);
      });
  }

  async ensureWallpaperAttached(reason: string): Promise<WallpaperRuntimeState> {
    if (!this.activeWallpaperId || !this.controller.isRunning()) {
      return this.getState();
    }

    console.log("[MotionWall:service] ensureWallpaperAttached", { reason, activeWallpaperId: this.activeWallpaperId });
    const result = await this.controller.ensureVisibleAndAttached(reason);
    this.lastNativeMessage = result.message;
    return this.getState();
  }

  getState(): WallpaperRuntimeState {
    return {
      activeWallpaperId: this.activeWallpaperId,
      isRunning: this.activeMode === "static" || this.controller.isRunning(),
      isPaused: this.isPaused,
      mode: this.activeMode,
      lastNativeMessage: this.lastNativeMessage ?? this.controller.getLastNativeMessage()
    };
  }

  private scheduleRestore(id: string): void {
    this.clearRestoreTimer();
    this.restoreTimer = setTimeout(() => {
      this.restoreTimer = null;
      void this.enqueueSetWallpaper(id, false).catch((error) => {
        this.lastNativeMessage = error instanceof Error ? error.message : String(error);
      });
    }, 2500);
    this.restoreTimer.unref?.();
  }

  private handleHostExit(message: string): void {
    console.warn("[MotionWall:service] wallpaper host unexpected exit", {
      message,
      activeWallpaperId: this.activeWallpaperId,
      isReplacingWallpaper: this.isReplacingWallpaper,
      isStoppingWallpaper: this.isStoppingWallpaper
    });

    this.lastNativeMessage = message;
    if (!this.activeWallpaperId || this.isReplacingWallpaper || this.isStoppingWallpaper) {
      return;
    }

    this.scheduleRestore(this.activeWallpaperId);
  }

  private clearRestoreTimer(): void {
    if (this.restoreTimer) {
      clearTimeout(this.restoreTimer);
      this.restoreTimer = null;
    }
  }
}

function mapWallpaperFitToWindowsStyle(fit: "cover" | "contain" | "fill"): string {
  if (fit === "contain") {
    return "fit";
  }
  if (fit === "fill") {
    return "stretch";
  }
  return "fill";
}
