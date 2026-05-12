import { Heart, Play, Star, Trash2 } from "lucide-react";
import clsx from "clsx";
import type { Wallpaper } from "@shared/types";
import { formatCategory, formatDuration, formatFileType, formatResolution } from "@renderer/lib/format";

interface WallpaperCardProps {
  wallpaper: Wallpaper;
  active: boolean;
  onSelect: (wallpaper: Wallpaper) => void;
  onApply: (wallpaper: Wallpaper) => void;
  onFavorite: (wallpaper: Wallpaper) => void;
  onDelete: (wallpaper: Wallpaper) => void;
}

export function WallpaperCard({ wallpaper, active, onSelect, onApply, onFavorite, onDelete }: WallpaperCardProps) {
  const duration = formatDuration(wallpaper.durationSeconds);

  return (
    <article className={clsx("wallpaper-card", active && "active")}>
      <button className="thumb-button" onClick={() => onSelect(wallpaper)}>
        <img src={wallpaper.thumbnailUrl} alt={wallpaper.title} loading="lazy" decoding="async" />
        <span className="type-badge">{formatFileType(wallpaper.fileType)}</span>
        {wallpaper.isBundled && (
          <span className="source-badge">
            <Star size={13} />
            Pack
          </span>
        )}
      </button>
      <div className="card-body">
        <div>
          <h3>{wallpaper.title}</h3>
          <p>{formatCategory(wallpaper.category)}</p>
        </div>
        <button
          className={clsx("icon-button", wallpaper.isFavorite && "favorite")}
          onClick={() => onFavorite(wallpaper)}
          title={wallpaper.isFavorite ? "Quitar de favoritos" : "Añadir a favoritos"}
        >
          <Heart size={17} fill={wallpaper.isFavorite ? "currentColor" : "none"} />
        </button>
      </div>
      <div className="meta-row">
        <span>{formatResolution(wallpaper.width, wallpaper.height)}</span>
        {duration && <span>{duration}</span>}
      </div>
      <div className="card-actions">
        <button className="primary-card-action" onClick={() => onApply(wallpaper)}>
          <Play size={15} />
          Establecer
        </button>
        {!wallpaper.isBundled && (
          <button
            className="delete-card-action"
            onClick={() => onDelete(wallpaper)}
            title="Eliminar fondo importado"
          >
            <Trash2 size={16} />
          </button>
        )}
      </div>
    </article>
  );
}
