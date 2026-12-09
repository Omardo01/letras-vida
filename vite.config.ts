import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";
import type { Plugin } from "vite";
import { handleRemote, memoryStore } from "./api/_remote.ts";

/** En desarrollo, /api/remote (el buzón del control remoto) vive en memoria del servidor de Vite. */
function remoteDevApi(): Plugin {
  const store = memoryStore("memoria (desarrollo)");
  return {
    name: "remote-dev-api",
    configureServer(server) {
      server.middlewares.use("/api/remote", (req, res) => {
        let raw = "";
        req.on("data", (chunk) => (raw += chunk));
        req.on("end", async () => {
          let result: { status: number; body: unknown };
          try {
            result = await handleRemote(JSON.parse(raw || "null"), store);
          } catch {
            result = { status: 400, body: { error: "JSON inválido" } };
          }
          res.statusCode = result.status;
          res.setHeader("content-type", "application/json; charset=utf-8");
          res.setHeader("cache-control", "no-store");
          res.end(JSON.stringify(result.body));
        });
      });
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  build: {
    rolldownOptions: {
      // Dos páginas: la app de escritorio y la del celular (/remoto), que se instala aparte y solo carga lo suyo.
      input: { main: "index.html", remoto: "remoto.html" },
    },
  },
  plugins: [
    remoteDevApi(),
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "autoUpdate",
      manifest: false, // usamos public/manifest.webmanifest
      includeAssets: ["logo.png", "icon-192.png", "icon-512.png", "fonts/*.woff2"],
      workbox: {
        // La app (html/js/css/fuentes/logo) se guarda sola al abrirla.
        globPatterns: ["**/*.{js,css,html,woff2,png,webmanifest}"],
        // Las biblias (4 MB cada una) se guardan bajo demanda con el botón "sin internet".
        globIgnores: ["bibles/**", "backgrounds/**"],
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.startsWith("/bibles/"),
            handler: "CacheFirst",
            options: { cacheName: "bibles", expiration: { maxEntries: 8 } },
          },
          {
            urlPattern: ({ url }) => url.pathname.startsWith("/backgrounds/"),
            handler: "CacheFirst",
            // 7 videos incluidos + sus miniaturas: que una miniatura nunca saque del caché a un video.
            options: { cacheName: "backgrounds", expiration: { maxEntries: 40 }, rangeRequests: true },
          },
        ],
      },
    }),
  ],
});
