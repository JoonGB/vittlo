import { useState } from "react";
import { BottomNav } from "./components/BottomNav";
import type { Recipe, RecipeDraft } from "./lib/types";
import { Home } from "./pages/Home";
import { Import } from "./pages/Import";
import { RecipeDetail } from "./pages/RecipeDetail";
import { RecipeEditor } from "./pages/RecipeEditor";
import { Settings } from "./pages/Settings";
import "./App.css";

type Route =
  | { view: "home" }
  | { view: "import" }
  | { view: "settings" }
  | { view: "detail"; recipeId: string }
  | {
      view: "editor";
      recipe: Recipe | null;
      draft?: RecipeDraft | null;
      returnTo: "home" | "import" | "settings" | { detail: string };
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

  function openNewRecipe(returnTo: "home" | "import" | "settings" = "home") {
    setRoute({ view: "editor", recipe: null, draft: null, returnTo });
  }

  return (
    <div className="min-h-dvh bg-stone-50 text-stone-900">
      {route.view === "home" && (
        <>
          <Home
            refreshKey={refreshKey}
            onSelectRecipe={(recipeId) => setRoute({ view: "detail", recipeId })}
            onCreateRecipe={() => openNewRecipe("home")}
          />
          <BottomNav
            active="home"
            onSelectHome={() => goHome()}
            onSelectImport={() => setRoute({ view: "import" })}
            onSelectNewRecipe={() => openNewRecipe("home")}
            onSelectSettings={() => setRoute({ view: "settings" })}
          />
        </>
      )}

      {route.view === "import" && (
        <>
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
          <BottomNav
            active="import"
            onSelectHome={() => goHome()}
            onSelectImport={() => setRoute({ view: "import" })}
            onSelectNewRecipe={() => openNewRecipe("import")}
            onSelectSettings={() => setRoute({ view: "settings" })}
          />
        </>
      )}

      {route.view === "settings" && (
        <>
          <Settings
            onDatabaseImported={() => setRefreshKey((k) => k + 1)}
          />
          <BottomNav
            active="settings"
            onSelectHome={() => goHome()}
            onSelectImport={() => setRoute({ view: "import" })}
            onSelectNewRecipe={() => openNewRecipe("settings")}
            onSelectSettings={() => setRoute({ view: "settings" })}
          />
        </>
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
        />
      )}

      {route.view === "editor" && (
        <RecipeEditor
          initialRecipe={route.recipe}
          initialDraft={route.draft}
          onCancel={() => {
            if (route.returnTo === "home") {
              goHome();
            } else if (route.returnTo === "import") {
              setRoute({ view: "import" });
            } else if (route.returnTo === "settings") {
              setRoute({ view: "settings" });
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
