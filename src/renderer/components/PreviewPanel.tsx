import { Pause, Play, ShieldCheck, Square, Wand2 } from "lucide-react";
import type { Wallpaper, WallpaperRuntimeState } from "@shared/types";
import { formatCategory, formatDuration, formatFileType, formatResolution } from "@renderer/lib/format";
import { useEffect, useRef } from "react";

interface PreviewPanelProps {
  wallpaper: Wallpaper | null;
  runtime: WallpaperRuntimeState;
  busy: boolean;
  onSetWallpaper: (id: string) => Promise<unknown>;
  onSetWallpaperElevated: (id: string) => Promise<unknown>;
  onPauseOrResume: () => Promise<void>;
  onStop: () => Promise<void>;
  onMetadata: (wallpaper: Wallpaper, metadata: { width?: number | null; height?: number | null; durationSeconds?: number | null }) => void;
}

export function PreviewPanel({
  wallpaper,
  runtime,
  busy,
  onSetWallpaper,
  onSetWallpaperElevated,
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
  const duration = formatDuration(wallpaper.durationSeconds);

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
          <iframe src={wallpaper.fileUrl} title={wallpaper.title} sandbox="allow-scripts allow-same-origin" />
        ) : (
          <img
            src={wallpaper.fileUrl}
            alt={wallpaper.title}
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
        <button className="tool-button" disabled={busy} onClick={() => void onSetWallpaperElevated(wallpaper.id)} title="Establecer con permisos de administrador">
          <ShieldCheck size={17} />
        </button>
        <button className="tool-button" disabled={!runtime.isRunning} onClick={() => void onPauseOrResume()} title={runtime.isPaused ? "Reanudar" : "Pausar"}>
          {runtime.isPaused ? <Play size={17} /> : <Pause size={17} />}
        </button>
        <button className="tool-button" disabled={!runtime.isRunning} onClick={() => void onStop()} title="Detener">
          <Square size={17} />
        </button>
      </div>

      {active && (
        <div className="active-strip">
          <span>{runtime.isPaused ? "Pausado" : "Activo"}</span>
        </div>
      )}
    </section>
  );
}
