import { useState, type ReactNode } from "react";
import clsx from "clsx";
import { usePose, type Pose } from "../../hooks/usePose";
import type { RemoteStatus } from "../../hooks/useRemoteClient";
import { IDLE_ICONS, IDLE_OPTIONS } from "../../lib/live";
import type { RemoteCommand, RemoteSnapshot } from "../../lib/remote";
import { InstallHint } from "./InstallHint";
import { ScreensView } from "./ScreensView";
import { StageView } from "./StageView";
import { TopBar, TopBarButton } from "./TopBar";

const key = "bg-white/8 ring-1 ring-white/10 active:bg-white/20";
const keyOn = "bg-emerald-500/20 text-emerald-200 ring-2 ring-emerald-400/60";

type Tab = "versiculos" | "hoy" | "fondos";

/**
 * Control en vivo. Cerrado es una columna con los botones abajo; en el iPhone
 * Duo abierto, una página muestra lo que sale en las teles y la otra lo que se
 * puede poner, con Anterior y Siguiente en las esquinas, bajo cada pulgar. A
 * medio doblar sobre la mesa, las teles quedan arriba y los controles abajo.
 */
export function ControlView({ snapshot, status, send, flash, onScan }: { snapshot: RemoteSnapshot | null; status: RemoteStatus; send: (cmd: RemoteCommand, label?: string) => void; flash: string | null; onScan: () => void }) {
  const pose = usePose();
  const [screens, setScreens] = useState(false);
  const [part, setPart] = useState<number | null>(null);
  const [ref, setRef] = useState("");
  const [tab, setTab] = useState<Tab>("versiculos");

  if (screens) return <ScreensView snapshot={snapshot} status={status} part={part} onPart={setPart} onScan={onScan} onControl={() => setScreens(false)} />;

  const showRef = (r: string) => {
    const t = r.trim();
    if (!t) return;
    send({ type: "show", ref: t }, t);
    (document.activeElement as HTMLElement | null)?.blur();
  };

  const bar = (
    <TopBar status={status} onScan={onScan}>
      <TopBarButton onClick={() => setScreens(true)}>Pantallas</TopBarButton>
    </TopBar>
  );

  const current = snapshot?.current;
  const idleOption = IDLE_OPTIONS.find((o) => o.mode === snapshot?.idle);
  const preview = (maxHeight: string) => snapshot?.stage && <StageView snapshot={snapshot} part={null} maxHeight={maxHeight} />;

  const form = (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        showRef(ref);
      }}
      className="flex gap-2"
    >
      <input
        value={ref}
        onChange={(e) => setRef(e.target.value)}
        onFocus={(e) => e.target.select()}
        placeholder="Cita: Juan 3:16"
        aria-label="Cita"
        enterKeyHint="go"
        autoComplete="off"
        autoCorrect="off"
        className="h-12 min-w-0 flex-1 rounded-2xl border border-white/15 bg-white/10 px-4 text-lg font-semibold text-white placeholder:text-slate-400 focus:border-[#03acdb] focus:outline-none"
      />
      <button type="submit" disabled={!ref.trim()} className="h-12 rounded-2xl bg-[#1178bc] px-4 text-base font-bold text-white active:brightness-125 disabled:opacity-40">
        Mostrar
      </button>
    </form>
  );

  const idle = (cols: string, tall: boolean) => (
    <section aria-label="Sin versículo" className={clsx("grid gap-2", cols)}>
      {IDLE_OPTIONS.map((o) => (
        <button
          key={o.mode}
          onClick={() => send({ type: "idle", mode: o.mode }, o.label)}
          aria-pressed={!current && snapshot?.idle === o.mode}
          className={clsx("flex flex-col items-center justify-center gap-0.5 rounded-2xl px-1 py-1.5 text-center text-xs font-semibold leading-tight", tall ? "min-h-16" : "min-h-14", !current && snapshot?.idle === o.mode ? keyOn : key)}
        >
          <span className="text-lg leading-none" aria-hidden>
            {IDLE_ICONS[o.mode]}
          </span>
          {o.label}
        </button>
      ))}
    </section>
  );

  const tabs = (
    <div role="tablist" className="flex gap-1 rounded-xl bg-white/5 p-1 text-sm">
      {([["versiculos", "Versículos"], ["hoy", "Citas de hoy"], ["fondos", "Fondos"]] as const).map(([id, name]) => (
        <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={clsx("min-h-9 flex-1 rounded-lg px-1 font-semibold", tab === id ? "bg-[#1178bc] text-white" : "text-slate-300 active:bg-white/10")}>
          {name}
        </button>
      ))}
    </div>
  );

  const list = tab === "versiculos" ? <Verses snapshot={snapshot} onShow={showRef} /> : tab === "hoy" ? <Today snapshot={snapshot} send={send} /> : <Backgrounds snapshot={snapshot} send={send} />;

  const prev = (
    <NavButton onClick={() => send({ type: "step", delta: -1 }, "anterior")} className="bg-white/10 text-lg active:bg-white/25">
      ‹ Anterior
    </NavButton>
  );
  const clear = (
    <NavButton onClick={() => send({ type: "clear" }, "limpiar")} className="text-sm text-red-300 ring-1 ring-red-400/40 active:bg-red-500/20">
      Limpiar
    </NavButton>
  );
  const next = (
    <NavButton onClick={() => send({ type: "step", delta: 1 }, "siguiente")} className="bg-[#1178bc] text-lg text-white active:brightness-125">
      Siguiente ›
    </NavButton>
  );

  return (
    <main className="relative h-dvh overflow-hidden bg-[#0b1220] text-slate-100 [color-scheme:dark]">
      {pose === "book" ? (
        <div className="grid h-full grid-cols-2">
          <Page pose={pose} side="first" footer={<div className="grid grid-cols-[1.5fr_1fr] gap-2">{prev}{clear}</div>}>
            {bar}
            {preview("46dvh")}
            <NowText snapshot={snapshot} idleLabel={idleOption?.label} full />
            {idle("grid-cols-3", false)}
          </Page>
          <Page pose={pose} side="second" head={<>{form}{tabs}</>} footer={next}>
            {list}
          </Page>
        </div>
      ) : pose === "table" ? (
        <div className="grid h-full grid-rows-2">
          <Page pose={pose} side="first" head={bar}>
            {preview("38dvh")}
            <NowText snapshot={snapshot} idleLabel={idleOption?.label} full />
          </Page>
          <Page pose={pose} side="second" head={<>{form}{idle("grid-cols-6", false)}{tabs}</>} footer={<div className="grid grid-cols-[1.4fr_1fr_1.4fr] gap-2">{prev}{clear}{next}</div>}>
            {list}
          </Page>
        </div>
      ) : (
        <Page
          pose={pose}
          side="only"
          head={
            <>
              {bar}
              {preview("17dvh")}
              <NowText snapshot={snapshot} idleLabel={idleOption?.label} />
            </>
          }
          footer={<div className="grid grid-cols-[1fr_auto_1fr] gap-2">{prev}{clear}{next}</div>}
        >
          {form}
          {tabs}
          {list}
          {idle("grid-cols-3", true)}
          <InstallHint dismissible />
        </Page>
      )}

      {flash && (
        <div role="status" className="pointer-events-none absolute inset-x-0 bottom-[calc(6rem+env(safe-area-inset-bottom))] flex justify-center">
          {/* Abierto como libro, el centro es el doblez: el aviso va en la página izquierda. */}
          <div className={clsx("rounded-full bg-black/85 px-4 py-1.5 text-sm font-semibold text-white ring-1 ring-white/20", pose === "book" && "absolute bottom-0 left-1/4 max-w-[45%] -translate-x-1/2 truncate")}>Enviado: {flash}</div>
        </div>
      )}
    </main>
  );
}

