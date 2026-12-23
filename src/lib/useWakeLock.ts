import { useEffect, useState } from "react";

export type WakeLockStatus = "inactive" | "active" | "unsupported" | "error";

interface WakeLockSentinelLike {
  released: boolean;
  release: () => Promise<void>;
  addEventListener: (type: "release", listener: () => void) => void;
  removeEventListener: (type: "release", listener: () => void) => void;
}

interface NavigatorWithWakeLock {
  wakeLock?: {
    request: (type: "screen") => Promise<WakeLockSentinelLike>;
  };
}

export function useWakeLock(enabled: boolean): WakeLockStatus {
  const [status, setStatus] = useState<WakeLockStatus>("inactive");

  useEffect(() => {
    if (!enabled) {
      setStatus("inactive");
      return;
    }

    const nav = navigator as unknown as NavigatorWithWakeLock;
    if (!nav.wakeLock) {
      setStatus("unsupported");
      return;
    }

    let cancelled = false;
    let sentinel: WakeLockSentinelLike | null = null;

    const handleRelease = () => {
      if (!cancelled && document.visibilityState === "hidden") {
        setStatus("inactive");
      }
    };

    const requestLock = async () => {
      if (cancelled || !nav.wakeLock) return;
      try {
        const lock = await nav.wakeLock.request("screen");
        if (cancelled) {
          await lock.release().catch(() => {});
          return;
        }
        sentinel = lock;
        lock.addEventListener("release", handleRelease);
        setStatus("active");
      } catch {
        if (!cancelled) {
          setStatus("error");
        }
      }
    };

    const handleVisibilityChange = () => {
      if (
        !cancelled &&
        document.visibilityState === "visible" &&
        (!sentinel || sentinel.released)
      ) {
        void requestLock();
      }
    };

    void requestLock();
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      if (sentinel) {
        sentinel.removeEventListener("release", handleRelease);
        void sentinel.release().catch(() => {});
        sentinel = null;
      }
    };
  }, [enabled]);

  return status;
}
