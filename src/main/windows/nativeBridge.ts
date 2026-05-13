import { execFile } from "node:child_process";
import path from "node:path";
import type { NativeOperationResult } from "../../shared/types";
import type { MotionWallPaths } from "../paths";

export class WindowsNativeBridge {
  constructor(private readonly paths: MotionWallPaths) {}

  async attachWallpaperWindow(nativeHandle: Buffer): Promise<NativeOperationResult> {
    if (process.platform !== "win32") {
      return {
        ok: false,
        message: "La integración de escritorio nativa solo está activa en Windows."
      };
    }

    const args = ["-Hwnd", this.nativeHandleToDecimal(nativeHandle)];
    console.log("[MotionWall:native] attachWallpaperWindow", { args });
    return this.runScript("attach-wallpaper.ps1", args);
  }

  async attachWallpaperWindowElevated(nativeHandle: Buffer): Promise<NativeOperationResult> {
    if (process.platform !== "win32") {
      return {
        ok: false,
        message: "La integración de escritorio nativa solo está activa en Windows."
      };
    }

    return this.runScriptElevated(
      "attach-wallpaper.ps1",
      ["-Hwnd", this.nativeHandleToDecimal(nativeHandle)],
      "Se ha pedido permiso de administrador para anclar el wallpaper."
    );
  }

  async setTaskbarStyle(style: string, options: { quiet?: boolean } = {}): Promise<NativeOperationResult> {
    if (process.platform !== "win32") {
      return {
        ok: false,
        message: "La integración de barra de tareas solo está activa en Windows."
      };
    }

    const args = ["-Style", style];
    if (!options.quiet) {
      console.log("[MotionWall:native] setTaskbarStyle", { style });
    }
    return this.runScript("taskbar-style.ps1", args, options);
  }

  async setStaticWallpaper(filePath: string, style = "fill"): Promise<NativeOperationResult> {
    if (process.platform !== "win32") {
      return {
        ok: false,
        message: "El wallpaper estatico del sistema solo se puede aplicar desde Windows."
      };
    }

    const args = ["-Path", filePath, "-Style", style];
    console.log("[MotionWall:native] setStaticWallpaper", { filePath, style });
    return this.runScript("set-static-wallpaper.ps1", args);
  }

  async setStaticWallpaperElevated(filePath: string, style = "fill"): Promise<NativeOperationResult> {
    if (process.platform !== "win32") {
      return {
        ok: false,
        message: "El wallpaper estatico del sistema solo se puede aplicar desde Windows."
      };
    }

    return this.runScriptElevated(
      "set-static-wallpaper.ps1",
      ["-Path", filePath, "-Style", style],
      "Se ha pedido permiso de administrador para aplicar el wallpaper estatico."
    );
  }

  async isForegroundFullscreen(): Promise<boolean> {
    if (process.platform !== "win32") {
      return false;
    }

    const result = await this.runScript("fullscreen-check.ps1", []);
    return result.ok && result.message.trim().toLowerCase() === "true";
  }

  private runScript(scriptName: string, args: string[], options: { quiet?: boolean } = {}): Promise<NativeOperationResult> {
    const scriptPath = path.join(this.paths.windowsScriptsDir, scriptName);
    if (!options.quiet) {
      console.log("[MotionWall:native] runScript", { scriptName, scriptPath, args });
    }

    return new Promise((resolve) => {
      execFile(
        "powershell.exe",
        ["-NoProfile", "-WindowStyle", "Hidden", "-ExecutionPolicy", "Bypass", "-File", scriptPath, ...args],
        {
          timeout: 8000,
          windowsHide: true
        },
        (error, stdout, stderr) => {
          if (error) {
            console.error("[MotionWall:native] script failed", { scriptName, error: error.message, stdout, stderr });
            resolve({
              ok: false,
              message: stderr.trim() || error.message,
              details: stdout.trim()
            });
            return;
          }

          if (!options.quiet) {
            console.log("[MotionWall:native] script ok", { scriptName, stdout: stdout.trim() });
          }
          resolve({
            ok: true,
            message: stdout.trim() || "Operación nativa completada."
          });
        }
      );
    });
  }

  private runScriptElevated(scriptName: string, args: string[], successMessage: string): Promise<NativeOperationResult> {
    const scriptPath = path.join(this.paths.windowsScriptsDir, scriptName);
    const escapedArgs = [
      "-NoProfile",
      "-WindowStyle",
      "Hidden",
      "-ExecutionPolicy",
      "Bypass",
      "-File",
      scriptPath,
      ...args
    ].map((arg) => `'${arg.replace(/'/g, "''")}'`).join(",");

    const command = `$motionWallArgs = @(${escapedArgs}); Start-Process -FilePath 'powershell.exe' -ArgumentList $motionWallArgs -Verb RunAs -WindowStyle Hidden`;
    console.log("[MotionWall:native] runScriptElevated", { scriptName, scriptPath, args });

    return new Promise((resolve) => {
      execFile(
        "powershell.exe",
        ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", command],
        {
          timeout: 8000,
          windowsHide: true
        },
        (error, stdout, stderr) => {
          if (error) {
            resolve({
              ok: false,
              message: stderr.trim() || error.message,
              details: stdout.trim()
            });
            return;
          }

          resolve({
            ok: true,
            message: successMessage,
            details: "El helper elevado se ejecuta fuera del proceso principal, por eso Windows no devuelve salida directa."
          });
        }
      );
    });
  }

  private nativeHandleToDecimal(buffer: Buffer): string {
    if (buffer.length >= 8) {
      return buffer.readBigUInt64LE(0).toString();
    }

    return buffer.readUInt32LE(0).toString();
  }
}
