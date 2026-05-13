import { app, BrowserWindow, Menu, Tray } from "electron";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { MotionWallDatabase } from "./db/database";
import { FileService } from "./files/fileService";
import { registerIpcHandlers } from "./ipc";
import { registerMotionWallProtocol, registerMotionWallSchemes } from "./mediaProtocol";
import { getMotionWallPaths } from "./paths";
import { PowerService } from "./performance/powerService";
import { SettingsService } from "./settings/settingsService";
import { runWallpaperHost } from "./wallpaper/wallpaperHostRunner";
import { WallpaperService } from "./wallpaper/wallpaperService";
import { WindowsNativeBridge } from "./windows/nativeBridge";
import { TaskbarService } from "./windows/taskbarService";

let mainWindow: BrowserWindow | null = null;
let database: MotionWallDatabase | null = null;
let powerService: PowerService | null = null;
let taskbarServiceInstance: TaskbarService | null = null;
let wallpaperServiceInstance: WallpaperService | null = null;
let tray: Tray | null = null;
let isQuitting = false;
const isWallpaperHostProcess = process.argv.includes("--motionwall-wallpaper-host");

function appendStartupLog(message: string): void {
  if (isWallpaperHostProcess) {
    return;
  }

  try {
    const logDir = path.join(app.getPath("userData"), "logs");
    fs.mkdirSync(logDir, { recursive: true });
    fs.appendFileSync(path.join(logDir, "main.log"), `[${new Date().toISOString()}] ${message}\n`, "utf8");
  } catch {
    // Logging must never block app startup.
  }
}

process.on("uncaughtException", (error) => {
  appendStartupLog(`uncaughtException ${error instanceof Error ? error.stack ?? error.message : String(error)}`);
});

process.on("unhandledRejection", (reason) => {
  appendStartupLog(`unhandledRejection ${reason instanceof Error ? reason.stack ?? reason.message : String(reason)}`);
});

if (!isWallpaperHostProcess) {
  const gotLock = app.requestSingleInstanceLock();
  if (!gotLock) {
    app.quit();
  } else {
    app.on("second-instance", () => showMainWindow());
  }
}

registerMotionWallSchemes();

if (isWallpaperHostProcess) {
  app.setPath("userData", path.join(app.getPath("appData"), "MotionWall", "wallpaper-host"));
  app.commandLine.appendSwitch("disable-backgrounding-occluded-windows");
  app.commandLine.appendSwitch("disable-background-timer-throttling");
  app.commandLine.appendSwitch("disable-renderer-backgrounding");
  app.commandLine.appendSwitch("disable-features", "CalculateNativeWinOcclusion");
  app.commandLine.appendSwitch("disable-http-cache");
  app.commandLine.appendSwitch("disable-gpu-shader-disk-cache");
  app.commandLine.appendSwitch("disk-cache-size", "1");
  app.commandLine.appendSwitch("media-cache-size", "1");
}

function getAppIconPath(): string {
  return app.isPackaged
    ? path.join(process.resourcesPath, "motionwall-logo.png")
    : path.join(app.getAppPath(), "public", "motionwall-logo.png");
}

function showMainWindow(): void {
  if (!mainWindow) {
    return;
  }

  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }
  mainWindow.show();
  mainWindow.focus();
}

function createTray(wallpaperService: WallpaperService): void {
  if (tray) {
    return;
  }

  tray = new Tray(getAppIconPath());
  tray.setToolTip("MotionWall");
  tray.setContextMenu(Menu.buildFromTemplate([
    {
      label: "Mostrar MotionWall",
      click: () => showMainWindow()
    },
    {
      label: "Reanclar wallpaper",
      click: () => {
        void wallpaperService.ensureWallpaperAttached("bandeja del sistema");
      }
    },
    {
      label: "Detener wallpaper",
      click: () => {
        wallpaperService.stop();
      }
    },
    { type: "separator" },
    {
      label: "Salir",
      click: () => {
        isQuitting = true;
        wallpaperService.stop();
        app.quit();
      }
    }
  ]));
  tray.on("double-click", () => showMainWindow());
}

async function createMainWindow(wallpaperService?: WallpaperService): Promise<void> {
  mainWindow = new BrowserWindow({
    width: 1240,
    height: 820,
    minWidth: 980,
    minHeight: 680,
    title: "MotionWall",
    icon: getAppIconPath(),
    backgroundColor: "#0b1020",
    show: true,
    titleBarStyle: process.platform === "darwin" ? "hidden" : "default",
    trafficLightPosition: { x: 16, y: 16 },
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  mainWindow.setMenuBarVisibility(false);
  mainWindow.removeMenu();

  mainWindow.on("close", (event) => {
    if (!isQuitting && process.platform === "win32") {
      event.preventDefault();
      mainWindow?.hide();
    }
  });

  mainWindow.on("closed", () => {
    mainWindow = null;
    if (process.platform !== "darwin" && !tray) {
      app.quit();
    }
  });

  (mainWindow as unknown as { on(event: string, listener: (...args: unknown[]) => void): void }).on("minimize", (event) => {
    if (process.platform === "win32") {
      if (event && typeof event === "object" && "preventDefault" in event && typeof event.preventDefault === "function") {
        event.preventDefault();
      }
      mainWindow?.hide();
    }
  });

  if (process.env.VITE_DEV_SERVER_URL) {
    await mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    const rendererIndex = app.isPackaged
      ? path.join(process.resourcesPath, "dist", "index.html")
      : path.join(__dirname, "../../dist/index.html");
    await mainWindow.loadURL(pathToFileURL(rendererIndex).toString());
  }
}

app.setName("MotionWall");
app.setAppUserModelId(isWallpaperHostProcess ? "dev.motionwall.wallpaper-host" : "dev.motionwall.app");

void app.whenReady().then(async () => {
  appendStartupLog(`ready packaged=${app.isPackaged} version=${app.getVersion()}`);
  Menu.setApplicationMenu(null);

  if (isWallpaperHostProcess) {
    await runWallpaperHost();
    return;
  }

  registerMotionWallProtocol();

  const paths = getMotionWallPaths();
  database = new MotionWallDatabase(paths);
  const settingsService = new SettingsService(database);
  const nativeBridge = new WindowsNativeBridge(paths);
  const fileService = new FileService(paths, database);
  const wallpaperService = new WallpaperService(database, settingsService, nativeBridge, paths);
  const taskbarService = new TaskbarService(nativeBridge, settingsService);
  wallpaperServiceInstance = wallpaperService;
  taskbarServiceInstance = taskbarService;
  const startupSettings = settingsService.getSettings();

  registerIpcHandlers({
    database,
    fileService,
    settingsService,
    wallpaperService,
    taskbarService
  });

  await createMainWindow(wallpaperService);

  setTimeout(() => {
    powerService = new PowerService(settingsService, wallpaperService, nativeBridge);
    powerService.start();
    createTray(wallpaperService);
  }, 300);

  if (process.platform === "win32" && startupSettings.taskbarStyle !== "normal") {
    void taskbarService.setStyle(startupSettings.taskbarStyle);
  }

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      void createMainWindow(wallpaperService);
    }
  });
});

app.on("window-all-closed", () => {
  if (isWallpaperHostProcess) {
    return;
  }

  if (process.platform !== "darwin" && !tray) {
    app.quit();
  }
});

app.on("before-quit", () => {
  isQuitting = true;
  wallpaperServiceInstance?.stop();
  powerService?.stop();
  taskbarServiceInstance?.stop();
  database?.close();
});
