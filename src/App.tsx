import { ChefHat } from "lucide-react";
import "./App.css";

function App() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-stone-50 px-6 text-center text-stone-900">
      <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-100 text-amber-700">
        <ChefHat className="h-8 w-8" />
      </div>
      <h1 className="text-2xl font-semibold tracking-tight">Vittlo</h1>
      <p className="mt-2 max-w-xs text-sm text-stone-600">
        Base Tauri 2.0 + React + TypeScript + Tailwind CSS lista.
      </p>
    </main>
  );
}

export default App;
