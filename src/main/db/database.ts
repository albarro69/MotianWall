import Database from "better-sqlite3";
import path from "node:path";
import {
  type AppSettings,
  DEFAULT_SETTINGS,
  normalizeTaskbarStyle,
  type SortMode,
  type Wallpaper,
  type WallpaperCategory,
  type WallpaperFilters,
  type WallpaperFileType,
  type WallpaperSourceKind
} from "../../shared/types";
import { toMotionWallMediaUrl } from "../mediaProtocol";
import type { MotionWallPaths } from "../paths";

interface WallpaperRow {
  id: string;
  title: string;
  category: WallpaperCategory;
  file_type: WallpaperFileType;
  mime_type: string;
  file_path: string;
  thumbnail_path: string;
  width: number | null;
  height: number | null;
  duration_seconds: number | null;
  is_favorite: number;
  is_bundled: number;
  source_kind: WallpaperSourceKind;
  created_at: string;
  updated_at: string;
  last_used_at: string | null;
}

const bundledWallpapers: Array<{
  id: string;
  title: string;
  category: WallpaperCategory;
  fileType: WallpaperFileType;
  fileName: string;
  thumbnailName: string;
}> = [
  {
    id: "bundled-aurora-flow",
    title: "Aurora Flow",
    category: "abstracto",
    fileType: "web",
    fileName: "aurora-flow.html",
    thumbnailName: "aurora-flow-thumb.svg"
  },
  {
    id: "bundled-quiet-grid",
    title: "Quiet Grid",
    category: "minimalista",
    fileType: "web",
    fileName: "quiet-grid.html",
    thumbnailName: "quiet-grid-thumb.svg"
  },
  {
    id: "bundled-deep-meadow",
    title: "Deep Meadow",
    category: "naturaleza",
    fileType: "web",
    fileName: "deep-meadow.html",
    thumbnailName: "deep-meadow-thumb.svg"
  },
  {
    id: "bundled-prism-drift",
    title: "Prism Drift",
    category: "abstracto",
    fileType: "web",
    fileName: "prism-drift.html",
    thumbnailName: "prism-drift-thumb.svg"
  },
  {
    id: "bundled-midnight-lines",
    title: "Midnight Lines",
    category: "minimalista",
    fileType: "web",
    fileName: "midnight-lines.html",
    thumbnailName: "midnight-lines-thumb.svg"
  },
  {
    id: "bundled-soft-horizon",
    title: "Soft Horizon",
    category: "naturaleza",
    fileType: "web",
    fileName: "soft-horizon.html",
    thumbnailName: "soft-horizon-thumb.svg"
  },
  {
    id: "bundled-liquid-violet",
    title: "Liquid Violet",
    category: "abstracto",
    fileType: "web",
    fileName: "liquid-violet.html",
    thumbnailName: "liquid-violet-thumb.svg"
  },
  {
    id: "bundled-calm-stars",
    title: "Calm Stars",
    category: "minimalista",
    fileType: "web",
    fileName: "calm-stars.html",
    thumbnailName: "calm-stars-thumb.svg"
  },
  {
    id: "bundled-lunar-mist",
    title: "Lunar Mist",
    category: "naturaleza",
    fileType: "web",
    fileName: "lunar-mist.html",
    thumbnailName: "lunar-mist-thumb.svg"
  }
];

export class MotionWallDatabase {
  private readonly db: Database.Database;
  private readonly paths: MotionWallPaths;

  constructor(paths: MotionWallPaths) {
    this.paths = paths;
    this.db = new Database(paths.dbPath);
    this.db.pragma("journal_mode = WAL");
    this.db.pragma("foreign_keys = ON");
    this.migrate();
    this.seedBundledWallpapers();
  }

  close(): void {
    this.db.close();
  }

