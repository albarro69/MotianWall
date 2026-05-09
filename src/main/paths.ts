import { app } from "electron";
import fs from "node:fs";
import path from "node:path";

export interface MotionWallPaths {
  userDataDir: string;
  libraryDir: string;
  thumbnailsDir: string;
  dbPath: string;
  defaultWallpapersDir: string;
  windowsScriptsDir: string;
}

function ensureDir(dir: string): void {
  fs.mkdirSync(dir, { recursive: true });
}

export function getMotionWallPaths(): MotionWallPaths {
  const userDataDir = app.getPath("userData");
  const libraryDir = path.join(userDataDir, "wallpapers");
  const thumbnailsDir = path.join(userDataDir, "thumbnails");
  const dbPath = path.join(userDataDir, "motionwall.sqlite");
  const defaultWallpapersDir = app.isPackaged
    ? path.join(process.resourcesPath, "default-wallpapers")
    : path.join(app.getAppPath(), "public", "default-wallpapers");
  const windowsScriptsDir = app.isPackaged
    ? path.join(process.resourcesPath, "scripts", "windows")
    : path.join(app.getAppPath(), "scripts", "windows");

  ensureDir(userDataDir);
  ensureDir(libraryDir);
  ensureDir(thumbnailsDir);

  return {
    userDataDir,
    libraryDir,
    thumbnailsDir,
    dbPath,
    defaultWallpapersDir,
    windowsScriptsDir
  };
}
