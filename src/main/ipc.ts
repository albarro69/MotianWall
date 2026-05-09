import { ipcMain, screen, shell } from "electron";
import type {
  AppSettings,
  DisplayInfo,
  ImportWallpaperRequest,
  TaskbarStyle,
  UpdateWallpaperMetadataRequest,
  WallpaperFilters
} from "../shared/types";
import type { MotionWallDatabase } from "./db/database";
import type { FileService } from "./files/fileService";
import type { SettingsService } from "./settings/settingsService";
import type { WallpaperService } from "./wallpaper/wallpaperService";
import type { TaskbarService } from "./windows/taskbarService";

export interface IpcServices {
  database: MotionWallDatabase;
  fileService: FileService;
  settingsService: SettingsService;
  wallpaperService: WallpaperService;
  taskbarService: TaskbarService;
}

export function registerIpcHandlers(services: IpcServices): void {
  ipcMain.handle("wallpapers:list", (_event, filters?: WallpaperFilters) => {
    return services.database.listWallpapers(filters);
  });

  ipcMain.handle("wallpapers:chooseAndImport", (_event, request: ImportWallpaperRequest) => {
    return services.fileService.chooseAndImport(request);
  });

  ipcMain.handle("wallpapers:toggleFavorite", (_event, id: string, isFavorite: boolean) => {
    return services.database.updateFavorite(id, isFavorite);
  });

  ipcMain.handle("wallpapers:updateMetadata", (_event, request: UpdateWallpaperMetadataRequest) => {
    return services.database.updateMediaMetadata(request.id, request);
  });

  ipcMain.handle("wallpapers:deleteImported", async (_event, id: string) => {
    const state = services.wallpaperService.getState();
    if (state.activeWallpaperId === id) {
      services.wallpaperService.stop();
    }
    return services.fileService.deleteImported(id);
  });

  ipcMain.handle("wallpapers:set", (_event, id: string) => {
    console.log("[MotionWall:ipc] wallpapers:set", { id });
    return services.wallpaperService.setWallpaper(id);
  });

  ipcMain.handle("wallpapers:setElevated", (_event, id: string) => {
    console.log("[MotionWall:ipc] wallpapers:setElevated", { id });
    return services.wallpaperService.setWallpaperElevated(id);
  });

  ipcMain.handle("wallpapers:pause", () => {
    return services.wallpaperService.pause();
  });

  ipcMain.handle("wallpapers:resume", () => {
    return services.wallpaperService.resume();
  });

  ipcMain.handle("wallpapers:stop", () => {
    return services.wallpaperService.stop();
  });

  ipcMain.handle("wallpapers:state", () => {
    return services.wallpaperService.getState();
  });

  ipcMain.handle("settings:get", () => {
    return services.settingsService.getSettings();
  });

  ipcMain.handle("settings:update", (_event, partial: Partial<AppSettings>) => {
    const settings = services.settingsService.updateSettings(partial);
    if (typeof partial.volume === "number") {
      services.wallpaperService.syncVolume();
    }
    return settings;
  });

  ipcMain.handle("taskbar:setStyle", async (_event, style: TaskbarStyle) => {
    return services.taskbarService.setStyle(style);
  });

  ipcMain.handle("system:getDisplays", (): DisplayInfo[] => {
    const primaryId = screen.getPrimaryDisplay().id;
    return screen.getAllDisplays().map((display, index) => ({
      id: String(display.id),
      label: display.id === primaryId ? `Monitor principal (${index + 1})` : `Monitor ${index + 1}`,
      width: display.bounds.width,
      height: display.bounds.height,
      scaleFactor: display.scaleFactor,
      isPrimary: display.id === primaryId
    }));
  });

  ipcMain.handle("system:openWallpaperFolder", async () => {
    const settings = services.settingsService.getSettings();
    return shell.openPath(settings.wallpaperDirectory);
  });
}
