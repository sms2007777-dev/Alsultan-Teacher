import { useEffect, useRef } from "react";

/** Read through existing RLS on focus and while visible; no duplicated excuse state. */
export function useAttendanceRefresh(refresh: () => void | Promise<void>) {
  const latest = useRef(refresh);
  latest.current = refresh;
  useEffect(() => {
    let pending = false;
    const update = async () => {
      if (document.visibilityState !== "visible" || pending) return;
      pending = true;
      try { await latest.current(); } finally { pending = false; }
    };
    const handleFocus = () => { void update(); };
    window.addEventListener("focus", handleFocus);
    document.addEventListener("visibilitychange", handleFocus);
    const timer = window.setInterval(handleFocus, 15000);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", handleFocus);
      document.removeEventListener("visibilitychange", handleFocus);
    };
  }, []);
}