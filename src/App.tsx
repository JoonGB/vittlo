import { useState } from "react";
import { BottomNav } from "./components/BottomNav";
import { SidebarNav } from "./components/SidebarNav";
import type { Recipe, RecipeDraft } from "./lib/types";
import { Home } from "./pages/Home";
import { Import } from "./pages/Import";
import { MealPlanner } from "./pages/MealPlanner";
import { RecipeDetail } from "./pages/RecipeDetail";
import { RecipeEditor } from "./pages/RecipeEditor";
import { Settings } from "./pages/Settings";
import { ShoppingList } from "./pages/ShoppingList";
import "./App.css";

type TabView = "home" | "planner" | "shopping" | "import" | "settings";

type Route =
  | { view: TabView }
  | { view: "detail"; recipeId: string; returnTo: TabView }
  | {
      view: "editor";
      recipe: Recipe | null;
      draft?: RecipeDraft | null;
      returnTo: TabView | { detail: string; detailReturnTo: TabView };
    };

function App() {
  const [route, setRoute] = useState<Route>({ view: "home" });
  const [refreshKey, setRefreshKey] = useState(0);

  function goHome(shouldRefresh = false) {
    if (shouldRefresh) {
      setRefreshKey((k) => k + 1);
    }
    setRoute({ view: "home" });
  }

  function openNewRecipe(returnTo: TabView = "home") {
    setRoute({ view: "editor", recipe: null, draft: null, returnTo });
  }

  const activeTab: TabView | null =
    route.view === "home" ||
    route.view === "planner" ||
    route.view === "shopping" ||
    route.view === "import" ||
    route.view === "settings"
      ? route.view
      : route.view === "detail"
        ? route.returnTo
        : null;

  const showMobileBottomNav =
    route.view === "home" ||
    route.view === "planner" ||
    route.view === "shopping" ||
    route.view === "import" ||
    route.view === "settings";

  return (
    <div className="safe-x min-h-dvh bg-stone-50 text-stone-900">
      <SidebarNav
        active={activeTab}
        onSelectHome={() => goHome()}
        onSelectPlanner={() => setRoute({ view: "planner" })}
        onSelectShopping={() => setRoute({ view: "shopping" })}
        onSelectImport={() => setRoute({ view: "import" })}
        onSelectSettings={() => setRoute({ view: "settings" })}
        onCreateRecipe={() => openNewRecipe(activeTab ?? "home")}
      />

      <div className="md:pl-60 lg:pl-64">
        {route.view === "home" && (
          <Home
            refreshKey={refreshKey}
            onSelectRecipe={(recipeId) =>
              setRoute({ view: "detail", recipeId, returnTo: "home" })
            }
            onCreateRecipe={() => openNewRecipe("home")}
          />
        )}

        {route.view === "planner" && (
          <MealPlanner
            onSelectRecipe={(recipeId) =>
              setRoute({ view: "detail", recipeId, returnTo: "planner" })
            }
            onCreateRecipe={() => openNewRecipe("planner")}
          />
        )}

        {route.view === "shopping" && <ShoppingList />}

        {route.view === "import" && (
          <Import
            onImported={(draft) =>
              setRoute({
                view: "editor",
                recipe: null,
                draft,
                returnTo: "import",
              })
            }
            onCreateManual={() => openNewRecipe("import")}
            onOpenSettings={() => setRoute({ view: "settings" })}
          />
        )}

        {route.view === "settings" && (
          <Settings onDatabaseImported={() => setRefreshKey((k) => k + 1)} />
        )}

        {route.view === "detail" && (
          <RecipeDetail
            recipeId={route.recipeId}
            onBack={() => setRoute({ view: route.returnTo })}
            onEdit={(recipe) =>
              setRoute({
                view: "editor",
                recipe,
                draft: null,
                returnTo: { detail: recipe.id, detailReturnTo: route.returnTo },
              })
            }
            onDeleted={() => goHome(true)}
            onOpenShoppingList={() => setRoute({ view: "shopping" })}
          />
        )}

        {route.view === "editor" && (
          <RecipeEditor
            initialRecipe={route.recipe}
            initialDraft={route.draft}
            onCancel={() => {
              if (typeof route.returnTo === "string") {
                setRoute({ view: route.returnTo });
              } else {
                setRoute({
                  view: "detail",
                  recipeId: route.returnTo.detail,
                  returnTo: route.returnTo.detailReturnTo,
                });
              }
            }}
            onSaved={(saved) => {
              setRefreshKey((k) => k + 1);
              setRoute({ view: "detail", recipeId: saved.id, returnTo: "home" });
            }}
          />
        )}
      </div>

      {showMobileBottomNav && (
        <BottomNav
          active={route.view}
          onSelectHome={() => goHome()}
          onSelectPlanner={() => setRoute({ view: "planner" })}
          onSelectShopping={() => setRoute({ view: "shopping" })}
          onSelectImport={() => setRoute({ view: "import" })}
          onSelectSettings={() => setRoute({ view: "settings" })}
        />
      )}
    </div>
  );
}

export default App;
