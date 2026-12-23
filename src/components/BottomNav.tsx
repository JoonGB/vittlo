import {
  BookOpen,
  CalendarDays,
  Download,
  Settings,
  ShoppingCart,
} from "lucide-react";

interface BottomNavProps {
  active: "home" | "planner" | "shopping" | "import" | "settings";
  onSelectHome: () => void;
  onSelectPlanner: () => void;
  onSelectShopping: () => void;
  onSelectImport: () => void;
  onSelectSettings: () => void;
}

export function BottomNav({
  active,
  onSelectHome,
  onSelectPlanner,
  onSelectShopping,
  onSelectImport,
  onSelectSettings,
}: BottomNavProps) {
  return (
    <nav
      aria-label="Navegación principal"
      className="safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-stone-200 bg-white/95 backdrop-blur md:hidden"
    >
      <div className="mx-auto grid max-w-2xl grid-cols-5 gap-1 px-2 py-2">
        <button
          type="button"
          onClick={onSelectHome}
          className={`flex min-h-12 flex-col items-center justify-center gap-1 rounded-xl text-[11px] font-medium transition active:scale-95 ${
            active === "home"
              ? "bg-amber-50 text-amber-700"
              : "text-stone-500 hover:bg-stone-100 hover:text-stone-800"
          }`}
        >
          <BookOpen className="h-5 w-5" />
          <span>Recetas</span>
        </button>
        <button
          type="button"
          onClick={onSelectPlanner}
          className={`flex min-h-12 flex-col items-center justify-center gap-1 rounded-xl text-[11px] font-medium transition active:scale-95 ${
            active === "planner"
              ? "bg-amber-50 text-amber-700"
              : "text-stone-500 hover:bg-stone-100 hover:text-stone-800"
          }`}
        >
          <CalendarDays className="h-5 w-5" />
          <span>Menú</span>
        </button>
        <button
          type="button"
          onClick={onSelectShopping}
          className={`flex min-h-12 flex-col items-center justify-center gap-1 rounded-xl text-[11px] font-medium transition active:scale-95 ${
            active === "shopping"
              ? "bg-amber-50 text-amber-700"
              : "text-stone-500 hover:bg-stone-100 hover:text-stone-800"
          }`}
        >
          <ShoppingCart className="h-5 w-5" />
          <span>Compra</span>
        </button>
        <button
          type="button"
          onClick={onSelectImport}
          className={`flex min-h-12 flex-col items-center justify-center gap-1 rounded-xl text-[11px] font-medium transition active:scale-95 ${
            active === "import"
              ? "bg-amber-50 text-amber-700"
              : "text-stone-500 hover:bg-stone-100 hover:text-stone-800"
          }`}
        >
          <Download className="h-5 w-5" />
          <span>Importar</span>
        </button>
        <button
          type="button"
          onClick={onSelectSettings}
          className={`flex min-h-12 flex-col items-center justify-center gap-1 rounded-xl text-[11px] font-medium transition active:scale-95 ${
            active === "settings"
              ? "bg-amber-50 text-amber-700"
              : "text-stone-500 hover:bg-stone-100 hover:text-stone-800"
          }`}
        >
          <Settings className="h-5 w-5" />
          <span>Ajustes</span>
        </button>
      </div>
    </nav>
  );
}
