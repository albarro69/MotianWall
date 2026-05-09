import {
  BatteryCharging,
  FolderOpen,
  Monitor,
  Moon,
  Plus,
  Search,
  SlidersHorizontal,
  Sun
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  LEGAL_DISCLAIMER,
  TASKBAR_STYLES,
  WALLPAPER_CATEGORIES,
  type PlaybackQuality,
  type SortMode,
  type Wallpaper,
  type WallpaperCategory
} from "@shared/types";
import { Field, Toggle } from "@renderer/components/Controls";
import { PageKey, Sidebar } from "@renderer/components/Sidebar";
import { PreviewPanel } from "@renderer/components/PreviewPanel";
import { WallpaperCard } from "@renderer/components/WallpaperCard";
import { formatCategory, formatTaskbarStyle } from "@renderer/lib/format";
import { useMotionWall } from "@renderer/hooks/useMotionWall";

type CategoryFilter = WallpaperCategory | "todos";

export function App() {
  const motionWall = useMotionWall();
  const [activePage, setActivePage] = useState<PageKey>("biblioteca");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<CategoryFilter>("todos");
  const [sort, setSort] = useState<SortMode>("recientes");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const filteredWallpapers = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    let items = [...motionWall.wallpapers];

    if (activePage === "explorar") {
      items = items.filter((wallpaper) => wallpaper.isBundled);
    }

    if (activePage === "favoritos") {
      items = items.filter((wallpaper) => wallpaper.isFavorite);
    }

    if (category !== "todos") {
      items = items.filter((wallpaper) => wallpaper.category === category);
    }

    if (normalizedQuery) {
      items = items.filter((wallpaper) => {
        return [
          wallpaper.title,
          wallpaper.category,
          wallpaper.fileType,
          wallpaper.mimeType
        ].some((value) => value.toLowerCase().includes(normalizedQuery));
      });
    }

    items.sort((a, b) => {
      if (sort === "nombre") {
        return a.title.localeCompare(b.title);
      }
      if (sort === "favoritos") {
        return Number(b.isFavorite) - Number(a.isFavorite) || b.updatedAt.localeCompare(a.updatedAt);
      }
      return (b.lastUsedAt ?? b.createdAt).localeCompare(a.lastUsedAt ?? a.createdAt);
    });

    return items;
  }, [activePage, category, motionWall.wallpapers, query, sort]);

  const selectedWallpaper = useMemo(() => {
    return motionWall.wallpapers.find((wallpaper) => wallpaper.id === selectedId)
      ?? filteredWallpapers[0]
      ?? null;
  }, [filteredWallpapers, motionWall.wallpapers, selectedId]);

  useEffect(() => {
    if (!selectedId && filteredWallpapers[0]) {
      setSelectedId(filteredWallpapers[0].id);
    }
  }, [filteredWallpapers, selectedId]);

  const title = activePage === "explorar"
    ? "Explorar"
    : activePage === "favoritos"
      ? "Favoritos"
      : "Biblioteca";

  return (
    <div className="app-shell">
      <Sidebar activePage={activePage} onNavigate={setActivePage} />

      <main className="main-surface">
        <header className="topbar">
          <div>
            <span className="eyebrow">MotionWall</span>
            <h2>{pageTitle(activePage)}</h2>
          </div>
          <div className="status-pill">
            <span className={motionWall.runtime.isRunning && !motionWall.runtime.isPaused ? "status-dot live" : "status-dot"} />
            {motionWall.runtime.isRunning ? (motionWall.runtime.isPaused ? "Pausado" : "Wallpaper activo") : "Sin wallpaper activo"}
          </div>
        </header>

        {motionWall.message && (
          <button className="toast" onClick={motionWall.clearMessage}>
            {motionWall.message}
          </button>
        )}

        {activePage === "biblioteca" || activePage === "explorar" || activePage === "favoritos" ? (
          <section className="workspace-grid">
            <div className="library-column">
              <LibraryToolbar
                title={title}
                query={query}
                category={category}
                sort={sort}
                onQuery={setQuery}
                onCategory={setCategory}
                onSort={setSort}
                onImport={() => setActivePage("importar")}
              />

              <div className="wallpaper-grid">
                {filteredWallpapers.map((wallpaper) => (
                  <WallpaperCard
                    key={wallpaper.id}
                    wallpaper={wallpaper}
                    active={selectedWallpaper?.id === wallpaper.id}
                    onSelect={(next) => setSelectedId(next.id)}
                    onApply={(next) => {
                      console.log("[MotionWall:UI] card Establecer clicked", { id: next.id, filePath: next.filePath });
                      setSelectedId(next.id);
                      void motionWall.setWallpaper(next.id);
                    }}
                    onFavorite={motionWall.toggleFavorite}
                    onDelete={(next) => {
                      void motionWall.deleteImportedWallpaper(next.id).then((result) => {
                        if (result.ok && selectedId === next.id) {
                          setSelectedId(null);
                        }
                      });
                    }}
                  />
                ))}
              </div>

              {filteredWallpapers.length === 0 && (
                <div className="empty-state">
                  <span>No hay fondos con estos filtros.</span>
                </div>
              )}
            </div>

            <PreviewPanel
              wallpaper={selectedWallpaper}
              runtime={motionWall.runtime}
              busy={motionWall.busy}
              onSetWallpaper={motionWall.setWallpaper}
              onSetWallpaperElevated={motionWall.setWallpaperElevated}
              onPauseOrResume={motionWall.pauseOrResume}
              onStop={motionWall.stopWallpaper}
              onMetadata={(wallpaper, metadata) => {
                void motionWall.updateWallpaperMetadata({ id: wallpaper.id, ...metadata });
              }}
            />
          </section>
        ) : null}

        {activePage === "importar" && (
          <ImportPage
            busy={motionWall.busy}
            onImport={async (request) => {
              const imported = await motionWall.importWallpaper(request);
              if (imported) {
                setSelectedId(imported.id);
                setActivePage("biblioteca");
              }
            }}
          />
        )}

        {activePage === "ajustes" && (
          <SettingsPage motionWall={motionWall} />
        )}

        {activePage === "rendimiento" && (
          <PerformancePage motionWall={motionWall} />
        )}

        {activePage === "acerca" && (
          <AboutPage nativeMessage={motionWall.nativeMessage} />
        )}
      </main>
    </div>
  );
}

