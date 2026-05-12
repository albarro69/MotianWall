import { app } from "electron";
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import type { AppSettings, NativeOperationResult, Wallpaper } from "../../shared/types";
import type { MotionWallPaths } from "../paths";

interface HostMessage {
  motionwallHost: true;
  type: "ready" | "log";
  payload: NativeOperationResult;
}

export class WallpaperHostController {
  private process: ChildProcessWithoutNullStreams | null = null;
  private lastNativeMessage: string | null = null;
  private payloadPath: string | null = null;
  private hostDataDir: string | null = null;
  private readonly expectedStops = new WeakSet<ChildProcessWithoutNullStreams>();

  constructor(
    private readonly paths: MotionWallPaths,
    private readonly onUnexpectedExit?: (message: string) => void
  ) {}

  getLastNativeMessage(): string | null {
    return this.lastNativeMessage;
  }

  async setWallpaper(wallpaper: Wallpaper, settings: AppSettings, elevated = false): Promise<NativeOperationResult> {
    const previousProcess = this.process;
    const previousPayloadPath = this.payloadPath;
    const previousHostDataDir = this.hostDataDir;

    const hostRootDir = path.join(this.paths.userDataDir, "wallpaper-host");
    const nextHostDataDir = path.join(hostRootDir, `host-${Date.now()}`);
    await fs.mkdir(nextHostDataDir, { recursive: true });

    const nextPayloadPath = path.join(nextHostDataDir, "payload.json");
    await fs.writeFile(nextPayloadPath, JSON.stringify({ wallpaper, settings, elevated }), "utf8");

    const args = this.getHostArgs(nextPayloadPath, nextHostDataDir);
    console.log("[MotionWall:hostController] spawn host", { execPath: process.execPath, args, wallpaper: wallpaper.id });

    const child = spawn(process.execPath, args, {
      cwd: app.getAppPath(),
      env: {
        ...process.env,
        VITE_DEV_SERVER_URL: ""
      },
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true
    });

    this.process = child;
    this.payloadPath = nextPayloadPath;
    this.hostDataDir = nextHostDataDir;
    child.stderr.on("data", (chunk) => {
      const text = chunk.toString().trim();
      if (text) {
        console.error("[MotionWall:hostController] stderr", text);
      }
    });

    child.on("exit", (code, signal) => {
      console.log("[MotionWall:hostController] host exit", { code, signal });
      if (this.process === child) {
        this.process = null;
      }
      if (!this.expectedStops.has(child)) {
        this.onUnexpectedExit?.(`El host de wallpaper se cerro inesperadamente. Code=${code ?? "null"} Signal=${signal ?? "null"}`);
      }
    });

    const result = await this.waitForReady(child);
    if (result.ok) {
      this.stopProcess(previousProcess);
      if (previousPayloadPath && previousPayloadPath !== nextPayloadPath && !previousHostDataDir) {
        await fs.unlink(previousPayloadPath).catch(() => undefined);
      }
      this.cleanupPathLater(previousHostDataDir);
      return result;
    }

    this.expectedStops.add(child);
    this.stopProcess(child);
    this.cleanupPathLater(nextHostDataDir);
    if (previousProcess && !previousProcess.killed) {
      this.process = previousProcess;
      this.hostDataDir = previousHostDataDir;
    } else if (this.process === child) {
      this.process = null;
      this.hostDataDir = null;
    }
    this.payloadPath = previousPayloadPath;
    return result;
  }

  pause(): void {
    this.send({ type: "pause" });
  }

  resume(): void {
    this.send({ type: "resume" });
  }

  setVolume(volume: number): void {
    this.send({ type: "volume", value: Math.max(0, Math.min(1, volume)) });
  }

  updateSettings(settings: AppSettings): void {
    this.send({ type: "settings", settings });
  }

