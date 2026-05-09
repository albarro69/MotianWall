import { app } from "electron";
import type { AppSettings } from "../../shared/types";
import type { MotionWallDatabase } from "../db/database";

export class SettingsService {
  constructor(private readonly database: MotionWallDatabase) {}

  getSettings(): AppSettings {
    const settings = this.database.getSettings();
    const loginSettings = app.getLoginItemSettings();
    return {
      ...settings,
      launchAtStartup: loginSettings.openAtLogin
    };
  }

  updateSettings(partial: Partial<AppSettings>): AppSettings {
    for (const [key, value] of Object.entries(partial) as Array<[keyof AppSettings, AppSettings[keyof AppSettings]]>) {
      if (typeof value === "undefined") {
        continue;
      }
      this.database.setSetting(key, value as never);
    }

    if (typeof partial.launchAtStartup === "boolean") {
      app.setLoginItemSettings({
        openAtLogin: partial.launchAtStartup,
        openAsHidden: true
      });
    }

    return this.getSettings();
  }
}
