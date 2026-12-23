import { useState } from "react";
import { BottomNav } from "./components/BottomNav";
import type { Recipe } from "./lib/types";
import { Home } from "./pages/Home";
import { RecipeDetail } from "./pages/RecipeDetail";
import { RecipeEditor } from "./pages/RecipeEditor";
import "./App.css";

type Route =
  | { view: "home" }
  | { view: "detail"; recipeId: string }
  | { view: "editor"; recipe: Recipe | null; returnToId?: string };

function App() {
  const [route, setRoute] = useState<Route>({ view: "home" });
  const [refreshKey, setRefreshKey] = useState(0);

  function goHome(shouldRefresh = false) {
    if (shouldRefresh) {
      setRefreshKey((k) => k + 1);
    }
    setRoute({ view: "home" });
  }

  function openNewRecipe() {
    setRoute({ view: "editor", recipe: null });
  }

  return (
    <div className="min-h-dvh bg-stone-50 text-stone-900">
      {route.view === "home" && (
        <>
          <Home
            refreshKey={refreshKey}
            onSelectRecipe={(recipeId) => setRoute({ view: "detail", recipeId })}
            onCreateRecipe={openNewRecipe}
          />
          <BottomNav
            active="home"
            onSelectHome={() => goHome()}
            onSelectNewRecipe={openNewRecipe}
          />
        </>
      )}

      {route.view === "detail" && (
        <RecipeDetail
          recipeId={route.recipeId}
          onBack={() => goHome()}
          onEdit={(recipe) =>
            setRoute({ view: "editor", recipe, returnToId: recipe.id })
          }
          onDeleted={() => goHome(true)}
        />
      )}

      {route.view === "editor" && (
        <RecipeEditor
          initialRecipe={route.recipe}
          onCancel={() => {
            if (route.returnToId) {
              setRoute({ view: "detail", recipeId: route.returnToId });
            } else {
              goHome();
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
