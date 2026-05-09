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

  constructor(private readonly paths: MotionWallPaths) {}

  getLastNativeMessage(): string | null {
    return this.lastNativeMessage;
  }

  async setWallpaper(wallpaper: Wallpaper, settings: AppSettings, elevated = false): Promise<NativeOperationResult> {
    await this.destroy();

    this.payloadPath = path.join(this.paths.userDataDir, `wallpaper-host-${Date.now()}.json`);
    await fs.writeFile(this.payloadPath, JSON.stringify({ wallpaper, settings, elevated }), "utf8");

    const args = this.getHostArgs(this.payloadPath);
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
    });

    return this.waitForReady(child);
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

  async destroy(): Promise<void> {
    if (this.process && !this.process.killed) {
      this.send({ type: "stop" });
      this.process.kill();
    }
    this.process = null;

    if (this.payloadPath) {
      await fs.unlink(this.payloadPath).catch(() => undefined);
      this.payloadPath = null;
    }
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
    this.process.stdin.write(`${JSON.stringify(command)}\n`);
  }

  private getHostArgs(payloadPath: string): string[] {
    const hostArgs = [
      "--motionwall-wallpaper-host",
      `--motionwall-host-payload=${payloadPath}`
    ];

    if (app.isPackaged) {
      return hostArgs;
    }

    return [
      app.getAppPath(),
      ...hostArgs
    ];
  }
}
