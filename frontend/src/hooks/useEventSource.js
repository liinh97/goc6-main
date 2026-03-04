import { useEffect, useRef } from "react";

export function useEventSource(url, { enabled = true, onMessage, onError } = {}) {
  const esRef = useRef(null);

  useEffect(() => {
    if (!enabled || !url) return;

    // close previous
    if (esRef.current) {
      esRef.current.close();
      esRef.current = null;
    }

    const es = new EventSource(url);

    es.addEventListener("message", (e) => onMessage?.(e));
    es.addEventListener("error", (e) => onError?.(e));

    esRef.current = es;

    return () => {
      es.close();
      esRef.current = null;
    };
  }, [url, enabled, onMessage, onError]);

  return esRef;
}