interface LibraryToolbarProps {
  title: string;
  query: string;
  category: CategoryFilter;
  sort: SortMode;
  onQuery: (value: string) => void;
  onCategory: (value: CategoryFilter) => void;
  onSort: (value: SortMode) => void;
  onImport: () => void;
}

function LibraryToolbar({ title, query, category, sort, onQuery, onCategory, onSort, onImport }: LibraryToolbarProps) {
  return (
    <div className="library-toolbar">
      <div>
        <span className="eyebrow">Fondos</span>
        <h2>{title}</h2>
      </div>
      <div className="toolbar-controls">
        <label className="search-box">
          <Search size={17} />
          <input value={query} onChange={(event) => onQuery(event.target.value)} placeholder="Buscar" />
        </label>
        <select value={category} onChange={(event) => onCategory(event.target.value as CategoryFilter)}>
          <option value="todos">Todas</option>
          {WALLPAPER_CATEGORIES.map((item) => (
            <option key={item} value={item}>{formatCategory(item)}</option>
          ))}
        </select>
        <select value={sort} onChange={(event) => onSort(event.target.value as SortMode)}>
          <option value="recientes">Recientes</option>
          <option value="favoritos">Favoritos</option>
          <option value="nombre">Nombre</option>
        </select>
        <button className="primary-button" onClick={onImport}>
          <Plus size={17} />
          Añadir
        </button>
      </div>
    </div>
  );
}

interface ImportPageProps {
  busy: boolean;
  onImport: (request: { title?: string; category: WallpaperCategory }) => Promise<void>;
}

function ImportPage({ busy, onImport }: ImportPageProps) {
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<WallpaperCategory>("personalizado");

  return (
    <section className="panel-page narrow">
      <div className="section-heading">
        <span className="eyebrow">Importación local</span>
        <h2>Añadir fondo</h2>
      </div>

      <div className="form-grid">
        <Field label="Título">
          <input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Nombre visible" />
        </Field>
        <Field label="Categoría">
          <select value={category} onChange={(event) => setCategory(event.target.value as WallpaperCategory)}>
            {WALLPAPER_CATEGORIES.map((item) => (
              <option key={item} value={item}>{formatCategory(item)}</option>
            ))}
          </select>
        </Field>
      </div>

      <button
        className="import-drop"
        disabled={busy}
        onClick={() => void onImport({ title: title || undefined, category })}
      >
        <FolderOpen size={24} />
        Seleccionar GIF, video, imagen o HTML
      </button>

      <p className="legal-note">{LEGAL_DISCLAIMER}</p>
    </section>
  );
}

type MotionWallHook = ReturnType<typeof useMotionWall>;

