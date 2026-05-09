import { contextBridge, ipcRenderer } from "electron";
import type {
  AppSettings,
  DisplayInfo,
  ImportWallpaperRequest,
  NativeOperationResult,
  TaskbarStyle,
  UpdateWallpaperMetadataRequest,
  Wallpaper,
  WallpaperFilters,
  WallpaperRuntimeState
} from "../shared/types";

const api = {
  listWallpapers: (filters?: WallpaperFilters): Promise<Wallpaper[]> => ipcRenderer.invoke("wallpapers:list", filters),
  chooseAndImportWallpaper: (request: ImportWallpaperRequest): Promise<Wallpaper | null> =>
    ipcRenderer.invoke("wallpapers:chooseAndImport", request),
  toggleFavorite: (id: string, isFavorite: boolean): Promise<Wallpaper | null> =>
    ipcRenderer.invoke("wallpapers:toggleFavorite", id, isFavorite),
  updateWallpaperMetadata: (request: UpdateWallpaperMetadataRequest): Promise<Wallpaper | null> =>
    ipcRenderer.invoke("wallpapers:updateMetadata", request),
  deleteImportedWallpaper: (id: string): Promise<{ ok: boolean; message: string }> =>
    ipcRenderer.invoke("wallpapers:deleteImported", id),
  setWallpaper: (id: string): Promise<{ state: WallpaperRuntimeState; native: NativeOperationResult }> =>
    ipcRenderer.invoke("wallpapers:set", id),
  setWallpaperElevated: (id: string): Promise<{ state: WallpaperRuntimeState; native: NativeOperationResult }> =>
    ipcRenderer.invoke("wallpapers:setElevated", id),
  pauseWallpaper: (): Promise<WallpaperRuntimeState> => ipcRenderer.invoke("wallpapers:pause"),
  resumeWallpaper: (): Promise<WallpaperRuntimeState> => ipcRenderer.invoke("wallpapers:resume"),
  stopWallpaper: (): Promise<WallpaperRuntimeState> => ipcRenderer.invoke("wallpapers:stop"),
  getWallpaperState: (): Promise<WallpaperRuntimeState> => ipcRenderer.invoke("wallpapers:state"),
  getSettings: (): Promise<AppSettings> => ipcRenderer.invoke("settings:get"),
  updateSettings: (partial: Partial<AppSettings>): Promise<AppSettings> => ipcRenderer.invoke("settings:update", partial),
  setTaskbarStyle: (style: TaskbarStyle): Promise<NativeOperationResult> => ipcRenderer.invoke("taskbar:setStyle", style),
  getDisplays: (): Promise<DisplayInfo[]> => ipcRenderer.invoke("system:getDisplays"),
  openWallpaperFolder: (): Promise<string> => ipcRenderer.invoke("system:openWallpaperFolder")
};

contextBridge.exposeInMainWorld("motionWall", api);

export type MotionWallApi = typeof api;
