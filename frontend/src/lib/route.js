import { useEffect, useState } from "react";

export default function useRoute() {
  const getPath = () => window.location.pathname || "/";

  const [route, setRoute] = useState(getPath());

  useEffect(() => {
    const onPop = () => setRoute(getPath());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  return route;
}

export function navigate(to) {
  if (!to) return;
  if (to === window.location.pathname) return;
  window.history.pushState({}, "", to);
  window.dispatchEvent(new PopStateEvent("popstate"));
}