  listWallpapers(filters: WallpaperFilters = {}): Wallpaper[] {
    const where: string[] = [];
    const params: Array<string | number> = [];

    if (filters.category && filters.category !== "todos") {
      where.push("category = ?");
      params.push(filters.category);
    }

    if (filters.favoritesOnly) {
      where.push("is_favorite = 1");
    }

    if (filters.query?.trim()) {
      where.push("(LOWER(title) LIKE ? OR LOWER(category) LIKE ? OR LOWER(file_type) LIKE ?)");
      const needle = `%${filters.query.trim().toLowerCase()}%`;
      params.push(needle, needle, needle);
    }

    const orderBy = this.sortClause(filters.sort ?? "recientes");
    const query = `
      SELECT * FROM wallpapers
      ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
      ORDER BY ${orderBy}
    `;

    return this.db.prepare(query).all(...params).map((row) => this.mapWallpaper(row as WallpaperRow));
  }

  getWallpaper(id: string): Wallpaper | null {
    const row = this.db.prepare("SELECT * FROM wallpapers WHERE id = ?").get(id) as WallpaperRow | undefined;
    return row ? this.mapWallpaper(row) : null;
  }

  upsertWallpaper(wallpaper: Wallpaper): Wallpaper {
    this.db.prepare(`
      INSERT INTO wallpapers (
        id, title, category, file_type, mime_type, file_path, thumbnail_path,
        width, height, duration_seconds, is_favorite, is_bundled, source_kind,
        created_at, updated_at, last_used_at
      )
      VALUES (
        @id, @title, @category, @fileType, @mimeType, @filePath, @thumbnailPath,
        @width, @height, @durationSeconds, @isFavorite, @isBundled, @sourceKind,
        @createdAt, @updatedAt, @lastUsedAt
      )
      ON CONFLICT(id) DO UPDATE SET
        title = excluded.title,
        category = excluded.category,
        file_type = excluded.file_type,
        mime_type = excluded.mime_type,
        file_path = excluded.file_path,
        thumbnail_path = excluded.thumbnail_path,
        width = excluded.width,
        height = excluded.height,
        duration_seconds = excluded.duration_seconds,
        is_favorite = excluded.is_favorite,
        is_bundled = excluded.is_bundled,
        source_kind = excluded.source_kind,
        updated_at = excluded.updated_at,
        last_used_at = excluded.last_used_at
    `).run({
      ...wallpaper,
      isFavorite: wallpaper.isFavorite ? 1 : 0,
      isBundled: wallpaper.isBundled ? 1 : 0
    });

    const saved = this.getWallpaper(wallpaper.id);
    if (!saved) {
      throw new Error(`No se pudo guardar el wallpaper ${wallpaper.id}`);
    }
    return saved;
  }

  updateFavorite(id: string, isFavorite: boolean): Wallpaper | null {
    this.db.prepare("UPDATE wallpapers SET is_favorite = ?, updated_at = ? WHERE id = ?").run(
      isFavorite ? 1 : 0,
      new Date().toISOString(),
      id
    );
    return this.getWallpaper(id);
  }

  updateMediaMetadata(id: string, metadata: { width?: number | null; height?: number | null; durationSeconds?: number | null }): Wallpaper | null {
    const current = this.getWallpaper(id);
    if (!current) {
      return null;
    }

    this.db.prepare(`
      UPDATE wallpapers
      SET width = ?, height = ?, duration_seconds = ?, updated_at = ?
      WHERE id = ?
    `).run(
      metadata.width ?? current.width,
      metadata.height ?? current.height,
      metadata.durationSeconds ?? current.durationSeconds,
      new Date().toISOString(),
      id
    );

    return this.getWallpaper(id);
  }

  markUsed(id: string): Wallpaper | null {
    this.db.prepare("UPDATE wallpapers SET last_used_at = ?, updated_at = ? WHERE id = ?").run(
      new Date().toISOString(),
      new Date().toISOString(),
      id
    );
    return this.getWallpaper(id);
  }

  deleteWallpaper(id: string): void {
    this.db.prepare("DELETE FROM wallpapers WHERE id = ?").run(id);
  }

  getSetting<T extends keyof AppSettings>(key: T): AppSettings[T] | undefined {
    const row = this.db.prepare("SELECT value FROM settings WHERE key = ?").get(key) as { value: string } | undefined;
    return row ? JSON.parse(row.value) as AppSettings[T] : undefined;
  }

