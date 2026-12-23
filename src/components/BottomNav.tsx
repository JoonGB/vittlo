import { BookOpen, Download, PlusCircle, Settings } from "lucide-react";

interface BottomNavProps {
  active: "home" | "import" | "editor" | "settings";
  onSelectHome: () => void;
  onSelectImport: () => void;
  onSelectNewRecipe: () => void;
  onSelectSettings: () => void;
}

export function BottomNav({
  active,
  onSelectHome,
  onSelectImport,
  onSelectNewRecipe,
  onSelectSettings,
}: BottomNavProps) {
  return (
    <nav
      aria-label="Navegación principal"
      className="safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-stone-200 bg-white/95 backdrop-blur"
    >
      <div className="mx-auto grid max-w-2xl grid-cols-4 gap-1.5 px-3 py-2">
        <button
          type="button"
          onClick={onSelectHome}
          className={`flex min-h-12 flex-col items-center justify-center gap-1 rounded-xl text-xs font-medium transition active:scale-95 ${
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
          onClick={onSelectImport}
          className={`flex min-h-12 flex-col items-center justify-center gap-1 rounded-xl text-xs font-medium transition active:scale-95 ${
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
          onClick={onSelectNewRecipe}
          className={`flex min-h-12 flex-col items-center justify-center gap-1 rounded-xl text-xs font-medium transition active:scale-95 ${
            active === "editor"
              ? "bg-amber-50 text-amber-700"
              : "text-stone-500 hover:bg-stone-100 hover:text-stone-800"
          }`}
        >
          <PlusCircle className="h-5 w-5" />
          <span>Nueva</span>
        </button>
        <button
          type="button"
          onClick={onSelectSettings}
          className={`flex min-h-12 flex-col items-center justify-center gap-1 rounded-xl text-xs font-medium transition active:scale-95 ${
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
