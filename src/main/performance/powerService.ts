import { powerMonitor } from "electron";
import type { SettingsService } from "../settings/settingsService";
import type { WallpaperService } from "../wallpaper/wallpaperService";
import type { WindowsNativeBridge } from "../windows/nativeBridge";

export class PowerService {
  private readonly pauseReasons = new Set<"battery" | "fullscreen">();
  private fullscreenTimer: NodeJS.Timeout | null = null;

  constructor(
    private readonly settingsService: SettingsService,
    private readonly wallpaperService: WallpaperService,
    private readonly nativeBridge: WindowsNativeBridge
  ) {}

  start(): void {
    powerMonitor.on("on-battery", () => this.handleBatteryChange(true));
    powerMonitor.on("on-ac", () => this.handleBatteryChange(false));

    this.fullscreenTimer = setInterval(() => {
      void this.handleFullscreenCheck();
    }, 15000);

    if (typeof powerMonitor.isOnBatteryPower === "function" && powerMonitor.isOnBatteryPower()) {
      this.handleBatteryChange(true);
    }
  }

  stop(): void {
    if (this.fullscreenTimer) {
      clearInterval(this.fullscreenTimer);
      this.fullscreenTimer = null;
    }
  }

  private handleBatteryChange(onBattery: boolean): void {
    const settings = this.settingsService.getSettings();
    if (!settings.lowPowerMode || !settings.pauseOnBattery) {
      this.pauseReasons.delete("battery");
      this.applyPauseState();
      return;
    }

    if (onBattery && this.wallpaperService.getState().isRunning) {
      this.pauseReasons.add("battery");
      this.applyPauseState();
    }

    if (!onBattery && this.pauseReasons.has("battery")) {
      this.pauseReasons.delete("battery");
      this.applyPauseState();
    }
  }

  private async handleFullscreenCheck(): Promise<void> {
    const settings = this.settingsService.getSettings();
    if (!settings.lowPowerMode || !settings.pauseOnFullscreen) {
      this.pauseReasons.delete("fullscreen");
      this.applyPauseState();
      return;
    }

    if (!this.wallpaperService.getState().isRunning) {
      this.pauseReasons.delete("fullscreen");
      return;
    }

    const fullscreen = await this.nativeBridge.isForegroundFullscreen();
    if (fullscreen) {
      this.pauseReasons.add("fullscreen");
      this.applyPauseState();
      return;
    }

    if (this.pauseReasons.has("fullscreen")) {
      this.pauseReasons.delete("fullscreen");
      this.applyPauseState();
    }
  }

  private applyPauseState(): void {
    const state = this.wallpaperService.getState();
    if (!state.isRunning) {
      return;
    }

    if (this.pauseReasons.size > 0 && !state.isPaused) {
      this.wallpaperService.pause();
      return;
    }

    if (this.pauseReasons.size === 0 && state.isPaused) {
      this.wallpaperService.resume();
    }
  }
}
