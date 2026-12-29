import React, { lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { PublicHome, Privacy } from "./home";
import { Busy } from "./common";
import "./style.css";
import "./reference.css";
const StudioApp = lazy(() =>
  import("./studio").then((m) => ({ default: m.StudioApp })),
);
const PropertyPage = lazy(() =>
  import("./property").then((m) => ({ default: m.PropertyPage })),
);
const path = location.pathname;
createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <Suspense fallback={<Busy />}>
      {path.startsWith("/studio") ? (
        <StudioApp />
      ) : path.startsWith("/preview/") ? (
        <PropertyPage preview />
      ) : path === "/privacy" ? (
        <Privacy />
      ) : path === "/" ? (
        <PublicHome />
      ) : (
        <PropertyPage />
      )}
    </Suspense>
  </React.StrictMode>,
);