  setSetting<T extends keyof AppSettings>(key: T, value: AppSettings[T]): void {
    this.db.prepare(`
      INSERT INTO settings (key, value, updated_at)
      VALUES (?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
    `).run(key, JSON.stringify(value), new Date().toISOString());
  }

  getSettings(): AppSettings {
    const rows = this.db.prepare("SELECT key, value FROM settings").all() as Array<{ key: keyof AppSettings; value: string }>;
    const settings: AppSettings = {
      ...DEFAULT_SETTINGS,
      wallpaperDirectory: this.paths.libraryDir
    };

    for (const row of rows) {
      (settings as unknown as Record<string, unknown>)[row.key] = JSON.parse(row.value);
    }

    if (!settings.wallpaperDirectory) {
      settings.wallpaperDirectory = this.paths.libraryDir;
    }

    settings.taskbarStyle = normalizeTaskbarStyle(settings.taskbarStyle);

    return settings;
  }

  private migrate(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS wallpapers (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        category TEXT NOT NULL,
        file_type TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        file_path TEXT NOT NULL,
        thumbnail_path TEXT NOT NULL,
        width INTEGER,
        height INTEGER,
        duration_seconds REAL,
        is_favorite INTEGER NOT NULL DEFAULT 0,
        is_bundled INTEGER NOT NULL DEFAULT 0,
        source_kind TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        last_used_at TEXT
      );

      CREATE INDEX IF NOT EXISTS idx_wallpapers_category ON wallpapers(category);
      CREATE INDEX IF NOT EXISTS idx_wallpapers_favorite ON wallpapers(is_favorite);
      CREATE INDEX IF NOT EXISTS idx_wallpapers_last_used ON wallpapers(last_used_at);

      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);
  }

  private seedBundledWallpapers(): void {
    const now = new Date().toISOString();
    const keepIds = bundledWallpapers.map((wallpaper) => wallpaper.id);
    const placeholders = keepIds.map(() => "?").join(", ");

    this.db.prepare(`
      DELETE FROM wallpapers
      WHERE source_kind = 'bundled'
      AND id NOT IN (${placeholders})
    `).run(...keepIds);

    const insert = this.db.prepare(`
      INSERT OR IGNORE INTO wallpapers (
        id, title, category, file_type, mime_type, file_path, thumbnail_path,
        width, height, duration_seconds, is_favorite, is_bundled, source_kind,
        created_at, updated_at, last_used_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 1, 'bundled', ?, ?, NULL)
    `);

    for (const wallpaper of bundledWallpapers) {
      insert.run(
        wallpaper.id,
        wallpaper.title,
        wallpaper.category,
        wallpaper.fileType,
        "text/html",
        path.join(this.paths.defaultWallpapersDir, wallpaper.fileName),
        path.join(this.paths.defaultWallpapersDir, wallpaper.thumbnailName),
        1920,
        1080,
        null,
        now,
        now
      );
    }
  }

  private sortClause(sort: SortMode): string {
    if (sort === "favoritos") {
      return "is_favorite DESC, last_used_at DESC NULLS LAST, title COLLATE NOCASE ASC";
    }
    if (sort === "nombre") {
      return "title COLLATE NOCASE ASC";
    }
    return "last_used_at DESC NULLS LAST, created_at DESC";
  }

  private mapWallpaper(row: WallpaperRow): Wallpaper {
    return {
      id: row.id,
      title: row.title,
      category: row.category,
      fileType: row.file_type,
      mimeType: row.mime_type,
      filePath: row.file_path,
      thumbnailPath: row.thumbnail_path,
      fileUrl: toMotionWallMediaUrl(row.file_path),
      thumbnailUrl: toMotionWallMediaUrl(row.thumbnail_path),
      width: row.width,
      height: row.height,
      durationSeconds: row.duration_seconds,
      isFavorite: row.is_favorite === 1,
      isBundled: row.is_bundled === 1,
      sourceKind: row.source_kind,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      lastUsedAt: row.last_used_at
    };
  }

}
