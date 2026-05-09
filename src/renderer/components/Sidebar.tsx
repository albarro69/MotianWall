import {
  Activity,
  Compass,
  Heart,
  Home,
  Info,
  Settings,
  Upload
} from "lucide-react";
import clsx from "clsx";

export type PageKey = "biblioteca" | "explorar" | "favoritos" | "importar" | "ajustes" | "rendimiento" | "acerca";

const items = [
  { key: "biblioteca", label: "Biblioteca", icon: Home },
  { key: "explorar", label: "Explorar", icon: Compass },
  { key: "favoritos", label: "Favoritos", icon: Heart },
  { key: "importar", label: "Importar", icon: Upload },
  { key: "ajustes", label: "Ajustes", icon: Settings },
  { key: "rendimiento", label: "Rendimiento", icon: Activity },
  { key: "acerca", label: "Acerca de", icon: Info }
] as const;

interface SidebarProps {
  activePage: PageKey;
  onNavigate: (page: PageKey) => void;
}

export function Sidebar({ activePage, onNavigate }: SidebarProps) {
  return (
    <aside className="sidebar">
      <div className="brand">
        <img className="brand-mark" src="/motionwall-logo.png" alt="MotionWall" />
        <div>
          <h1>MotionWall</h1>
          <span>Animated Desktop</span>
        </div>
      </div>

      <nav className="nav-list">
        {items.map((item) => {
          const Icon = item.icon;
          const active = activePage === item.key;
          return (
            <button
              key={item.key}
              className={clsx("nav-item", active && "active")}
              onClick={() => onNavigate(item.key)}
              title={item.label}
            >
              <Icon size={18} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </aside>
  );
}
