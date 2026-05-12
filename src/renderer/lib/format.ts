import type { TaskbarStyle, WallpaperCategory, WallpaperFileType } from "@shared/types";

export function formatDuration(seconds: number | null): string {
  if (!seconds || !Number.isFinite(seconds)) {
    return "";
  }

  const minutes = Math.floor(seconds / 60);
  const rest = Math.round(seconds % 60).toString().padStart(2, "0");
  return `${minutes}:${rest}`;
}

export function formatResolution(width: number | null, height: number | null): string {
  if (!width || !height) {
    return "Resolución pendiente";
  }

  return `${width} x ${height}`;
}

export function formatCategory(category: WallpaperCategory): string {
  const labels: Record<WallpaperCategory, string> = {
    anime: "Anime",
    naturaleza: "Naturaleza",
    abstracto: "Abstracto",
    minimalista: "Minimalista",
    coches: "Coches",
    juegos: "Juegos",
    series: "Series",
    personalizado: "Personalizado"
  };
  return labels[category];
}

export function formatFileType(fileType: WallpaperFileType): string {
  const labels: Record<WallpaperFileType, string> = {
    gif: "GIF",
    video: "Video",
    image: "Imagen",
    web: "Web"
  };
  return labels[fileType];
}

export function formatTaskbarStyle(style: TaskbarStyle): string {
  const labels: Record<TaskbarStyle, string> = {
    normal: "Normal",
    transparent: "Transparente",
    blur: "Blur",
    acrylic: "Acrylic"
  };
  return labels[style];
}