function SettingsPage({ motionWall }: { motionWall: MotionWallHook }) {
  return (
    <section className="panel-page">
      <div className="section-heading">
        <span className="eyebrow">Sistema</span>
        <h2>Ajustes</h2>
      </div>

      <div className="settings-grid">
        <div className="settings-panel">
          <h3>Apariencia</h3>
          <div className="segmented">
            <button
              className={motionWall.settings.theme === "dark" ? "active" : ""}
              onClick={() => void motionWall.updateSettings({ theme: "dark" })}
            >
              <Moon size={16} />
              Oscuro
            </button>
            <button
              className={motionWall.settings.theme === "light" ? "active" : ""}
              onClick={() => void motionWall.updateSettings({ theme: "light" })}
            >
              <Sun size={16} />
              Claro
            </button>
          </div>

          <Field label="Monitor">
            <select
              value={motionWall.settings.monitorId ?? ""}
              onChange={(event) => void motionWall.updateSettings({ monitorId: event.target.value || null })}
            >
              <option value="">Principal</option>
              {motionWall.displays.map((display) => (
                <option key={display.id} value={display.id}>
                  {display.label} · {display.width} x {display.height}
                </option>
              ))}
            </select>
          </Field>

          <Field label="Volumen">
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={motionWall.settings.volume}
              onChange={(event) => void motionWall.updateSettings({ volume: Number(event.target.value) })}
            />
          </Field>
        </div>

        <div className="settings-panel">
          <h3>Barra de tareas</h3>
          <div className="taskbar-options">
            {TASKBAR_STYLES.map((style) => (
              <button
                key={style}
                className={motionWall.settings.taskbarStyle === style ? "active" : ""}
                onClick={() => void motionWall.setTaskbarStyle(style)}
              >
                {formatTaskbarStyle(style)}
              </button>
            ))}
          </div>
          {motionWall.nativeMessage && <p className="native-message">{motionWall.nativeMessage}</p>}
        </div>

        <div className="settings-panel">
          <h3>Inicio y carpeta</h3>
          <Toggle
            checked={motionWall.settings.launchAtStartup}
            label="Iniciar con Windows"
            onChange={(launchAtStartup) => void motionWall.updateSettings({ launchAtStartup })}
          />
          <button className="secondary-button" onClick={() => void window.motionWall.openWallpaperFolder()}>
            <FolderOpen size={16} />
            Abrir carpeta local
          </button>
          <p className="path-text">{motionWall.settings.wallpaperDirectory}</p>
        </div>
      </div>
    </section>
  );
}

function PerformancePage({ motionWall }: { motionWall: MotionWallHook }) {
  return (
    <section className="panel-page narrow">
      <div className="section-heading">
        <span className="eyebrow">Reproducción</span>
        <h2>Rendimiento</h2>
      </div>

      <div className="settings-panel">
        <Toggle
          checked={motionWall.settings.pauseOnBattery}
          label="Pausar en batería"
          onChange={(pauseOnBattery) => void motionWall.updateSettings({ pauseOnBattery })}
        />
        <Toggle
          checked={motionWall.settings.pauseOnFullscreen}
          label="Pausar a pantalla completa"
          onChange={(pauseOnFullscreen) => void motionWall.updateSettings({ pauseOnFullscreen })}
        />
        <Toggle
          checked={motionWall.settings.lowPowerMode}
          label="Modo bajo consumo"
          onChange={(lowPowerMode) => void motionWall.updateSettings({ lowPowerMode })}
        />

        <Field label="Calidad">
          <select
            value={motionWall.settings.playbackQuality}
            onChange={(event) => void motionWall.updateSettings({ playbackQuality: event.target.value as PlaybackQuality })}
          >
            <option value="baja">Baja</option>
            <option value="media">Media</option>
            <option value="alta">Alta</option>
          </select>
        </Field>
      </div>

      <div className="metric-strip">
        <span><BatteryCharging size={16} /> Pausa automática</span>
        <span><Monitor size={16} /> Monitor dedicado</span>
        <span><SlidersHorizontal size={16} /> Calidad ajustable</span>
      </div>
    </section>
  );
}

function AboutPage({ nativeMessage }: { nativeMessage: string | null }) {
  return (
    <section className="panel-page narrow">
      <div className="section-heading">
        <span className="eyebrow">Open source</span>
        <h2>Acerca de MotionWall</h2>
      </div>

      <div className="settings-panel">
        <p>
          MotionWall es una base MIT para gestionar wallpapers animados locales en Windows con una arquitectura preparada para otros escritorios.
        </p>
        <p>{LEGAL_DISCLAIMER}</p>
        <p>
          La integración real con el escritorio usa APIs Win32 desde una capa aislada. En Linux y macOS queda preparada como punto de extensión.
        </p>
        {nativeMessage && <p className="native-message">{nativeMessage}</p>}
      </div>
    </section>
  );
}

function pageTitle(page: PageKey): string {
  const labels: Record<PageKey, string> = {
    biblioteca: "Biblioteca",
    explorar: "Explorar",
    favoritos: "Favoritos",
    importar: "Importar fondo",
    ajustes: "Ajustes",
    rendimiento: "Rendimiento",
    acerca: "Acerca de"
  };
  return labels[page];
}
