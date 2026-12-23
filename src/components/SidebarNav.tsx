import {
  BookOpen,
  CalendarDays,
  ChefHat,
  Download,
  Plus,
  Settings,
  ShoppingCart,
} from "lucide-react";

interface SidebarNavProps {
  active: "home" | "planner" | "shopping" | "import" | "settings" | null;
  onSelectHome: () => void;
  onSelectPlanner: () => void;
  onSelectShopping: () => void;
  onSelectImport: () => void;
  onSelectSettings: () => void;
  onCreateRecipe: () => void;
}

export function SidebarNav({
  active,
  onSelectHome,
  onSelectPlanner,
  onSelectShopping,
  onSelectImport,
  onSelectSettings,
  onCreateRecipe,
}: SidebarNavProps) {
  const navItems = [
    {
      id: "home" as const,
      label: "Recetas",
      icon: BookOpen,
      onClick: onSelectHome,
    },
    {
      id: "planner" as const,
      label: "Planificador",
      icon: CalendarDays,
      onClick: onSelectPlanner,
    },
    {
      id: "shopping" as const,
      label: "Lista de la compra",
      icon: ShoppingCart,
      onClick: onSelectShopping,
    },
    {
      id: "import" as const,
      label: "Importar",
      icon: Download,
      onClick: onSelectImport,
    },
    {
      id: "settings" as const,
      label: "Ajustes",
      icon: Settings,
      onClick: onSelectSettings,
    },
  ];

  return (
    <aside
      aria-label="Navegación de escritorio"
      className="safe-top safe-bottom fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-stone-200 bg-white md:flex lg:w-64"
    >
      <div className="flex items-center gap-3 border-b border-stone-100 px-5 py-5">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
          <ChefHat className="h-5 w-5" />
        </div>
        <div>
          <p className="text-lg font-bold tracking-tight text-stone-900">
            Vittlo
          </p>
          <p className="text-xs text-stone-500">Recetario local</p>
        </div>
      </div>

      <div className="px-4 pt-4">
        <button
          type="button"
          onClick={onCreateRecipe}
          className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-amber-600 px-4 text-sm font-semibold text-white shadow-xs transition hover:bg-amber-700 active:scale-[0.98]"
        >
          <Plus className="h-4 w-4" />
          <span>Nueva receta</span>
        </button>
      </div>

      <nav className="mt-4 flex-1 space-y-1 px-3">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = active === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={item.onClick}
              className={`flex min-h-11 w-full items-center gap-3 rounded-xl px-3.5 text-sm font-medium transition ${
                isActive
                  ? "bg-amber-50 text-amber-800"
                  : "text-stone-600 hover:bg-stone-100 hover:text-stone-900"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </aside>
  );
}
