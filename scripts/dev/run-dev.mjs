import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const HOST = "127.0.0.1";
const DEFAULT_PORT = 5173;
const MAIN_FILE = path.join(ROOT, "dist-electron", "main", "index.js");
const children = new Set();
let electronStarted = false;
let electronChild = null;
let electronRestartTimer = null;
let buildWatcher = null;
let shuttingDown = false;

function log(scope, message) {
  process.stdout.write(`[${scope}] ${message}\n`);
}

function binPath(packageName, relativeBin) {
  return path.join(ROOT, "node_modules", packageName, relativeBin);
}

function electronPath() {
  if (process.platform === "win32") {
    return path.join(ROOT, "node_modules", "electron", "dist", "electron.exe");
  }
  if (process.platform === "darwin") {
    return path.join(ROOT, "node_modules", "electron", "dist", "Electron.app", "Contents", "MacOS", "Electron");
  }
  return path.join(ROOT, "node_modules", "electron", "dist", "electron");
}

function spawnManaged(scope, command, args, options = {}) {
  const child = spawn(command, args, {
    cwd: ROOT,
    env: {
      ...process.env,
      ...options.env
    },
    windowsHide: false,
    stdio: ["ignore", "pipe", "pipe"]
  });

  children.add(child);

  child.stdout.on("data", (chunk) => {
    for (const line of chunk.toString().split(/\r?\n/)) {
      if (line.trim()) {
        log(scope, line);
      }
    }
  });

  child.stderr.on("data", (chunk) => {
    for (const line of chunk.toString().split(/\r?\n/)) {
      if (line.trim()) {
        log(scope, line);
      }
    }
  });

  child.on("exit", (code, signal) => {
    children.delete(child);
    if (scope === "electron" && options.restartable) {
      if (electronChild === child) {
        electronChild = null;
      }
      if (!shuttingDown) {
        log(scope, `reiniciable salio con code=${code ?? "null"} signal=${signal ?? "null"}`);
      }
      return;
    }
    if (!shuttingDown) {
      log(scope, `salio con code=${code ?? "null"} signal=${signal ?? "null"}`);
      if (scope === "electron" || scope === "vite") {
        shutdown(code ?? 0);
      }
    }
  });

  return child;
}

function shutdown(code = 0) {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;
  if (buildWatcher) {
    buildWatcher.close();
    buildWatcher = null;
  }
  for (const child of children) {
    if (!child.killed) {
      child.kill();
    }
  }
  setTimeout(() => process.exit(code), 250);
}

function startElectron(port) {
  electronStarted = true;
  electronChild = spawnManaged("electron", electronPath(), ["."], {
    restartable: true,
    env: {
      VITE_DEV_SERVER_URL: `http://${HOST}:${port}`
    }
  });
}

function scheduleElectronRestart(port) {
  if (!electronStarted || shuttingDown) {
    return;
  }

  if (electronRestartTimer) {
    clearTimeout(electronRestartTimer);
  }

  electronRestartTimer = setTimeout(() => {
    electronRestartTimer = null;
    log("dev", "Cambio en main detectado; reiniciando Electron.");
    if (electronChild && !electronChild.killed) {
      electronChild.kill();
    }
    startElectron(port);
  }, 500);
}

function watchMainBuild(port) {
  if (buildWatcher) {
    return;
  }

  const buildDir = path.dirname(MAIN_FILE);
  buildWatcher = fs.watch(buildDir, (_event, filename) => {
    if (typeof filename === "string" && filename.endsWith(".js")) {
      scheduleElectronRestart(port);
    }
  });
}

function isPortFree(port) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once("error", () => resolve(false));
    server.once("listening", () => {
      server.close(() => resolve(true));
    });
    server.listen(port, HOST);
  });
}

async function findFreePort(startPort) {
  for (let port = startPort; port < startPort + 30; port += 1) {
    if (await isPortFree(port)) {
      return port;
    }
  }
  throw new Error(`No hay puertos libres entre ${startPort} y ${startPort + 29}.`);
}

function waitForFile(filePath, timeoutMs) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const timer = setInterval(() => {
      if (fs.existsSync(filePath)) {
        clearInterval(timer);
        resolve();
        return;
      }
      if (Date.now() - started > timeoutMs) {
        clearInterval(timer);
        reject(new Error(`Timeout esperando ${filePath}`));
      }
    }, 100);
  });
}

function waitForTcp(port, timeoutMs) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const socket = net.connect({ host: HOST, port });
      socket.once("connect", () => {
        socket.destroy();
        resolve();
      });
      socket.once("error", () => {
        socket.destroy();
        if (Date.now() - started > timeoutMs) {
          reject(new Error(`Timeout esperando ${HOST}:${port}`));
          return;
        }
        setTimeout(attempt, 100);
      });
    };
    attempt();
  });
}

async function main() {
  const port = await findFreePort(DEFAULT_PORT);
  if (port !== DEFAULT_PORT) {
    log("dev", `Puerto ${DEFAULT_PORT} ocupado; usando ${port}.`);
  } else {
    log("dev", `Usando puerto ${port}.`);
  }

  spawnManaged("vite", process.execPath, [
    binPath("vite", "bin/vite.js"),
    "--host",
    HOST,
    "--port",
    String(port),
    "--strictPort"
  ]);

  spawnManaged("tsc", process.execPath, [
    binPath("typescript", "bin/tsc"),
    "-p",
    "tsconfig.main.json",
    "--watch",
    "--preserveWatchOutput"
  ]);

  await Promise.all([
    waitForTcp(port, 30000),
    waitForFile(MAIN_FILE, 30000)
  ]);

  if (!electronStarted) {
    startElectron(port);
    watchMainBuild(port);
  }
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));
process.on("uncaughtException", (error) => {
  log("dev", error instanceof Error ? error.message : String(error));
  shutdown(1);
});

main().catch((error) => {
  log("dev", error instanceof Error ? error.message : String(error));
  shutdown(1);
});
