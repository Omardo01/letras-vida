import { useCallback, useEffect, useRef, useState } from "react";
import clsx from "clsx";
import { IDLE_ICONS, IDLE_OPTIONS } from "./lib/live";
import { remoteApi, roomFromLocation, validRoom, type RemoteCommand, type WatchResponse } from "./lib/remote";

const LAST_ROOM_KEY = "letrasvida.remote.last-room";
/** Si la PC no publica en este tiempo (publica cada 30 s aunque no cambie nada), se da por apagada. */
const PC_STALE = 75_000;

function initialRoom(): string | null {
  const fromLink = roomFromLocation();
  try {
    if (fromLink) localStorage.setItem(LAST_ROOM_KEY, fromLink);
    const saved = localStorage.getItem(LAST_ROOM_KEY);
    return fromLink ?? (validRoom(saved) ? saved : null);
  } catch {
    return fromLink;
  }
}

/** Nombre corto del aparato para que el operador vea qué celular está conectado. */
function deviceName(): string {
  const ua = navigator.userAgent;
  if (/iPhone/.test(ua)) return "iPhone";
  if (/iPad/.test(ua)) return "iPad";
  if (/Android/.test(ua)) return "Android";
  return "navegador";
}

const clientId = Math.random().toString(36).slice(2, 8);

/**
 * /remoto — control en vivo desde el celular. Se abre con el QR del control
 * de la PC; manda órdenes al buzón del servidor y muestra lo que la PC dice
 * que hay en pantalla.
 */
