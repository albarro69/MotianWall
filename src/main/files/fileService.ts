import { dialog, nativeImage } from "electron";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import fsSync from "node:fs";
import path from "node:path";
import {
  type ImportWallpaperRequest,
  type Wallpaper,
  type WallpaperCategory,
  type WallpaperFileType
} from "../../shared/types";
import type { MotionWallDatabase } from "../db/database";
import type { MotionWallPaths } from "../paths";
import { ThumbnailService } from "./thumbnailService";

const MAX_IMPORT_SIZE_BYTES = 250 * 1024 * 1024;

const allowedExtensions: Record<string, { fileType: WallpaperFileType; mimeType: string }> = {
  ".gif": { fileType: "gif", mimeType: "image/gif" },
  ".mp4": { fileType: "video", mimeType: "video/mp4" },
  ".webm": { fileType: "video", mimeType: "video/webm" },
  ".png": { fileType: "image", mimeType: "image/png" },
  ".jpg": { fileType: "image", mimeType: "image/jpeg" },
  ".jpeg": { fileType: "image", mimeType: "image/jpeg" },
  ".html": { fileType: "web", mimeType: "text/html" },
  ".htm": { fileType: "web", mimeType: "text/html" }
};

export class FileService {
  private readonly thumbnailService: ThumbnailService;

  constructor(
    private readonly paths: MotionWallPaths,
    private readonly database: MotionWallDatabase
  ) {
    this.thumbnailService = new ThumbnailService(paths);
  }

  async chooseAndImport(request: ImportWallpaperRequest): Promise<Wallpaper | null> {
    const result = await dialog.showOpenDialog({
      title: "Añadir fondo",
      properties: ["openFile"],
      filters: [
        {
          name: "Fondos compatibles",
          extensions: ["gif", "mp4", "webm", "png", "jpg", "jpeg", "html", "htm"]
        }
      ]
    });

    if (result.canceled || result.filePaths.length === 0) {
      return null;
    }

    return this.importFromPath(result.filePaths[0], request);
  }

  async importFromPath(sourcePath: string, request: ImportWallpaperRequest): Promise<Wallpaper> {
    const extension = path.extname(sourcePath).toLowerCase();
    const typeInfo = allowedExtensions[extension];

    if (!typeInfo) {
      throw new Error("Formato no compatible. Usa GIF, MP4, WebM, PNG, JPG o HTML.");
    }

    const stat = await fs.stat(sourcePath);
    if (!stat.isFile()) {
      throw new Error("El origen seleccionado no es un archivo.");
    }

    if (stat.size > MAX_IMPORT_SIZE_BYTES) {
      throw new Error("El archivo supera el límite inicial de 250 MB.");
    }

    const id = crypto.randomUUID();
    const title = this.normalizeTitle(request.title || path.basename(sourcePath, extension));
    const targetFileName = `${id}${extension}`;
    const targetPath = path.join(this.paths.libraryDir, targetFileName);
    await fs.copyFile(sourcePath, targetPath);

    const dimensions = this.readStaticDimensions(targetPath, typeInfo.fileType);
    const thumbnailPath = await this.resolveThumbnail(id, title, request.category, typeInfo.fileType, targetPath);
    const now = new Date().toISOString();

    return this.database.upsertWallpaper({
      id,
      title,
      category: request.category,
      fileType: typeInfo.fileType,
      mimeType: typeInfo.mimeType,
      filePath: targetPath,
      thumbnailPath,
      width: dimensions.width,
      height: dimensions.height,
      durationSeconds: null,
      isFavorite: false,
      isBundled: false,
      sourceKind: "local",
      createdAt: now,
      updatedAt: now,
      lastUsedAt: null
    });
  }

  async deleteImported(id: string): Promise<{ ok: boolean; message: string }> {
    const wallpaper = this.database.getWallpaper(id);
    if (!wallpaper) {
      throw new Error("No se encontró el fondo seleccionado para eliminar.");
    }

    if (wallpaper.isBundled || wallpaper.sourceKind !== "local") {
      throw new Error("Solo se pueden eliminar fondos importados por el usuario.");
    }

    const confirmation = await dialog.showMessageBox({
      type: "warning",
      buttons: ["Eliminar", "Cancelar"],
      defaultId: 1,
      cancelId: 1,
      title: "Eliminar fondo",
      message: `¿Eliminar "${wallpaper.title}"?`,
      detail: "Se borrará de la biblioteca y de la carpeta local de MotionWall."
    });

    if (confirmation.response !== 0) {
      return { ok: false, message: "Eliminación cancelada." };
    }

    const pathsToDelete = new Set([wallpaper.filePath, wallpaper.thumbnailPath]);
    for (const candidate of pathsToDelete) {
      await this.deleteIfInsideAppStorage(candidate);
    }

    this.database.deleteWallpaper(id);
    return { ok: true, message: `Fondo eliminado: ${wallpaper.title}` };
  }

  private async deleteIfInsideAppStorage(candidate: string): Promise<void> {
    const resolved = path.resolve(candidate);
    const allowedRoots = [
      path.resolve(this.paths.libraryDir),
      path.resolve(this.paths.thumbnailsDir)
    ];
    const insideAllowedRoot = allowedRoots.some((root) => resolved === root || resolved.startsWith(`${root}${path.sep}`));

    if (!insideAllowedRoot || !fsSync.existsSync(resolved)) {
      return;
    }

    const stat = await fs.stat(resolved);
    if (stat.isFile()) {
      await fs.unlink(resolved);
    }
  }

  private async resolveThumbnail(
    id: string,
    title: string,
    category: WallpaperCategory,
    fileType: WallpaperFileType,
    targetPath: string
  ): Promise<string> {
    if (fileType === "image" || fileType === "gif") {
      return targetPath;
    }

    return this.thumbnailService.createPlaceholder(id, title, category, fileType);
  }

  private readStaticDimensions(targetPath: string, fileType: WallpaperFileType): { width: number | null; height: number | null } {
    if (fileType !== "image" && fileType !== "gif") {
      return { width: null, height: null };
    }

    const image = nativeImage.createFromPath(targetPath);
    const size = image.getSize();
    return {
      width: size.width || null,
      height: size.height || null
    };
  }

  private normalizeTitle(title: string): string {
    const compact = title.replace(/\s+/g, " ").trim();
    return compact.length ? compact.slice(0, 80) : "Fondo importado";
  }
}
