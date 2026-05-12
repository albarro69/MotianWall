export const WALLPAPER_CATEGORIES = [
  "anime",
  "naturaleza",
  "abstracto",
  "minimalista",
  "coches",
  "juegos",
  "series",
  "personalizado"
] as const;

export type WallpaperCategory = (typeof WALLPAPER_CATEGORIES)[number];

export const TASKBAR_STYLES = [
  "normal",
  "transparent",
  "blur",
  "acrylic"
] as const;

export type TaskbarStyle = (typeof TASKBAR_STYLES)[number];

export type WallpaperFileType = "gif" | "video" | "image" | "web";
export type WallpaperSourceKind = "bundled" | "local";
export type PlaybackQuality = "baja" | "media" | "alta";
export type ThemeMode = "dark" | "light";
export type SortMode = "recientes" | "favoritos" | "nombre";
export type WallpaperRuntimeMode = "none" | "static" | "animated";
export type WallpaperFit = "cover" | "contain" | "fill";
export type ImageFilter = "none" | "soft" | "cinematic" | "mono";
export type ImportBackdrop = "dark" | "violet" | "rose" | "panel";

export interface Wallpaper {
  id: string;
  title: string;
  category: WallpaperCategory;
  fileType: WallpaperFileType;
  mimeType: string;
  filePath: string;
  thumbnailPath: string;
  fileUrl?: string;
  thumbnailUrl?: string;
  width: number | null;
  height: number | null;
  durationSeconds: number | null;
  isFavorite: boolean;
  isBundled: boolean;
  sourceKind: WallpaperSourceKind;
  createdAt: string;
  updatedAt: string;
  lastUsedAt: string | null;
}

export interface WallpaperFilters {
  category?: WallpaperCategory | "todos";
  query?: string;
  favoritesOnly?: boolean;
  sort?: SortMode;
}

export interface ImportWallpaperRequest {
  title?: string;
  category: WallpaperCategory;
}

export interface UpdateWallpaperMetadataRequest {
  id: string;
  width?: number | null;
  height?: number | null;
  durationSeconds?: number | null;
}

export interface AppSettings {
  theme: ThemeMode;
  launchAtStartup: boolean;
  pauseOnBattery: boolean;
  pauseOnFullscreen: boolean;
  playbackQuality: PlaybackQuality;
  monitorId: string | null;
  volume: number;
  wallpaperDirectory: string;
  taskbarStyle: TaskbarStyle;
  lowPowerMode: boolean;
  wallpaperFit: WallpaperFit;
  imageFilter: ImageFilter;
  invertWallpaper: boolean;
  playbackSpeed: number;
  themeColor: string;
  importBackdrop: ImportBackdrop;
}

export interface WallpaperRuntimeState {
  activeWallpaperId: string | null;
  isRunning: boolean;
  isPaused: boolean;
  mode: WallpaperRuntimeMode;
  lastNativeMessage: string | null;
}

export interface NativeOperationResult {
  ok: boolean;
  message: string;
  details?: string;
}

export interface DisplayInfo {
  id: string;
  label: string;
  width: number;
  height: number;
  scaleFactor: number;
  isPrimary: boolean;
}

export const DEFAULT_SETTINGS: AppSettings = {
  theme: "dark",
  launchAtStartup: false,
  pauseOnBattery: true,
  pauseOnFullscreen: true,
  playbackQuality: "media",
  monitorId: null,
  volume: 0,
  wallpaperDirectory: "",
  taskbarStyle: "normal",
  lowPowerMode: true,
  wallpaperFit: "cover",
  imageFilter: "none",
  invertWallpaper: false,
  playbackSpeed: 1,
  themeColor: "#d8b4fe",
  importBackdrop: "violet"
};

export const LEGAL_DISCLAIMER =
  "MotionWall no incluye assets protegidos. Los usuarios son responsables de tener derechos sobre los fondos que importan y usan localmente.";

export function normalizeTaskbarStyle(value: unknown): TaskbarStyle {
  if (value === "transparente") {
    return "transparent";
  }
  if (value === "translucida") {
    return "blur";
  }
  if (value === "acrilica") {
    return "acrylic";
  }
  if (value === "transparent" || value === "blur" || value === "acrylic" || value === "normal") {
    return value;
  }
  return "normal";
}
