import { useState } from "react";
import clsx from "clsx";
import { usePose } from "../../hooks/usePose";
import type { RemoteStatus } from "../../hooks/useRemoteClient";
import { IDLE_OPTIONS } from "../../lib/live";
import { teleName, type RemoteSnapshot } from "../../lib/remote";
import { stageAspect } from "../../lib/stage";
import { StageView } from "./StageView";
import { TopBar, TopBarButton } from "./TopBar";

/**
 * Solo ver: las teles tal como salen y, aparte, el versículo en letra grande
 * para leerlo desde el celular. Tocar la imagen la deja sola en la pantalla.
 * En el iPhone Duo abierto, la unión de las dos teles cae sobre el doblez.
 */
export function ScreensView({ snapshot, status, part, onPart, onScan, onControl }: { snapshot: RemoteSnapshot | null; status: RemoteStatus; part: number | null; onPart: (part: number | null) => void; onScan: () => void; onControl?: () => void }) {
  const pose = usePose();
  const [alone, setAlone] = useState(false);
  const stage = snapshot?.stage;
  const of = stage?.of ?? 1;
  // La tele del código puede ya no existir (p. ej. hoy se usa una sola pantalla).
  const shown = part && of > 1 && part <= of ? part : null;
  const strip = stage ? stageAspect(stage, shown) > 2.4 : false;

  const bar = (
    <TopBar status={status} onScan={onScan}>
      {onControl && (
        <TopBarButton onClick={onControl}>Control</TopBarButton>
      )}
    </TopBar>
  );

  const chips = of > 1 && (
    <div role="group" aria-label="Qué tele ver" className="flex gap-1 rounded-xl bg-white/5 p-1 text-sm">
      {[null, ...Array.from({ length: of }, (_, i) => i + 1)].map((p) => (
        <button key={p ?? "todo"} onClick={() => onPart(p)} aria-pressed={shown === p} className={clsx("min-h-9 flex-1 rounded-lg px-2 font-semibold", shown === p ? "bg-[#1178bc] text-white" : "text-slate-300 active:bg-white/10")}>
          {p ? teleName(p, of).replace(/^Tele (?=\D)/, "").replace(/^./, (c) => c.toUpperCase()) : "Todas"}
        </button>
      ))}
    </div>
  );

  const image = (maxHeight: string) =>
    snapshot && stage ? (
      <button onClick={() => setAlone((v) => !v)} className="block w-full" aria-label={alone ? "Volver" : "Ver solo la imagen"}>
        <StageView snapshot={snapshot} part={shown} video maxHeight={maxHeight} />
      </button>
    ) : (
      <div className="grid aspect-video w-full place-items-center bg-black px-6 text-center text-sm text-slate-400" style={{ maxHeight }}>
        {snapshot ? "Recarga el Control en vivo de la PC para ver aquí las pantallas." : status.text}
      </div>
    );

  if (alone && snapshot && stage) {
    return <main className="fixed inset-0 z-40 grid place-items-center bg-black">{image("100dvh")}</main>;
  }

  const slide = stage?.slide;
  const label = slide?.label && <p className="mb-2 w-fit rounded-full bg-[#03acdb] px-3 py-0.5 text-base font-bold text-white">{slide.label}</p>;
  const text = slide ? (
    <p className="whitespace-pre-line text-pretty text-[clamp(1.25rem,1rem+1.4vw,1.75rem)] font-bold leading-snug">{slide.text}</p>
  ) : (
    <p className="text-lg font-semibold text-slate-400">{snapshot ? `Sin versículo · ${IDLE_OPTIONS.find((o) => o.mode === snapshot.idle)?.label ?? ""}` : ""}</p>
  );
  const note = stage?.ownLogo && <p className="mt-3 text-xs text-slate-400">El logo que subiste en la PC no se ve aquí, pero sí en las teles.</p>;

  // Abierto en horizontal con las teles unidas: la tira cruza las dos páginas y el texto queda en una sola.
  if (pose === "book" && strip) {
    return (
      <main className="grid h-dvh grid-rows-[auto_minmax(0,1fr)] bg-[#0b1220] text-slate-100 [color-scheme:dark]">
        <div className="bg-black pt-[env(safe-area-inset-top)]">{image("60dvh")}</div>
        <div className="grid min-h-0 grid-cols-2">
          <div className="min-h-0 overflow-y-auto py-4 pl-[max(1rem,env(safe-area-inset-left))] pr-5 pb-[max(1rem,env(safe-area-inset-bottom))]">
            {label}
            {text}
            {note}
          </div>
          <div className="flex min-h-0 flex-col gap-3 overflow-y-auto py-2 pl-5 pr-[max(1rem,env(safe-area-inset-right))] pb-[max(1rem,env(safe-area-inset-bottom))]">
            {bar}
            {chips}
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className={clsx("grid h-dvh bg-[#0b1220] text-slate-100 [color-scheme:dark]", pose === "book" ? "grid-cols-2" : pose === "table" ? "grid-rows-2" : "grid-rows-[auto_minmax(0,1fr)]")}>
      <div className={clsx("grid min-h-0 bg-black pt-[env(safe-area-inset-top)]", pose === "compact" ? "" : "place-items-center", pose === "book" && "pl-[env(safe-area-inset-left)]")}>{image(pose === "table" ? "48dvh" : pose === "book" ? "100dvh" : "45dvh")}</div>
      <div className="flex min-h-0 flex-col gap-3 py-2 pl-5 pr-[max(1.25rem,env(safe-area-inset-right))] pb-[max(1rem,env(safe-area-inset-bottom))]">
        {bar}
        {chips}
        <div className="min-h-0 flex-1 overflow-y-auto pt-1">
          {label}
          {text}
          {note}
        </div>
      </div>
    </main>
  );
}
