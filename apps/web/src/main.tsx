import React from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import "./styles.css";
import { applyUiTheme, getUiTheme } from "./uiTheme.ts";

applyUiTheme(getUiTheme());

createRoot(document.getElementById("root")!).render(<React.StrictMode><App /></React.StrictMode>);
