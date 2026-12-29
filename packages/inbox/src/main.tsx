// Starts the inbox app (D-093) in the page the server serves at /inbox.
import { CSPProvider } from "@base-ui/react/csp-provider";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "inter-ui/inter-variable-latin.css";
import "@fontsource-variable/jetbrains-mono/index.css";
import "./ui/styles/tokens.css";
import "./ui/styles/base.css";
import { App } from "./app/app";
import { HintProvider } from "./ui/hint";

const root = document.getElementById("root");
if (root) {
  createRoot(root).render(
    <StrictMode>
      {/* The page may run only its own files (the server's content policy): Base UI adds no style tags. */}
      <CSPProvider disableStyleElements>
        <HintProvider>
          <App />
        </HintProvider>
      </CSPProvider>
    </StrictMode>,
  );
}