/** Una mitad (o toda la pantalla): cabecera y pie fijos, y en medio lo que se desliza. */
function Page({ pose, side, head, footer, children }: { pose: Pose; side: "first" | "second" | "only"; head?: ReactNode; footer?: ReactNode; children: ReactNode }) {
  const top = side !== "second" || pose === "book";
  const bottom = side !== "first" || pose === "book";
  const left = side !== "second" || pose !== "book";
  const right = side !== "first" || pose !== "book";
  const x = clsx(left ? "pl-[max(1rem,env(safe-area-inset-left))]" : "pl-4", right ? "pr-[max(1rem,env(safe-area-inset-right))]" : "pr-4");
  return (
    <div className={clsx("flex h-full min-h-0 min-w-0 flex-col", side === "second" && "bg-white/[0.03]")}>
      <div className={clsx("space-y-2.5 pb-2.5", x, top ? "pt-[max(0.5rem,env(safe-area-inset-top))]" : "pt-3", !head && "pb-0")}>{head}</div>
      <div className={clsx("min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain pb-3 pt-0.5", x)}>{children}</div>
      {footer && <div className={clsx("border-t border-white/10 pt-2.5", x, bottom ? "pb-[max(0.625rem,env(safe-area-inset-bottom))]" : "pb-2.5")}>{footer}</div>}
    </div>
  );
}

