import { useCallback, useEffect, useMemo, useState } from "react";
import {
  DEFAULT_SETTINGS,
  type AppSettings,
  type DisplayInfo,
  type ImportWallpaperRequest,
  type NativeOperationResult,
  type TaskbarStyle,
  type UpdateWallpaperMetadataRequest,
  type Wallpaper,
  type WallpaperRuntimeState
} from "@shared/types";

const defaultRuntime: WallpaperRuntimeState = {
  activeWallpaperId: null,
  isRunning: false,
  isPaused: false,
  mode: "none",
  lastNativeMessage: null
};

export function useMotionWall() {
  const [wallpapers, setWallpapers] = useState<Wallpaper[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [runtime, setRuntime] = useState<WallpaperRuntimeState>(defaultRuntime);
  const [displays, setDisplays] = useState<DisplayInfo[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [nativeMessage, setNativeMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [nextWallpapers, nextSettings, nextRuntime, nextDisplays] = await Promise.all([
      window.motionWall.listWallpapers(),
      window.motionWall.getSettings(),
      window.motionWall.getWallpaperState(),
      window.motionWall.getDisplays()
    ]);
    setWallpapers(nextWallpapers);
    setSettings(nextSettings);
    setRuntime(nextRuntime);
    setDisplays(nextDisplays);
  }, []);

  useEffect(() => {
    void load().catch((error) => setMessage(error instanceof Error ? error.message : String(error)));
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme;
  }, [settings.theme]);

  useEffect(() => {
    document.documentElement.style.setProperty("--user-accent", settings.themeColor);
  }, [settings.themeColor]);

  useEffect(() => {
    if (!message) {
      return undefined;
    }

    const timer = window.setTimeout(() => setMessage(null), 3200);
    return () => window.clearTimeout(timer);
  }, [message]);

  const importWallpaper = useCallback(async (request: ImportWallpaperRequest) => {
    setBusy(true);
    try {
      const imported = await window.motionWall.chooseAndImportWallpaper(request);
      await load();
      return imported;
    } finally {
      setBusy(false);
    }
  }, []);

  const toggleFavorite = useCallback(async (wallpaper: Wallpaper) => {
    const updated = await window.motionWall.toggleFavorite(wallpaper.id, !wallpaper.isFavorite);
    if (updated) {
      setWallpapers((items) => items.map((item) => item.id === updated.id ? updated : item));
    }
  }, []);

  const setWallpaper = useCallback(async (id: string) => {
    console.log("[MotionWall:UI] setWallpaper requested", { id });
    setBusy(true);
    setMessage(`Estableciendo fondo: ${id}`);
    try {
      const result = await window.motionWall.setWallpaper(id);
      setRuntime(result.state);
      const nativeText = result.native.details
        ? `${result.native.message} ${result.native.details}`
        : result.native.message;
      setNativeMessage(nativeText);
      if (!result.native.ok) {
        setMessage(nativeText);
      } else {
        setMessage(nativeText || "Wallpaper activo.");
      }
      setWallpapers((items) => items.map((item) => item.id === id ? { ...item, lastUsedAt: new Date().toISOString() } : item));
      return result.native;
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      setMessage(text);
      return { ok: false, message: text };
    } finally {
      setBusy(false);
    }
  }, [load]);

  const setWallpaperElevated = useCallback(async (id: string) => {
    console.log("[MotionWall:UI] setWallpaperElevated requested", { id });
    setBusy(true);
    setMessage(`Estableciendo con permisos: ${id}`);
    try {
      const result = await window.motionWall.setWallpaperElevated(id);
      setRuntime(result.state);
      const nativeText = result.native.details
        ? `${result.native.message} ${result.native.details}`
        : result.native.message;
      setNativeMessage(nativeText);
      setMessage(nativeText);
      setWallpapers((items) => items.map((item) => item.id === id ? { ...item, lastUsedAt: new Date().toISOString() } : item));
      return result.native;
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      setMessage(text);
      return { ok: false, message: text };
    } finally {
      setBusy(false);
    }
  }, [load]);

  const pauseOrResume = useCallback(async () => {
    const next = runtime.isPaused
      ? await window.motionWall.resumeWallpaper()
      : await window.motionWall.pauseWallpaper();
    setRuntime(next);
  }, [runtime.isPaused]);

  const stopWallpaper = useCallback(async () => {
    setRuntime(await window.motionWall.stopWallpaper());
  }, []);

  const updateSettings = useCallback(async (partial: Partial<AppSettings>) => {
    const next = await window.motionWall.updateSettings(partial);
    setSettings(next);
    return next;
  }, []);

  const setTaskbarStyle = useCallback(async (style: TaskbarStyle): Promise<NativeOperationResult> => {
    const result = await window.motionWall.setTaskbarStyle(style);
    setNativeMessage(result.message);
    setSettings(await window.motionWall.getSettings());
    return result;
  }, []);

  const updateWallpaperMetadata = useCallback(async (request: UpdateWallpaperMetadataRequest) => {
    const updated = await window.motionWall.updateWallpaperMetadata(request);
    if (updated) {
      setWallpapers((items) => items.map((item) => item.id === updated.id ? updated : item));
    }
  }, []);

  const deleteImportedWallpaper = useCallback(async (id: string) => {
    console.log("[MotionWall:UI] deleteImportedWallpaper requested", { id });
    setBusy(true);
    try {
      const result = await window.motionWall.deleteImportedWallpaper(id);
      setMessage(result.message);
      await load();
      return result;
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      setMessage(text);
      return { ok: false, message: text };
    } finally {
      setBusy(false);
    }
  }, [load]);

  return useMemo(() => ({
    wallpapers,
    settings,
    runtime,
    displays,
    busy,
    message,
    nativeMessage,
    clearMessage: () => setMessage(null),
    load,
    importWallpaper,
    toggleFavorite,
    setWallpaper,
    setWallpaperElevated,
    pauseOrResume,
    stopWallpaper,
    updateSettings,
    setTaskbarStyle,
    updateWallpaperMetadata,
    deleteImportedWallpaper
  }), [
    wallpapers,
    settings,
    runtime,
    displays,
    busy,
    message,
    nativeMessage,
    load,
    importWallpaper,
    toggleFavorite,
    setWallpaper,
    setWallpaperElevated,
    pauseOrResume,
    stopWallpaper,
    updateSettings,
    setTaskbarStyle,
    updateWallpaperMetadata,
    deleteImportedWallpaper
  ]);
}
