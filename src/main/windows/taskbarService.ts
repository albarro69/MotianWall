import type { NativeOperationResult, TaskbarStyle } from "../../shared/types";
import type { SettingsService } from "../settings/settingsService";
import type { WindowsNativeBridge } from "./nativeBridge";

export class TaskbarService {
  private reapplier: NodeJS.Timeout | null = null;
  private currentStyle: TaskbarStyle = "normal";

  constructor(
    private readonly nativeBridge: WindowsNativeBridge,
    private readonly settingsService: SettingsService
  ) {}

  async setStyle(style: TaskbarStyle): Promise<NativeOperationResult> {
    const result = await this.nativeBridge.setTaskbarStyle(style);
    this.settingsService.updateSettings({ taskbarStyle: style });
    this.currentStyle = style;
    this.updateReapplier(style);
    return result;
  }

  stop(): void {
    if (this.reapplier) {
      clearInterval(this.reapplier);
      this.reapplier = null;
    }
  }

  private updateReapplier(style: TaskbarStyle): void {
    this.stop();

    if (style === "normal" || process.platform !== "win32") {
      return;
    }

    this.reapplier = setInterval(() => {
      if (this.currentStyle === style) {
        void this.nativeBridge.setTaskbarStyle(style, { quiet: true });
      }
    }, style === "transparent" ? 1500 : 4000);
    this.reapplier.unref?.();
  }
}