function NavButton({ onClick, className, children }: { onClick: () => void; className: string; children: ReactNode }) {
  return (
    <button onClick={onClick} className={clsx("h-15 w-full rounded-2xl px-3 font-bold", className)}>
      {children}
    </button>
  );
}

/** Lo que hay en pantalla, en texto legible: una línea si falta alto, completo si sobra. */
function NowText({ snapshot, idleLabel, full = false }: { snapshot: RemoteSnapshot | null; idleLabel?: string; full?: boolean }) {
  const current = snapshot?.current;
  if (!current) return <p className="text-sm font-semibold text-slate-300">{snapshot ? `Sin versículo · ${idleLabel ?? ""}` : "—"}</p>;
  return full ? (
    <div>
      {current.label && <p className="mb-1 w-fit rounded-full bg-[#03acdb] px-3 py-0.5 text-sm font-bold text-white">{current.label}</p>}
      <p className="text-[15px] leading-snug [@media(max-height:480px)]:line-clamp-2">{current.text}</p>
    </div>
  ) : (
    <p className="truncate text-sm">
      {current.label && <b className="mr-1.5 text-[#5cc8ec]">{current.label}</b>}
      {current.text}
    </p>
  );
}

function Verses({ snapshot, onShow }: { snapshot: RemoteSnapshot | null; onShow: (ref: string) => void }) {
  const ch = snapshot?.chapter;
  if (!ch) return <p className="text-sm text-slate-400">Muestra una cita y aquí salen todos los versículos de ese capítulo.</p>;
  const side = "min-h-11 shrink-0 rounded-xl px-3 text-sm font-semibold ring-1 ring-white/15 active:bg-white/10 disabled:opacity-30";
  return (
    <section>
      <div className="mb-2 flex items-center justify-between gap-2">
        <button onClick={() => onShow(`${ch.bookName} ${ch.chapter - 1}:1`)} disabled={ch.chapter <= 1} className={side}>
          ‹ cap.
        </button>
        <h2 className="truncate text-base font-bold">
          {ch.bookName} {ch.chapter}
        </h2>
        <button onClick={() => onShow(`${ch.bookName} ${ch.chapter + 1}:1`)} disabled={ch.chapter >= ch.chapters} className={side}>
          cap. ›
        </button>
      </div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(3rem,1fr))] gap-1.5">
        {Array.from({ length: ch.verses }, (_, i) => i + 1).map((n) => {
          const on = Boolean(snapshot.current) && ch.from != null && ch.to != null && n >= ch.from && n <= ch.to;
          return (
            <button key={n} onClick={() => onShow(`${ch.bookName} ${ch.chapter}:${n}`)} aria-pressed={on} className={clsx("h-11 rounded-xl text-base font-bold tabular-nums", on ? "bg-[#03acdb] text-white" : key)}>
              {n}
            </button>
          );
        })}
      </div>
    </section>
  );
}

function Today({ snapshot, send }: { snapshot: RemoteSnapshot | null; send: (cmd: RemoteCommand, label?: string) => void }) {
  if (!snapshot?.today.length) return <p className="text-sm text-slate-400">Las citas que peguen en la página de Versículos de la PC aparecen aquí.</p>;
  return (
    <ul className="space-y-2">
      {snapshot.today.map((s, i) => {
        const on = snapshot.current?.id === s.id;
        return (
          <li key={s.id}>
            <button onClick={() => send({ type: "today", id: s.id, index: i }, s.label || "Título")} aria-pressed={on} className={clsx("w-full rounded-2xl px-3.5 py-2.5 text-left", on ? "bg-emerald-500/15 ring-2 ring-emerald-400/60" : key)}>
              <span className="block text-xs font-bold text-[#5cc8ec]">
                {String(i + 1).padStart(2, "0")} · {s.label || "Título"}
                {on ? " · en pantalla" : ""}
              </span>
              <span className="line-clamp-2 text-sm text-slate-200">{s.text}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function Backgrounds({ snapshot, send }: { snapshot: RemoteSnapshot | null; send: (cmd: RemoteCommand, label?: string) => void }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {[{ id: null as string | null, name: "Sin fondo" }, ...(snapshot?.backgrounds ?? [])].map((b) => {
        const on = (snapshot?.background ?? null) === b.id;
        return (
          <button key={b.id ?? "none"} onClick={() => send({ type: "background", id: b.id }, b.name)} aria-pressed={on} className={clsx("min-h-12 truncate rounded-xl px-3 text-sm font-semibold", on ? "bg-[#1178bc] text-white" : key)}>
            {b.name}
          </button>
        );
      })}
    </div>
  );
}
