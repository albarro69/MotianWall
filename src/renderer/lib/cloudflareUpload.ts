import { getCurrentSession } from "@renderer/lib/supabase";

export interface UploadedWallpaperFile {
  key: string;
  url: string;
  contentType: string;
  size: number;
  originalName: string;
}

const uploadBaseUrl = import.meta.env.VITE_MOTIONWALL_UPLOAD_URL;
export const MAX_WALLPAPER_UPLOAD_BYTES = 20 * 1024 * 1024;
export const MAX_WALLPAPER_UPLOAD_MB = Math.round(MAX_WALLPAPER_UPLOAD_BYTES / 1024 / 1024);
export const ALLOWED_WALLPAPER_UPLOAD_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif"
]);

export const isCloudflareUploadConfigured = Boolean(uploadBaseUrl);

export function isMotionWallUploadUrl(url: string) {
  return Boolean(uploadBaseUrl && url.startsWith(uploadBaseUrl.replace(/\/$/, "")));
}

export async function uploadWallpaperFile(file: File): Promise<UploadedWallpaperFile> {
  if (file.size > MAX_WALLPAPER_UPLOAD_BYTES) {
    throw new Error(`Archivo demasiado grande. Maximo ${MAX_WALLPAPER_UPLOAD_MB} MB.`);
  }

  if (!ALLOWED_WALLPAPER_UPLOAD_MIME_TYPES.has(file.type)) {
    throw new Error("Formato no permitido. De momento solo JPG, PNG, WebP y GIF.");
  }

  if (!uploadBaseUrl) {
    throw new Error("Falta VITE_MOTIONWALL_UPLOAD_URL en .env.");
  }

  const session = await getCurrentSession();
  if (!session?.access_token) {
    throw new Error("Inicia sesion antes de subir archivos.");
  }

  const formData = new FormData();
  formData.set("file", file);

  const response = await fetch(`${uploadBaseUrl.replace(/\/$/, "")}/upload`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${session.access_token}`
    },
    body: formData
  });

  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload?.ok) {
    throw new Error(payload?.error || "No se pudo subir el archivo a Cloudflare R2.");
  }

  return {
    key: String(payload.key),
    url: String(payload.url),
    contentType: String(payload.contentType),
    size: Number(payload.size),
    originalName: String(payload.originalName)
  };
}

export function wallpaperFileTypeFromMime(mimeType: string) {
  if (mimeType === "image/gif") return "gif";
  if (mimeType.startsWith("image/")) return "image";
  if (mimeType.startsWith("video/")) return "video";
  return "web";
}