export function RemotePage() {
  const [room] = useState(initialRoom);
  const [view, setView] = useState<WatchResponse | null>(null);
  const [netError, setNetError] = useState(false);
  const [ref, setRef] = useState("");
  const [flash, setFlash] = useState<string | null>(null);
  const [tab, setTab] = useState<"citas" | "fondos">("citas");
  const outbox = useRef<{ id: string; cmd: RemoteCommand; t: number }[]>([]);
  const seq = useRef(0);
  const fastUntil = useRef(0);
  const kickRef = useRef<() => void>(() => {});
  const flashTimer = useRef<number | null>(null);

  // Lo que hay en pantalla: se pregunta seguido justo después de una orden y más despacio el resto del tiempo.
  useEffect(() => {
    if (!room) return;
    let stop = false;
    let timer: number | null = null;
    const tick = async () => {
      timer = null;
      if (document.hidden) return; // al volver a la pantalla se reanuda
      try {
        const r = await remoteApi<WatchResponse>({ op: "watch", room });
        if (stop) return;
        setView(r);
        setNetError(false);
      } catch {
        if (!stop) setNetError(true);
      }
      if (!stop && !timer) timer = window.setTimeout(tick, Date.now() < fastUntil.current ? 300 : 1200);
    };
    const kick = (delay = 0) => {
      if (stop) return;
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(tick, delay);
    };
    kickRef.current = () => kick(250);
    const onVisible = () => !document.hidden && kick();
    document.addEventListener("visibilitychange", onVisible);
    kick();
    return () => {
      stop = true;
      if (timer) window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [room]);

  const send = useCallback(
    async (cmd: RemoteCommand, label?: string) => {
      if (!room) return;
      const now = Date.now();
      const item = { id: `${clientId}.${now.toString(36)}.${seq.current++}`, cmd, t: now };
      // Se reenvían las órdenes de los últimos segundos: si una se perdió en el camino, entra con esta.
      outbox.current = [...outbox.current.filter((o) => now - o.t < 20_000), item].slice(-5);
      navigator.vibrate?.(12);
      if (label) {
        setFlash(label);
        if (flashTimer.current) window.clearTimeout(flashTimer.current);
        flashTimer.current = window.setTimeout(() => setFlash(null), 1400);
      }
      const body = { op: "send" as const, room, cmds: outbox.current.map(({ id, cmd }) => ({ id, cmd })) };
      try {
        await remoteApi(body);
        setNetError(false);
      } catch {
        try {
          await new Promise((r) => window.setTimeout(r, 700));
          await remoteApi(body);
          setNetError(false);
        } catch {
          setNetError(true);
        }
      }
      fastUntil.current = Date.now() + 3000;
      kickRef.current();
    },
    [room],
  );

  // Saludo al abrir (y al volver a la pantalla): la PC lo ve conectado y pregunta más seguido.
  useEffect(() => {
    if (!room) return;
    const hello = () => !document.hidden && send({ type: "hello", device: deviceName() });
    hello();
    document.addEventListener("visibilitychange", hello);
    return () => document.removeEventListener("visibilitychange", hello);
  }, [room, send]);

  // Pantalla siempre encendida mientras el control esté abierto (si el navegador lo permite).
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    const request = async () => {
      try {
        if (!document.hidden) lock = (await navigator.wakeLock?.request("screen")) ?? null;
      } catch {
        /* sin permiso o sin batería suficiente */
      }
    };
    request();
    document.addEventListener("visibilitychange", request);
    return () => {
      document.removeEventListener("visibilitychange", request);
      lock?.release().catch(() => {});
    };
  }, []);

  if (!room) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-[#0b1220] p-6 text-center text-slate-100">
        <div className="max-w-sm space-y-3">
          <div className="text-5xl">📱</div>
          <h1 className="text-xl font-bold">Control remoto</h1>
          <p className="text-slate-300">En la PC abre el <b>Control en vivo</b>, toca <b>📱 Celular</b> y escanea el código QR con la cámara de este teléfono.</p>
        </div>
      </main>
    );
  }

  const snap = view?.snapshot ?? null;
  const pcAlive = Boolean(view?.at && view.now - view.at < PC_STALE);
  const status = netError
    ? { dot: "bg-red-500", text: "Sin conexión a internet" }
    : !view
      ? { dot: "bg-slate-500", text: "Conectando…" }
      : !snap
        ? { dot: "bg-amber-400", text: "Esperando a la PC: activa «📱 Celular» en el control" }
        : !pcAlive
          ? { dot: "bg-amber-400", text: "La PC no responde (¿cerraron el control?)" }
          : { dot: "bg-emerald-400", text: `Conectado · ${snap.screens ? `${snap.screens} ${snap.screens === 1 ? "pantalla" : "pantallas"}` : "pantallas apagadas"} · ${snap.version}` };

  const idleOption = IDLE_OPTIONS.find((o) => o.mode === snap?.idle);
  const showRef = (r: string) => {
    const t = r.trim();
    if (!t) return;
    send({ type: "show", ref: t }, t);
    (document.activeElement as HTMLElement | null)?.blur();
  };
  const ch = snap?.chapter ?? null;

  return (
    <main className="min-h-dvh bg-[#0b1220] pb-[calc(6.5rem+env(safe-area-inset-bottom))] text-slate-100 [color-scheme:dark]">
      <header className="sticky top-0 z-10 border-b border-white/10 bg-[#0b1220]/95 px-4 pb-3 pt-[calc(0.75rem+env(safe-area-inset-top))] backdrop-blur">
        <div className="flex items-center gap-2 text-xs text-slate-300">
          <span className={clsx("h-2.5 w-2.5 shrink-0 rounded-full", status.dot)} />
          <span className="truncate">{status.text}</span>
        </div>
        <div className="mt-2 rounded-2xl bg-white/5 p-3 ring-1 ring-white/10">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">En pantalla</div>
          {snap?.current ? (
            <>
              {snap.current.label && <div className="mt-1 inline-block rounded-full bg-[#03acdb] px-3 py-0.5 text-sm font-bold text-white">{snap.current.label}</div>}
              <p className="mt-1.5 line-clamp-3 text-[15px] leading-snug text-slate-100">{snap.current.text}</p>
            </>
          ) : (
            <p className="mt-1 text-lg font-semibold">{idleOption ? `${IDLE_ICONS[idleOption.mode]} ${idleOption.label}` : "—"}</p>
          )}
        </div>
      </header>

      <div className="space-y-5 px-4 pt-4">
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
            placeholder="Cita: Juan 3:16"
            enterKeyHint="go"
            autoComplete="off"
            autoCorrect="off"
            className="min-w-0 flex-1 rounded-2xl border border-white/15 bg-white/10 px-4 py-3 text-lg font-semibold text-white placeholder:text-slate-400 focus:border-[#03acdb] focus:outline-none"
          />
          <button type="submit" disabled={!ref.trim()} className="rounded-2xl bg-[#1178bc] px-5 text-base font-bold text-white active:brightness-125 disabled:opacity-40">
            Mostrar
          </button>
        </form>

        {ch && (
          <section>
            <div className="mb-2 flex items-center justify-between gap-2">
              <button
                onClick={() => ch.chapter > 1 && showRef(`${ch.bookName} ${ch.chapter - 1}:1`)}
                disabled={ch.chapter <= 1}
                className="rounded-xl border border-white/15 px-3 py-2 text-sm font-semibold active:bg-white/10 disabled:opacity-30"
              >
                ‹ cap.
              </button>
              <h2 className="text-base font-bold">
                {ch.bookName} {ch.chapter}
              </h2>
              <button
                onClick={() => ch.chapter < ch.chapters && showRef(`${ch.bookName} ${ch.chapter + 1}:1`)}
                disabled={ch.chapter >= ch.chapters}
                className="rounded-xl border border-white/15 px-3 py-2 text-sm font-semibold active:bg-white/10 disabled:opacity-30"
              >
                cap. ›
              </button>
            </div>
            <div className="grid grid-cols-6 gap-1.5">
              {Array.from({ length: ch.verses }, (_, i) => i + 1).map((n) => {
                const on = ch.from != null && ch.to != null && n >= ch.from && n <= ch.to && Boolean(snap?.current);
                return (
                  <button
                    key={n}
                    onClick={() => showRef(`${ch.bookName} ${ch.chapter}:${n}`)}
                    className={clsx("h-11 rounded-xl text-base font-bold tabular-nums", on ? "bg-[#03acdb] text-white" : "bg-white/8 ring-1 ring-white/10 active:bg-white/20")}
                  >
                    {n}
                  </button>
                );
              })}
            </div>
          </section>
        )}

        <section>
          <h2 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">Sin versículo</h2>
          <div className="grid grid-cols-3 gap-2">
            {IDLE_OPTIONS.map((o) => {
              const on = !snap?.current && snap?.idle === o.mode;
              return (
                <button
                  key={o.mode}
                  onClick={() => send({ type: "idle", mode: o.mode }, o.label)}
                  className={clsx("flex min-h-16 flex-col items-center justify-center gap-0.5 rounded-2xl px-1 py-2 text-center text-xs font-semibold leading-tight", on ? "bg-emerald-500/20 text-emerald-300 ring-2 ring-emerald-400/60" : "bg-white/8 ring-1 ring-white/10 active:bg-white/20")}
                >
                  <span className="text-xl leading-none">{IDLE_ICONS[o.mode]}</span>
                  {o.label}
                </button>
              );
            })}
          </div>
        </section>

        <section>
          <div className="mb-2 flex gap-1 rounded-xl bg-white/5 p-1 text-sm">
            {(["citas", "fondos"] as const).map((t) => (
              <button key={t} onClick={() => setTab(t)} className={clsx("flex-1 rounded-lg py-1.5 font-semibold", tab === t ? "bg-[#1178bc] text-white" : "text-slate-300")}>
                {t === "citas" ? "Citas de hoy" : "Fondos"}
              </button>
            ))}
          </div>
          {tab === "citas" ? (
            snap?.today.length ? (
              <ul className="space-y-2">
                {snap.today.map((s, i) => {
                  const on = snap.current?.id === s.id;
                  return (
                    <li key={s.id}>
                      <button
                        onClick={() => send({ type: "today", id: s.id, index: i }, s.label || "Título")}
                        className={clsx("w-full rounded-2xl px-3.5 py-2.5 text-left", on ? "bg-emerald-500/15 ring-2 ring-emerald-400/60" : "bg-white/8 ring-1 ring-white/10 active:bg-white/20")}
                      >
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
            ) : (
              <p className="text-sm text-slate-400">Las citas que peguen en la página de Versículos de la PC aparecen aquí.</p>
            )
          ) : (
            <div className="grid grid-cols-2 gap-2">
              {[{ id: null as string | null, name: "Sin fondo" }, ...(snap?.backgrounds ?? [])].map((b) => {
                const on = (snap?.background ?? null) === b.id;
                return (
                  <button
                    key={b.id ?? "none"}
                    onClick={() => send({ type: "background", id: b.id }, b.name)}
                    className={clsx("truncate rounded-xl px-3 py-3 text-sm font-semibold", on ? "bg-[#1178bc] text-white" : "bg-white/8 ring-1 ring-white/10 active:bg-white/20")}
                  >
                    {on ? "● " : ""}
                    {b.name}
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {flash && (
        <div className="pointer-events-none fixed inset-x-0 bottom-[calc(6.5rem+env(safe-area-inset-bottom))] flex justify-center">
          <div className="rounded-full bg-black/80 px-4 py-1.5 text-sm font-semibold text-white ring-1 ring-white/20">Enviado: {flash}</div>
        </div>
      )}

      <nav className="fixed inset-x-0 bottom-0 z-10 grid grid-cols-[1fr_auto_1fr] gap-2 border-t border-white/10 bg-[#0b1220]/95 px-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 backdrop-blur">
        <button onClick={() => send({ type: "step", delta: -1 }, "anterior")} className="h-16 rounded-2xl bg-white/10 text-lg font-bold active:bg-white/25">
          ‹ Anterior
        </button>
        <button onClick={() => send({ type: "clear" }, "limpiar")} className="h-16 rounded-2xl px-4 text-sm font-bold text-red-300 ring-1 ring-red-400/40 active:bg-red-500/20">
          Limpiar
        </button>
        <button onClick={() => send({ type: "step", delta: 1 }, "siguiente")} className="h-16 rounded-2xl bg-[#1178bc] text-lg font-bold text-white active:brightness-125">
          Siguiente ›
        </button>
      </nav>
    </main>
  );
}
