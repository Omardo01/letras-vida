import { useCallback, useEffect, useRef, useState } from "react";
import { isIOS } from "../lib/install";
import { remoteApi, type Pairing, type RemoteCommand, type RemoteSnapshot, type WatchResponse } from "../lib/remote";

/** Si la PC no publica en este tiempo (publica cada 30 s aunque no cambie nada), se da por apagada. */
const PC_STALE = 75_000;

/** Nombre corto del aparato para que el operador vea qué celular está conectado. */
function deviceName(): string {
  if (/iPhone/.test(navigator.userAgent)) return "iPhone";
  if (isIOS()) return "iPhone o iPad";
  if (/Android/.test(navigator.userAgent)) return "Android";
  return "navegador";
}

const clientId = Math.random().toString(36).slice(2, 8);

export interface RemoteStatus {
  tone: "ok" | "warn" | "bad" | "wait";
  text: string;
}

function statusOf(view: WatchResponse | null, netError: boolean): RemoteStatus {
  const snap = view?.snapshot;
  if (netError) return { tone: "bad", text: "Sin conexión a internet" };
  if (!view) return { tone: "wait", text: "Conectando…" };
  if (!snap) return { tone: "warn", text: "Esperando a la PC: activa «Celular» en el control" };
  if (!view.at || view.now - view.at >= PC_STALE) return { tone: "warn", text: "La PC no responde (¿cerraron el control?)" };
  return { tone: "ok", text: `Conectado · ${snap.screens ? `${snap.screens} ${snap.screens === 1 ? "pantalla" : "pantallas"}` : "pantallas apagadas"} · ${snap.version}` };
}

/**
 * Lado celular: lee lo que hay en pantalla y, si el código es de control,
 * manda órdenes. Con un código de «solo ver», `send` no hace nada.
 */
export function useRemoteClient(pairing: Pairing | null) {
  const room = pairing?.kind === "control" ? pairing.room : null;
  const viewer = pairing?.kind === "view" ? pairing.viewer : null;
  const [view, setView] = useState<WatchResponse | null>(null);
  const [netError, setNetError] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);
  const outbox = useRef<{ id: string; cmd: RemoteCommand; t: number }[]>([]);
  const seq = useRef(0);
  const fastUntil = useRef(0);
  const kickRef = useRef<() => void>(() => {});
  const flashTimer = useRef<number | undefined>(undefined);

  // Se pregunta seguido justo después de una orden y más despacio el resto del tiempo.
  useEffect(() => {
    if (!room && !viewer) return;
    let stop = false;
    let timer: number | undefined;
    let last: { json: string; snapshot: RemoteSnapshot | null } | null = null;
    const tick = async () => {
      timer = undefined;
      if (document.hidden) return; // al volver a la pantalla se reanuda
      try {
        const r = await remoteApi<WatchResponse>(room ? { op: "watch", room } : { op: "watch", viewer: viewer! });
        if (stop) return;
        // Misma foto = mismo objeto: las pantallas en miniatura no se vuelven a dibujar.
        const json = JSON.stringify(r.snapshot);
        last = last?.json === json ? last : { json, snapshot: r.snapshot };
        setView({ ...r, snapshot: last.snapshot });
        setNetError(false);
      } catch {
        if (!stop) setNetError(true);
      }
      if (!stop && !timer) timer = window.setTimeout(tick, Date.now() < fastUntil.current ? 300 : 1200);
    };
    const kick = (delay = 0) => {
      if (stop) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(tick, delay);
    };
    kickRef.current = () => kick(250);
    const onVisible = () => !document.hidden && kick();
    document.addEventListener("visibilitychange", onVisible);
    kick();
    return () => {
      stop = true;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      outbox.current = [];
      setView(null);
      setNetError(false);
    };
  }, [room, viewer]);

  const send = useCallback(
    async (cmd: RemoteCommand, label?: string) => {
      if (!room) return;
      const now = Date.now();
      // Se reenvían las órdenes de los últimos segundos: si una se perdió en el camino, entra con esta.
      outbox.current = [...outbox.current.filter((o) => now - o.t < 20_000), { id: `${clientId}.${now.toString(36)}.${seq.current++}`, cmd, t: now }].slice(-5);
      if (label) {
        navigator.vibrate?.(12);
        setFlash(label);
        window.clearTimeout(flashTimer.current);
        flashTimer.current = window.setTimeout(() => setFlash(null), 1400);
      }
      const body = { op: "send" as const, room, cmds: outbox.current.map(({ id, cmd }) => ({ id, cmd })) };
      try {
        await remoteApi(body).catch(async () => {
          await new Promise((r) => window.setTimeout(r, 700));
          await remoteApi(body);
        });
        setNetError(false);
      } catch {
        setNetError(true);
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

  return { snapshot: view?.snapshot ?? null, status: statusOf(view, netError), send, flash };
}

/** Pantalla siempre encendida mientras `on` (si el navegador lo permite). */
export function useWakeLock(on: boolean) {
  useEffect(() => {
    if (!on) return;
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
  }, [on]);
}
