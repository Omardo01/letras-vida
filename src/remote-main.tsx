import "./lib/install"; // primero: el aviso «se puede instalar» llega una sola vez, antes de pintar
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import { RemotePage } from "./RemotePage";
import { registerSW } from "virtual:pwa-register";

registerSW({ immediate: true });

// El control del celular es oscuro (auditorio con poca luz): también el fondo al estirar la página.
document.body.style.background = "#0b1220";
// Letra del sistema: de Open Sans solo viaja la negrita, la de las teles, y aquí hace falta distinguir pesos.
document.documentElement.style.setProperty("--font-sans", "system-ui, -apple-system, sans-serif");

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <RemotePage />
  </StrictMode>,
);
