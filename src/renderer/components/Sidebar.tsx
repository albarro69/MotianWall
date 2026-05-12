import {
  Activity,
  Compass,
  FolderOpen,
  Heart,
  Info,
  Settings,
  Upload,
  Users
} from "lucide-react";
import clsx from "clsx";

export type PageKey = "inicio" | "biblioteca" | "explorar" | "favoritos" | "comunidad" | "importar" | "ajustes" | "rendimiento" | "acerca";

const items = [
  { key: "biblioteca", label: "Biblioteca", icon: FolderOpen },
  { key: "favoritos", label: "Favoritos", icon: Heart, tone: "favorite" },
  { key: "explorar", label: "Explorar", icon: Compass, tone: "explore" },
  { key: "comunidad", label: "Comunidad", icon: Users },
  { key: "importar", label: "Importar", icon: Upload },
  { key: "rendimiento", label: "Rendimiento", icon: Activity },
  { key: "ajustes", label: "Ajustes", icon: Settings, utility: true },
  { key: "acerca", label: "Acerca de", icon: Info, compact: true }
] as const;

interface SidebarProps {
  activePage: PageKey;
  onNavigate: (page: PageKey) => void;
}

export function Sidebar({ activePage, onNavigate }: SidebarProps) {
  const mainItems = items.filter((item) => !("utility" in item && item.utility) && item.key !== "acerca");
  const utilityItems = items.filter((item) => ("utility" in item && item.utility) || item.key === "acerca");

  return (
    <aside className="sidebar">
      <button className={clsx("brand", activePage === "inicio" && "active")} onClick={() => onNavigate("inicio")} title="Inicio">
        <img className="brand-mark" src="/motionwall-mark.png" alt="MotionWall" />
      </button>

      <nav className="nav-list main-nav">
        {mainItems.map((item) => (
          <NavButton key={item.key} item={item} active={activePage === item.key} onNavigate={onNavigate} />
        ))}
      </nav>

      <nav className="nav-list utility-nav">
        {utilityItems.map((item) => (
          <NavButton key={item.key} item={item} active={activePage === item.key} onNavigate={onNavigate} />
        ))}
      </nav>
    </aside>
  );
}

function NavButton({
  item,
  active,
  onNavigate
}: {
  item: (typeof items)[number];
  active: boolean;
  onNavigate: (page: PageKey) => void;
}) {
  const Icon = item.icon;
  const tone = "tone" in item ? item.tone : undefined;
  const utility = "utility" in item && item.utility;
  const compact = "compact" in item && item.compact;
  return (
    <button
      className={clsx("nav-item", tone && `nav-${tone}`, utility && "nav-utility", compact && "nav-compact", active && "active")}
      onClick={() => onNavigate(item.key)}
      title={item.label}
    >
      <Icon size={tone ? 20 : 18} />
      <span>{item.label}</span>
    </button>
  );
}
