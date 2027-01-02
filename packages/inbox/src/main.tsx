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
      <CSPProvider disableStyleElements>
        <HintProvider>
          <App />
        </HintProvider>
      </CSPProvider>
    </StrictMode>,
  );
}
