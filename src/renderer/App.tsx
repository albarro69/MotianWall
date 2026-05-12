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
  type ImportBackdrop,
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
  const [activePage, setActivePage] = useState<PageKey>("inicio");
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

      <main className={`main-surface page-${activePage}`}>
        <header className="topbar">
          <div>
            <span className="eyebrow">MotionWall</span>
            <h2>{pageTitle(activePage)}</h2>
          </div>
          <div className="topbar-actions">
            <div className="status-pill">
              <span className={motionWall.runtime.isRunning && !motionWall.runtime.isPaused ? "status-dot live" : "status-dot"} />
              {runtimeLabel(motionWall.runtime)}
            </div>
          </div>
        </header>

        {motionWall.message && (
          <button className="toast" onClick={motionWall.clearMessage}>
            {motionWall.message}
          </button>
        )}

        {activePage === "inicio" && (
          <HomePage
            wallpapers={motionWall.wallpapers}
            runtime={motionWall.runtime}
            onNavigate={setActivePage}
            onOpenWallpaper={(wallpaper) => {
              setSelectedId(wallpaper.id);
              setActivePage("biblioteca");
            }}
          />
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
              settings={motionWall.settings}
              busy={motionWall.busy}
              onSetWallpaper={motionWall.setWallpaper}
              onUpdateSettings={motionWall.updateSettings}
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
            settings={motionWall.settings}
            onUpdateSettings={motionWall.updateSettings}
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

        {activePage === "comunidad" && (
          <CommunityPage />
        )}

        {activePage === "acerca" && (
          <AboutPage nativeMessage={motionWall.nativeMessage} />
        )}
      </main>
    </div>
  );
}

interface HomePageProps {
  wallpapers: Wallpaper[];
  runtime: MotionWallHook["runtime"];
  onNavigate: (page: PageKey) => void;
  onOpenWallpaper: (wallpaper: Wallpaper) => void;
}

function HomePage({ wallpapers, runtime, onNavigate, onOpenWallpaper }: HomePageProps) {
  const bundled = wallpapers.filter((wallpaper) => wallpaper.isBundled).slice(0, 3);
  const favorites = wallpapers.filter((wallpaper) => wallpaper.isFavorite).slice(0, 4);
  const recent = wallpapers.slice(0, 4);

  return (
    <section className="panel-page home-page">
      <div className="home-hero">
        <div>
          <span className="eyebrow">Panel de control</span>
          <h2>Panel de control MotionWall</h2>
          <p>{runtime.isRunning ? runtimeLabel(runtime) : "Elige un fondo o entra en tu biblioteca."}</p>
        </div>
        <div className="home-actions">
          <button className="primary-button" onClick={() => onNavigate("biblioteca")}>Entrar en biblioteca</button>
          <button className="secondary-button" onClick={() => onNavigate("importar")}>Importar fondo</button>
        </div>
      </div>

      <div className="home-grid">
        <div className="home-card wide">
          <div className="home-card-head">
            <span className="eyebrow">Tus fondos</span>
            <button className="secondary-button" onClick={() => onNavigate("biblioteca")}>Ver todo</button>
          </div>
          <div className="home-mini-grid">
            {(recent.length ? recent : bundled).map((wallpaper) => (
              <HomeWallpaperButton key={wallpaper.id} wallpaper={wallpaper} onOpen={onOpenWallpaper} />
            ))}
          </div>
        </div>

        <div className="home-card">
          <div className="home-card-head">
            <span className="eyebrow">Favoritos</span>
            <button className="secondary-button" onClick={() => onNavigate("favoritos")}>Abrir</button>
          </div>
          <div className="home-mini-list">
            {(favorites.length ? favorites : recent.slice(0, 3)).map((wallpaper) => (
              <HomeWallpaperButton key={wallpaper.id} wallpaper={wallpaper} onOpen={onOpenWallpaper} compact />
            ))}
          </div>
        </div>

        <div className="home-card">
          <div className="home-card-head">
            <span className="eyebrow">Explorar</span>
            <button className="secondary-button" onClick={() => onNavigate("explorar")}>Abrir</button>
          </div>
          <div className="home-mini-list">
            {bundled.map((wallpaper) => (
              <HomeWallpaperButton key={wallpaper.id} wallpaper={wallpaper} onOpen={onOpenWallpaper} compact />
            ))}
          </div>
        </div>

        <div className="home-card">
          <div className="home-card-head">
            <span className="eyebrow">Comunidad</span>
            <button className="secondary-button" onClick={() => onNavigate("comunidad")}>Ver</button>
          </div>
          <p className="home-note">Pendiente de servidor online para subir y descubrir fondos compartidos.</p>
        </div>
      </div>
    </section>
  );
}

