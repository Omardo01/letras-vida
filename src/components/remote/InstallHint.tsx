import { useState } from "react";
import { isIOS, isStandalone, useInstallPrompt } from "../../lib/install";

const HIDDEN_KEY = "letrasvida.remote.install-hidden";

/** Cómo instalar la app, según el teléfono. No sale si ya está instalada o si se cerró. */
export function InstallHint({ dismissible = false }: { dismissible?: boolean }) {
  const prompt = useInstallPrompt();
  const [hidden, setHidden] = useState(() => {
    try {
      return dismissible && localStorage.getItem(HIDDEN_KEY) === "1";
    } catch {
      return false;
    }
  });
  if (hidden || isStandalone()) return null;

  const hide = () => {
    setHidden(true);
    try {
      localStorage.setItem(HIDDEN_KEY, "1");
    } catch {
      /* ignore */
    }
  };

  return (
    <aside className="flex items-start gap-3 rounded-2xl bg-white/5 p-3 text-sm ring-1 ring-white/10">
      <div className="min-w-0 flex-1 text-slate-300">
        <b className="text-slate-100">Instálala como app.</b>{" "}
        {prompt ? (
          "Se abre a pantalla completa y con su propio lector de códigos."
        ) : isIOS() ? (
          <>
            En Safari toca <b>Compartir</b> y luego <b>Agregar a inicio</b>. Ábrela desde el icono y escanea el código ahí: la app no comparte datos con Safari.
          </>
        ) : (
          <>
            En el menú del navegador elige <b>Instalar</b> o <b>Agregar a pantalla principal</b>.
          </>
        )}
      </div>
      {prompt && (
        <button onClick={prompt} className="min-h-10 shrink-0 rounded-xl bg-white/15 px-3 font-bold text-white active:bg-white/25">
          Instalar
        </button>
      )}
      {dismissible && (
        <button onClick={hide} className="-m-1 grid size-9 shrink-0 place-items-center rounded-full text-slate-400 active:bg-white/10" aria-label="No mostrar más">
          ✕
        </button>
      )}
    </aside>
  );
}
