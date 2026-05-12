import { Pause, Play, Square, Wand2 } from "lucide-react";
import type { AppSettings, ImageFilter, Wallpaper, WallpaperFit, WallpaperRuntimeState } from "@shared/types";
import { formatCategory, formatDuration, formatFileType, formatResolution } from "@renderer/lib/format";
import { useEffect, useRef } from "react";

interface PreviewPanelProps {
  wallpaper: Wallpaper | null;
  runtime: WallpaperRuntimeState;
  settings: AppSettings;
  busy: boolean;
  onSetWallpaper: (id: string) => Promise<unknown>;
  onUpdateSettings: (settings: Partial<AppSettings>) => Promise<AppSettings>;
  onPauseOrResume: () => Promise<void>;
  onStop: () => Promise<void>;
  onMetadata: (wallpaper: Wallpaper, metadata: { width?: number | null; height?: number | null; durationSeconds?: number | null }) => void;
}

export function PreviewPanel({
  wallpaper,
  runtime,
  settings,
  busy,
  onSetWallpaper,
  onUpdateSettings,
  onPauseOrResume,
  onStop,
  onMetadata
}: PreviewPanelProps) {
  const reported = useRef<string | null>(null);

  useEffect(() => {
    reported.current = null;
  }, [wallpaper?.id]);

  if (!wallpaper) {
    return (
      <section className="preview-panel empty">
        <Wand2 size={34} />
        <span>Selecciona un fondo</span>
      </section>
    );
  }

  const active = runtime.activeWallpaperId === wallpaper.id && runtime.isRunning;
  const staticActive = active && runtime.mode === "static";
  const duration = formatDuration(wallpaper.durationSeconds);
  const previewStyle = {
    objectFit: settings.wallpaperFit,
    filter: buildPreviewFilter(settings)
  };

  const reportMetadata = (metadata: { width?: number | null; height?: number | null; durationSeconds?: number | null }) => {
    const signature = JSON.stringify(metadata);
    if (reported.current === signature) {
      return;
    }
    reported.current = signature;
    onMetadata(wallpaper, metadata);
  };

  return (
    <section className="preview-panel">
      <div className="preview-frame">
        {wallpaper.fileType === "video" ? (
          <video
            src={wallpaper.fileUrl}
            muted
            loop
            playsInline
            autoPlay
            preload="metadata"
            style={previewStyle}
            onLoadedMetadata={(event) => {
              const video = event.currentTarget;
              reportMetadata({
                width: video.videoWidth || null,
                height: video.videoHeight || null,
                durationSeconds: Number.isFinite(video.duration) ? video.duration : null
              });
            }}
          />
        ) : wallpaper.fileType === "web" ? (
          <iframe src={wallpaper.fileUrl} title={wallpaper.title} sandbox="allow-scripts allow-same-origin" loading="lazy" style={{ filter: previewStyle.filter }} />
        ) : (
          <img
            src={wallpaper.fileUrl}
            alt={wallpaper.title}
            decoding="async"
            style={previewStyle}
            onLoad={(event) => {
              const image = event.currentTarget;
              reportMetadata({
                width: image.naturalWidth || null,
                height: image.naturalHeight || null
              });
            }}
          />
        )}
      </div>

      <div className="preview-info">
        <div>
          <span className="eyebrow">{formatCategory(wallpaper.category)} / {formatFileType(wallpaper.fileType)}</span>
          <h2>{wallpaper.title}</h2>
        </div>
        <div className="preview-metrics">
          <span>{formatResolution(wallpaper.width, wallpaper.height)}</span>
          {duration && <span>{duration}</span>}
        </div>
      </div>

      <div className="preview-actions">
        <button className="primary-button" disabled={busy} onClick={() => void onSetWallpaper(wallpaper.id)}>
          <Play size={17} />
          Establecer
        </button>
        <button className="tool-button" disabled={!runtime.isRunning || runtime.mode === "static"} onClick={() => void onPauseOrResume()} title={runtime.isPaused ? "Reanudar" : "Pausar"}>
          {runtime.isPaused ? <Play size={17} /> : <Pause size={17} />}
        </button>
        <button className="tool-button" disabled={!runtime.isRunning} onClick={() => void onStop()} title="Detener">
          <Square size={17} />
        </button>
      </div>

      {active && (
        <div className="active-strip">
          <span>{staticActive ? "Fondo de Windows" : runtime.isPaused ? "Pausado" : "Activo"}</span>
        </div>
      )}

      <div className="wallpaper-editor">
        <div className="editor-heading">
          <span>Editor</span>
          <input
            type="color"
            value={settings.themeColor}
            onChange={(event) => void onUpdateSettings({ themeColor: event.target.value })}
            title="Color del tema"
          />
        </div>

        <label className="editor-row">
          <span>Velocidad</span>
          <input
            type="range"
            min="0.5"
            max="2"
            step="0.25"
            value={settings.playbackSpeed}
            onChange={(event) => void onUpdateSettings({ playbackSpeed: Number(event.target.value) })}
          />
          <b>{settings.playbackSpeed.toFixed(2)}x</b>
        </label>

        <label className="editor-row">
          <span>Posición</span>
          <select value={settings.wallpaperFit} onChange={(event) => void onUpdateSettings({ wallpaperFit: event.target.value as WallpaperFit })}>
            <option value="cover">Rellenar</option>
            <option value="contain">Ajustar</option>
            <option value="fill">Estirar</option>
          </select>
        </label>

        <label className="editor-row">
          <span>Filtro</span>
          <select value={settings.imageFilter} onChange={(event) => void onUpdateSettings({ imageFilter: event.target.value as ImageFilter })}>
            <option value="none">Ninguno</option>
            <option value="soft">Suave</option>
            <option value="cinematic">Cine</option>
            <option value="mono">Mono</option>
          </select>
        </label>

        <button
          className={settings.invertWallpaper ? "editor-toggle active" : "editor-toggle"}
          onClick={() => void onUpdateSettings({ invertWallpaper: !settings.invertWallpaper })}
        >
          Invertir colores
        </button>
      </div>
    </section>
  );
}

function buildPreviewFilter(settings: Pick<AppSettings, "imageFilter" | "invertWallpaper">): string {
  const filters: string[] = [];
  if (settings.imageFilter === "soft") {
    filters.push("saturate(1.08)", "contrast(0.96)", "brightness(1.04)");
  }
  if (settings.imageFilter === "cinematic") {
    filters.push("saturate(1.12)", "contrast(1.08)", "brightness(0.94)");
  }
  if (settings.imageFilter === "mono") {
    filters.push("grayscale(1)", "contrast(1.05)");
  }
  if (settings.invertWallpaper) {
    filters.push("invert(1)");
  }
  return filters.length ? filters.join(" ") : "none";
}
