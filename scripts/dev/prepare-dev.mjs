import { execFileSync } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DEV_PORT = 5173;
const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

function run(command, args) {
  return execFileSync(command, args, {
    encoding: "utf8",
    windowsHide: true
  });
}

function safeRun(command, args) {
  try {
    return run(command, args);
  } catch {
    return "";
  }
}

function unique(values) {
  return [...new Set(values.filter(Boolean))];
}

function findWindowsPortPids(port) {
  const output = safeRun("netstat.exe", ["-ano", "-p", "tcp"]);
  return unique(output
    .split(/\r?\n/)
    .filter((line) => line.includes(`:${port}`) && line.includes("LISTENING"))
    .map((line) => line.trim().split(/\s+/).pop()));
}

function stopWindowsProcessTree(pid, reason) {
  if (!pid || String(pid) === String(process.pid)) {
    return;
  }

  console.log(`[MotionWall:dev] Cerrando PID ${pid} (${reason})`);
  safeRun("taskkill.exe", ["/PID", String(pid), "/T", "/F"]);
}

function stopWindowsElectronProcesses() {
  const escapedRoot = rootDir.replace(/'/g, "''");
  const ps = [
    "$ErrorActionPreference = 'SilentlyContinue';",
    `$root = '${escapedRoot}';`,
    "Get-CimInstance Win32_Process |",
    "Where-Object { $_.Name -eq 'electron.exe' -and $_.CommandLine -like \"*$root*\" } |",
    "Select-Object -ExpandProperty ProcessId"
  ].join(" ");

  const output = safeRun("powershell.exe", ["-NoProfile", "-Command", ps]);
  for (const pid of unique(output.split(/\r?\n/).map((line) => line.trim()))) {
    stopWindowsProcessTree(pid, "Electron de desarrollo anterior");
  }
}

function prepareWindows() {
  for (const pid of findWindowsPortPids(DEV_PORT)) {
    stopWindowsProcessTree(pid, `puerto ${DEV_PORT}`);
  }
  stopWindowsElectronProcesses();
}

if (process.env.MOTIONWALL_SKIP_PREDEV === "1") {
  console.log("[MotionWall:dev] Preparacion omitida por MOTIONWALL_SKIP_PREDEV=1");
  process.exit(0);
}

if (os.platform() === "win32") {
  prepareWindows();
} else {
  console.log("[MotionWall:dev] Preparacion automatica de puerto solo activa en Windows.");
}
