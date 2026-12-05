import React from "react";
import { createRoot } from "react-dom/client";
import App from "./app/App.jsx";
import Providers from "./app/providers/Providers.jsx";
import "./styles.css";
import "./shared/styles/global.css";
import "./shared/components/layout/layout.css";
import "./features/dashboard/dashboard.css";
import "./shared/components/ui/records.css";
import "./features/attendance/attendance.css";
import "./shared/components/ui/modals.css";
import "./shared/styles/responsive-early.css";
import "./features/ground-management/ground-management.css";
import "./features/auth/auth.css";
import "./shared/styles/responsive.css";
import "./shared/styles/print.css";

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <Providers>
      <App />
    </Providers>
  </React.StrictMode>
);
