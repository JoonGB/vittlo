import { useEffect, useState } from "react";
import { getRecipeImageDataUrl } from "./tauri";

const imageCache = new Map<string, string | null>();

export function clearRecipeImageCache(): void {
  imageCache.clear();
}

export function useRecipeImage(imagePath?: string | null): string | null {
  const [src, setSrc] = useState<string | null>(() => {
    if (!imagePath) return null;
    return imageCache.get(imagePath) ?? null;
  });

  useEffect(() => {
    if (!imagePath) {
      setSrc(null);
      return;
    }

    if (imageCache.has(imagePath)) {
      setSrc(imageCache.get(imagePath) ?? null);
      return;
    }

    let cancelled = false;
    getRecipeImageDataUrl(imagePath)
      .then((dataUrl) => {
        imageCache.set(imagePath, dataUrl);
        if (!cancelled) {
          setSrc(dataUrl);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setSrc(null);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [imagePath]);

  return src;
}
