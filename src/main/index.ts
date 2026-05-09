import { app, BrowserWindow, Menu } from "electron";
import path from "node:path";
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

registerMotionWallSchemes();

function getAppIconPath(): string {
  return app.isPackaged
    ? path.join(process.resourcesPath, "motionwall-logo.png")
    : path.join(app.getAppPath(), "public", "motionwall-logo.png");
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
    show: false,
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

  mainWindow.once("ready-to-show", () => {
    mainWindow?.show();
  });

  mainWindow.on("closed", () => {
    mainWindow = null;
    if (process.platform !== "darwin") {
      app.quit();
    }
  });

  mainWindow.on("minimize", () => {
    void wallpaperService?.ensureWallpaperAttached("ventana principal minimizada");
  });

  mainWindow.on("restore", () => {
    void wallpaperService?.ensureWallpaperAttached("ventana principal restaurada");
  });

  mainWindow.on("hide", () => {
    void wallpaperService?.ensureWallpaperAttached("ventana principal ocultada");
  });

  if (process.env.VITE_DEV_SERVER_URL) {
    await mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    await mainWindow.loadFile(path.join(__dirname, "../../dist/index.html"));
  }
}

app.setName("MotionWall");
app.setAppUserModelId("dev.motionwall.app");

void app.whenReady().then(async () => {
  Menu.setApplicationMenu(null);

  if (process.argv.includes("--motionwall-wallpaper-host")) {
    await runWallpaperHost();
    return;
  }

  registerMotionWallProtocol();

  const paths = getMotionWallPaths();
  database = new MotionWallDatabase(paths);
  const settingsService = new SettingsService(database);
  const nativeBridge = new WindowsNativeBridge(paths);
  const fileService = new FileService(paths, database);
  const wallpaperService = new WallpaperService(database, settingsService, paths);
  const taskbarService = new TaskbarService(nativeBridge, settingsService);
  taskbarServiceInstance = taskbarService;
  const startupSettings = settingsService.getSettings();

  registerIpcHandlers({
    database,
    fileService,
    settingsService,
    wallpaperService,
    taskbarService
  });

  powerService = new PowerService(settingsService, wallpaperService, nativeBridge);
  powerService.start();

  if (process.platform === "win32" && startupSettings.taskbarStyle !== "normal") {
    void taskbarService.setStyle(startupSettings.taskbarStyle);
  }

  await createMainWindow(wallpaperService);

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      void createMainWindow(wallpaperService);
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

app.on("before-quit", () => {
  powerService?.stop();
  taskbarServiceInstance?.stop();
  database?.close();
});