  async destroy(): Promise<void> {
    const currentHostDataDir = this.hostDataDir;
    this.stopProcess(this.process);
    this.process = null;
    this.hostDataDir = null;

    if (this.payloadPath && !currentHostDataDir) {
      await fs.unlink(this.payloadPath).catch(() => undefined);
      this.payloadPath = null;
    }
    this.payloadPath = null;
    this.cleanupPathLater(currentHostDataDir);
  }

  isRunning(): boolean {
    return Boolean(this.process && !this.process.killed);
  }

  async ensureVisibleAndAttached(reason: string): Promise<NativeOperationResult> {
    if (!this.isRunning()) {
      return {
        ok: false,
        message: `No hay proceso host de wallpaper para reanclar (${reason}).`
      };
    }

    this.send({ type: "ensure", reason });
    return {
      ok: true,
      message: `Reanclaje solicitado al host (${reason}).`
    };
  }

  private waitForReady(child: ChildProcessWithoutNullStreams): Promise<NativeOperationResult> {
    return new Promise((resolve) => {
      let settled = false;
      let buffer = "";
      const timeout = setTimeout(() => {
        if (!settled) {
          settled = true;
          resolve({ ok: false, message: "Timeout arrancando el host de wallpaper." });
        }
      }, 12000);

      child.stdout.on("data", (chunk) => {
        buffer += chunk.toString();
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          const message = this.parseHostMessage(line);
          if (!message) {
            if (line.trim()) {
              console.log("[MotionWall:hostController] stdout", line.trim());
            }
            continue;
          }

          this.lastNativeMessage = message.payload.message;
          if (message.type === "log") {
            console.log("[MotionWall:hostController] host log", message.payload);
          }

          if (message.type === "ready" && !settled) {
            settled = true;
            clearTimeout(timeout);
            resolve(message.payload);
          }
        }
      });

      child.on("exit", (code, signal) => {
        if (!settled) {
          settled = true;
          clearTimeout(timeout);
          resolve({
            ok: false,
            message: `El host de wallpaper se cerró antes de estar listo. Code=${code ?? "null"} Signal=${signal ?? "null"}`
          });
        }
      });
    });
  }

  private parseHostMessage(line: string): HostMessage | null {
    try {
      const parsed = JSON.parse(line) as HostMessage;
      return parsed.motionwallHost ? parsed : null;
    } catch {
      return null;
    }
  }

  private send(command: Record<string, unknown>): void {
    if (!this.process || this.process.killed) {
      return;
    }
    this.sendTo(this.process, command);
  }

  private sendTo(child: ChildProcessWithoutNullStreams, command: Record<string, unknown>): void {
    if (child.killed || child.stdin.destroyed) {
      return;
    }
    child.stdin.write(`${JSON.stringify(command)}\n`);
  }

  private stopProcess(child: ChildProcessWithoutNullStreams | null): void {
    if (!child || child.killed) {
      return;
    }
    this.expectedStops.add(child);
    this.sendTo(child, { type: "stop" });
    child.kill();
  }

  private getHostArgs(payloadPath: string, hostDataDir: string): string[] {
    const chromeSwitches = [
      `--user-data-dir=${hostDataDir}`,
      "--disable-backgrounding-occluded-windows",
      "--disable-background-timer-throttling",
      "--disable-renderer-backgrounding",
      "--disable-features=CalculateNativeWinOcclusion",
      "--disable-http-cache",
      "--disable-gpu-shader-disk-cache",
      "--disk-cache-size=1",
      "--media-cache-size=1"
    ];
    const hostArgs = [
      "--motionwall-wallpaper-host",
      `--motionwall-host-payload=${payloadPath}`
    ];

    if (app.isPackaged) {
      return [
        ...chromeSwitches,
        ...hostArgs
      ];
    }

    return [
      ...chromeSwitches,
      app.getAppPath(),
      ...hostArgs
    ];
  }

  private cleanupPathLater(targetPath: string | null): void {
    if (!targetPath) {
      return;
    }

    const timer = setTimeout(() => {
      void fs.rm(targetPath, { recursive: true, force: true });
    }, 2000);
    timer.unref?.();
  }
}
