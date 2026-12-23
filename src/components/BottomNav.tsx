import { BookOpen, PlusCircle } from "lucide-react";

interface BottomNavProps {
  active: "home" | "editor";
  onSelectHome: () => void;
  onSelectNewRecipe: () => void;
}

export function BottomNav({
  active,
  onSelectHome,
  onSelectNewRecipe,
}: BottomNavProps) {
  return (
    <nav
      aria-label="Navegación principal"
      className="safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-stone-200 bg-white/95 backdrop-blur"
    >
      <div className="mx-auto grid max-w-2xl grid-cols-2 gap-2 px-4 py-2">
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
          onClick={onSelectNewRecipe}
          className={`flex min-h-12 flex-col items-center justify-center gap-1 rounded-xl text-xs font-medium transition active:scale-95 ${
            active === "editor"
              ? "bg-amber-50 text-amber-700"
              : "text-stone-500 hover:bg-stone-100 hover:text-stone-800"
          }`}
        >
          <PlusCircle className="h-5 w-5" />
          <span>Nueva receta</span>
        </button>
      </div>
    </nav>
  );
}
