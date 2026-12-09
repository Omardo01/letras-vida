import clsx from "clsx";
import { usePose } from "../../hooks/usePose";
import { InstallHint } from "./InstallHint";

/** Primera vez (o app recién instalada): aún no hay código. */
export function Welcome({ onScan }: { onScan: () => void }) {
  const pose = usePose();
  return (
    <main
      className={clsx(
        "grid min-h-dvh bg-[#0b1220] text-slate-100 [color-scheme:dark]",
        pose === "book" ? "grid-cols-2" : pose === "table" ? "grid-rows-2" : "grid-rows-[1fr_auto]",
      )}
    >
      <div className="flex flex-col items-center justify-center gap-4 px-6 pb-4 pt-[max(1.5rem,env(safe-area-inset-top))] text-center">
        <img src="/remoto-192.png" alt="" className="size-20 rounded-[22%]" />
        <div>
          <h1 className="text-2xl font-bold">En vivo</h1>
          <p className="mx-auto mt-1 max-w-xs text-slate-300">Controla las pantallas del auditorio, o solo míralas, desde aquí.</p>
        </div>
      </div>
      <div className="flex flex-col justify-center gap-3 px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-2">
        <button onClick={onScan} className="min-h-16 w-full rounded-2xl bg-[#1178bc] px-4 text-lg font-bold text-white active:brightness-125">
          Escanear código
        </button>
        <p className="text-center text-sm text-slate-300">
          Está en la PC: <b>Control en vivo</b> → <b>Celular</b>.
        </p>
        <InstallHint />
      </div>
    </main>
  );
}
