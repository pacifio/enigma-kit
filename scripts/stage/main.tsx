import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "../../tokens/tokens.css";
import "../../src/gallery/gallery.css";
import { Shot } from "../../src/gallery/shot";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Shot />
  </StrictMode>,
);
