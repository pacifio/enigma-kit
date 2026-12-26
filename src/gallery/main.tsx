import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "../../tokens/tokens.css";
import "./gallery.css";
import { App } from "./app";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
