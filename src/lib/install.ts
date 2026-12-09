import { useSyncExternalStore } from "react";

/** Aviso de Chrome/Android de que la app se puede instalar; iOS no lo tiene (se instala desde Compartir). */
interface InstallPromptEvent extends Event {
  prompt(): Promise<{ outcome: "accepted" | "dismissed" }>;
}

let deferred: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();
const set = (e: InstallPromptEvent | null) => {
  deferred = e;
  listeners.forEach((l) => l());
};

window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  set(e as InstallPromptEvent);
});
window.addEventListener("appinstalled", () => set(null));

/** Ya se abrió como app instalada (sin barra del navegador). */
export const isStandalone = () => window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;

/** iPhone o iPad; abierto a pantalla grande, Safari puede presentarse como Mac. */
export const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

/** Función para pedir la instalación, o null si este navegador no la ofrece (aún). */
export function useInstallPrompt(): (() => Promise<void>) | null {
  const e = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => deferred,
  );
  if (!e) return null;
  return async () => {
    await e.prompt();
    set(null); // el aviso solo sirve una vez
  };
}
