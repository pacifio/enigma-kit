import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "../../tokens/tokens.css";
import "../../src/gallery/gallery.css";
import { App } from "../../src/gallery/app";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
