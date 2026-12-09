import { useCallback, useEffect, useRef, useState } from "react";
import { loadRemoteOn, loadRoom, newRoom, saveRemoteOn, saveRoom, type RemoteCommand, type RemoteSnapshot } from "../lib/remote";
import type { HostIn, HostOut } from "../lib/remoteHost.worker";

export interface RemoteHostStatus {
  /** null = aún no se sabe; false = el relevo no responde. */
  ok: boolean | null;
  /** Dónde guarda el relevo: "vercel", "upstash", "memoria"… */
  store?: string;
  /** Se dejó de preguntar tras horas sin órdenes. */
  paused?: boolean;
}

/**
 * Lado PC del control remoto: con `on`, recoge las órdenes del celular y las
 * pasa a `onCommand`, y publica `snapshot` (lo que hay en pantalla) para el celular.
 */
export function useRemoteHost(snapshot: RemoteSnapshot, onCommand: (cmd: RemoteCommand) => void) {
  const [on, setOnState] = useState(loadRemoteOn);
  const [room, setRoom] = useState(loadRoom);
  const [status, setStatus] = useState<RemoteHostStatus>({ ok: null });
  const [phone, setPhone] = useState<{ at: number; device?: string } | null>(null);
  const worker = useRef<Worker | null>(null);
  const cmdRef = useRef(onCommand);
  cmdRef.current = onCommand;
  const snapRef = useRef(snapshot);
  snapRef.current = snapshot;

  const send = (m: HostIn) => worker.current?.postMessage(m);

  useEffect(() => {
    if (!on) return;
    const w = new Worker(new URL("../lib/remoteHost.worker.ts", import.meta.url), { type: "module" });
    worker.current = w;
    w.onmessage = (e: MessageEvent<HostOut>) => {
      const m = e.data;
      if (m.type === "cmd") {
        setPhone((p) => ({ at: Date.now(), device: m.cmd.type === "hello" ? m.cmd.device : p?.device }));
        if (m.cmd.type !== "hello") cmdRef.current(m.cmd);
      } else {
        setStatus({ ok: m.ok, store: m.store, paused: m.paused });
      }
    };
    w.postMessage({ type: "snapshot", snapshot: snapRef.current } satisfies HostIn);
    w.postMessage({ type: "start", room } satisfies HostIn);
    return () => {
      w.terminate();
      worker.current = null;
      setStatus({ ok: null });
    };
  }, [on, room]);

  useEffect(() => {
    send({ type: "snapshot", snapshot });
  }, [snapshot]);

  const setOn = useCallback((next: boolean) => {
    saveRemoteOn(next);
    setOnState(next);
    if (!next) setPhone(null);
  }, []);

  /** Tras la pausa por inactividad, vuelve a escuchar. */
  const resume = useCallback(() => {
    setStatus({ ok: null });
    worker.current?.postMessage({ type: "start", room } satisfies HostIn);
  }, [room]);

  /** Código nuevo: los celulares emparejados dejan de controlar hasta escanear el QR nuevo. */
  const rotate = useCallback(() => {
    const next = newRoom();
    saveRoom(next);
    setRoom(next);
    setPhone(null);
  }, []);

  return { on, setOn, room, status, phone, resume, rotate };
}
