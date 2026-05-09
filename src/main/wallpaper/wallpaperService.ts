import type {
  NativeOperationResult,
  WallpaperRuntimeState
} from "../../shared/types";
import fs from "node:fs";
import type { MotionWallDatabase } from "../db/database";
import type { MotionWallPaths } from "../paths";
import type { SettingsService } from "../settings/settingsService";
import { WallpaperHostController } from "./wallpaperHostController";

export class WallpaperService {
  private readonly controller: WallpaperHostController;
  private activeWallpaperId: string | null = null;
  private isPaused = false;
  private lastNativeMessage: string | null = null;
  private isReplacingWallpaper = false;
  private isStoppingWallpaper = false;
  private restoreTimer: NodeJS.Timeout | null = null;

  constructor(
    private readonly database: MotionWallDatabase,
    private readonly settingsService: SettingsService,
    paths: MotionWallPaths
  ) {
    this.controller = new WallpaperHostController(paths);
  }

  async setWallpaper(id: string): Promise<{ state: WallpaperRuntimeState; native: NativeOperationResult }> {
    console.log("[MotionWall:service] setWallpaper called", { id });
    return this.setWallpaperInternal(id, false);
  }

  async setWallpaperElevated(id: string): Promise<{ state: WallpaperRuntimeState; native: NativeOperationResult }> {
    console.log("[MotionWall:service] setWallpaperElevated called", { id });
    return this.setWallpaperInternal(id, true);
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
    this.clearRestoreTimer();
    this.isReplacingWallpaper = true;
    this.activeWallpaperId = null;
    this.isPaused = false;

    let native: NativeOperationResult = {
      ok: false,
      message: "No se pudo iniciar el motor de wallpaper."
    };
    try {
      native = await this.controller.setWallpaper(wallpaper, settings, elevated);
      console.log("[MotionWall:service] native result", native);
    } finally {
      this.isReplacingWallpaper = false;
    }

    if (native.ok || process.platform !== "win32") {
      this.database.markUsed(id);
      this.activeWallpaperId = id;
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
    this.isPaused = true;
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
      this.isPaused = false;
    } finally {
      this.isStoppingWallpaper = false;
    }
    return this.getState();
  }

  syncVolume(): void {
    this.controller.setVolume(this.settingsService.getSettings().volume);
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
      isRunning: this.controller.isRunning(),
      isPaused: this.isPaused,
      lastNativeMessage: this.lastNativeMessage ?? this.controller.getLastNativeMessage()
    };
  }

  private scheduleRestore(id: string): void {
    this.clearRestoreTimer();
    this.restoreTimer = setTimeout(() => {
      this.restoreTimer = null;
      void this.setWallpaperInternal(id, false).catch((error) => {
        this.lastNativeMessage = error instanceof Error ? error.message : String(error);
      });
    }, 2500);
    this.restoreTimer.unref?.();
  }

  private clearRestoreTimer(): void {
    if (this.restoreTimer) {
      clearTimeout(this.restoreTimer);
      this.restoreTimer = null;
    }
  }
}
