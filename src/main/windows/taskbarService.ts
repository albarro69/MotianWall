import type { NativeOperationResult, TaskbarStyle } from "../../shared/types";
import type { SettingsService } from "../settings/settingsService";
import type { WindowsNativeBridge } from "./nativeBridge";

export class TaskbarService {
  private reapplier: NodeJS.Timeout | null = null;

  constructor(
    private readonly nativeBridge: WindowsNativeBridge,
    private readonly settingsService: SettingsService
  ) {}

  async setStyle(style: TaskbarStyle): Promise<NativeOperationResult> {
    const result = await this.nativeBridge.setTaskbarStyle(style);
    this.settingsService.updateSettings({ taskbarStyle: style });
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
      void this.nativeBridge.setTaskbarStyle(style);
    }, 3500);
    this.reapplier.unref?.();
  }
}
