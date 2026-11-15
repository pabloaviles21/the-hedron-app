import { NavLink, Route, Routes, Link, useLocation } from "react-router-dom";
import { useEffect, useState } from "react";
import {
  House,
  Library,
  Upload,
  Settings as SettingsIcon,
  Layers3,
  ShoppingBag,
} from "lucide-react";
import Dashboard from "./Dashboard";
import Collection from "./Collection";
import ImportPage from "./Import";
import Settings from "./Settings";
import HedronMark from "./components/HedronMark";
import DeckLibrary from "./decks/DeckLibrary";
import DeckEditor from "./decks/DeckEditor";
import Wants from "./wants/Wants";
import PriceRefreshNotice from "./components/PriceRefreshNotice";
import ShutdownButton, { type PowerState } from "./components/ShutdownButton";
function RouteScrollReset() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
  }, [pathname]);
  return null;
}
export default function App() {
  const editingDeck = /^\/decks\/[^/]+$/.test(useLocation().pathname);
  const [power, setPower] = useState<PowerState>("on");
  if (power !== "on")
    return (
      <main className="shutdown-screen" role="status">
        <HedronMark />
        <h1>
          {power === "off"
            ? "The Hedron está apagado"
            : power === "waiting"
              ? "El apagado tarda más de lo esperado"
              : "Apagando The Hedron…"}
        </h1>
        <p>
          {power === "off"
            ? "Puedes cerrar esta pestaña. Para volver, abre el acceso directo del escritorio."
            : "Se están cerrando las conexiones y guardando las operaciones terminadas."}
        </p>
      </main>
    );
  return (
    <div className={`app-shell${editingDeck ? " deck-focus" : ""}`}>
      <RouteScrollReset />
      <aside className="sidebar">
        <Link to="/" className="brand">
          <span className="brand-mark">
            <HedronMark />
          </span>
          <div>
            The Hedron<span>UN ARCHIVO ENTRE PLANOS</span>
          </div>
        </Link>
        <p className="nav-caption">EL ARCHIVO</p>
        <nav>
          {[
            { to: "/", icon: House, label: "Inicio" },
            { to: "/collection", icon: Library, label: "Mi colección" },
            { to: "/decks", icon: Layers3, label: "Mis mazos" },
            { to: "/wants", icon: ShoppingBag, label: "Wants" },
            { to: "/import", icon: Upload, label: "Importar colección" },
            { to: "/settings", icon: SettingsIcon, label: "Ajustes" },
          ].map((item) => (
            <NavLink end={item.to === "/"} key={item.to} to={item.to}>
              <item.icon size={18} />
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="coming-soon">
          <span>EN EL HORIZONTE</span>
          <p>
            Estadísticas <small>Próximamente</small>
          </p>
        </div>
        <div className="sidebar-footer power-footer">
          <ShutdownButton onState={setPower} />
        </div>
      </aside>
      <main>
        <PriceRefreshNotice />
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/collection" element={<Collection />} />
          <Route path="/decks" element={<DeckLibrary />} />
          <Route path="/decks/:id" element={<DeckEditor />} />
          <Route path="/wants" element={<Wants />} />
          <Route path="/wants/:id" element={<Wants />} />
          <Route path="/import" element={<ImportPage />} />
          <Route path="/settings" element={<Settings />} />
          <Route
            path="*"
            element={
              <div className="empty">
                <h1>Página no encontrada</h1>
                <Link to="/">Volver al inicio</Link>
              </div>
            }
          />
        </Routes>
        <footer className="main-footer">
          THE HEDRON <span>Donde cada carta guarda una historia.</span>
        </footer>
      </main>
    </div>
  );
}
