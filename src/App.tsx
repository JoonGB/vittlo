import { useState } from "react";
import { BottomNav } from "./components/BottomNav";
import type { Recipe, RecipeDraft } from "./lib/types";
import { Home } from "./pages/Home";
import { Import } from "./pages/Import";
import { RecipeDetail } from "./pages/RecipeDetail";
import { RecipeEditor } from "./pages/RecipeEditor";
import { Settings } from "./pages/Settings";
import { ShoppingList } from "./pages/ShoppingList";
import "./App.css";

type TabView = "home" | "shopping" | "import" | "settings";

type Route =
  | { view: TabView }
  | { view: "detail"; recipeId: string }
  | {
      view: "editor";
      recipe: Recipe | null;
      draft?: RecipeDraft | null;
      returnTo: TabView | { detail: string };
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

  const showBottomNav =
    route.view === "home" ||
    route.view === "shopping" ||
    route.view === "import" ||
    route.view === "settings";

  return (
    <div className="min-h-dvh bg-stone-50 text-stone-900">
      {route.view === "home" && (
        <Home
          refreshKey={refreshKey}
          onSelectRecipe={(recipeId) => setRoute({ view: "detail", recipeId })}
          onCreateRecipe={() => openNewRecipe("home")}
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

      {showBottomNav && (
        <BottomNav
          active={route.view}
          onSelectHome={() => goHome()}
          onSelectShopping={() => setRoute({ view: "shopping" })}
          onSelectImport={() => setRoute({ view: "import" })}
          onSelectNewRecipe={() => openNewRecipe(route.view)}
          onSelectSettings={() => setRoute({ view: "settings" })}
        />
      )}

      {route.view === "detail" && (
        <RecipeDetail
          recipeId={route.recipeId}
          onBack={() => goHome()}
          onEdit={(recipe) =>
            setRoute({
              view: "editor",
              recipe,
              draft: null,
              returnTo: { detail: recipe.id },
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
              setRoute({ view: "detail", recipeId: route.returnTo.detail });
            }
          }}
          onSaved={(saved) => {
            setRefreshKey((k) => k + 1);
            setRoute({ view: "detail", recipeId: saved.id });
          }}
        />
      )}
    </div>
  );
}

export default App;