function HomeWallpaperButton({
  wallpaper,
  onOpen,
  compact = false
}: {
  wallpaper: Wallpaper;
  onOpen: (wallpaper: Wallpaper) => void;
  compact?: boolean;
}) {
  return (
    <button className={compact ? "home-wallpaper compact" : "home-wallpaper"} onClick={() => onOpen(wallpaper)}>
      <img src={wallpaper.thumbnailUrl} alt="" />
      <span>{wallpaper.title}</span>
    </button>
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
  settings: MotionWallHook["settings"];
  onUpdateSettings: (settings: Partial<MotionWallHook["settings"]>) => Promise<MotionWallHook["settings"]>;
  onImport: (request: { title?: string; category: WallpaperCategory }) => Promise<void>;
}

function ImportPage({ busy, settings, onUpdateSettings, onImport }: ImportPageProps) {
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<WallpaperCategory>("personalizado");

  return (
    <section className={`panel-page narrow import-page import-bg-${settings.importBackdrop}`}>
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

      <div className="import-background-options">
        <span>Fondo de esta pestaña</span>
        {(["dark", "violet", "rose", "panel"] as ImportBackdrop[]).map((item) => (
          <button
            key={item}
            className={settings.importBackdrop === item ? "active" : ""}
            onClick={() => void onUpdateSettings({ importBackdrop: item })}
          >
            {formatImportBackdrop(item)}
          </button>
        ))}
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

        <Field label="Velocidad de fondos">
          <input
            type="range"
            min="0.5"
            max="2"
            step="0.25"
            value={motionWall.settings.playbackSpeed}
            onChange={(event) => void motionWall.updateSettings({ playbackSpeed: Number(event.target.value) })}
          />
        </Field>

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
      </div>

      <div className="metric-strip">
        <span><BatteryCharging size={16} /> Pausa automática</span>
        <span><Monitor size={16} /> Monitor dedicado</span>
        <span><SlidersHorizontal size={16} /> Calidad ajustable</span>
      </div>
    </section>
  );
}

function CommunityPage() {
  return (
    <section className="panel-page narrow community-page">
      <div className="section-heading">
        <span className="eyebrow">Online</span>
        <h2>Comunidad</h2>
      </div>

      <div className="settings-panel">
        <h3>Servidor pendiente</h3>
        <p>Para que todos vean fondos compartidos hace falta una API, almacenamiento de archivos y moderacion.</p>
        <p>No va por Wi-Fi directo: la app debe conectarse a un backend en internet.</p>
      </div>
    </section>
  );
}

function formatImportBackdrop(backdrop: ImportBackdrop): string {
  const labels: Record<ImportBackdrop, string> = {
    dark: "Oscuro",
    violet: "Violeta",
    rose: "Rosa",
    panel: "Panel"
  };
  return labels[backdrop];
}

function AboutPage({ nativeMessage }: { nativeMessage: string | null }) {
  return (
    <section className="panel-page about-page">
      <div className="about-card">
        <img src="/motionwall-mark.png" alt="MotionWall" />
        <div>
          <span className="eyebrow">Sistema</span>
          <h2>MotionWall</h2>
          <p>Base MIT para fondos animados locales en Windows.</p>
        </div>
      </div>

      <div className="about-details">
        <p>{LEGAL_DISCLAIMER}</p>
        <p>La integración con el escritorio usa una capa Win32 aislada.</p>
        {nativeMessage && <p className="native-message">{nativeMessage}</p>}
      </div>
    </section>
  );
}

function pageTitle(page: PageKey): string {
  const labels: Record<PageKey, string> = {
    biblioteca: "Biblioteca",
    inicio: "Inicio",
    explorar: "Explorar",
    favoritos: "Favoritos",
    comunidad: "Comunidad",
    importar: "Importar fondo",
    ajustes: "Ajustes",
    rendimiento: "Rendimiento",
    acerca: "Acerca de"
  };
  return labels[page];
}

function runtimeLabel(runtime: MotionWallHook["runtime"]): string {
  if (!runtime.isRunning) {
    return "Sin wallpaper activo";
  }

  if (runtime.mode === "static") {
    return "Fondo de Windows activo";
  }

  return runtime.isPaused ? "Pausado" : "Wallpaper activo";
}
