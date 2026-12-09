/*
 * Lado PC del control remoto, en un worker: recoge las órdenes del celular y
 * publica lo que hay en pantalla. Va en un worker porque Chrome frena mucho
 * los temporizadores de una pestaña oculta (p. ej. el control tapado por
 * ProPresenter) y aquí no.
 */
import { remoteApi, type PollResponse, type RemoteSnapshot } from "./remote";

export type HostIn = { type: "start"; room: string } | { type: "stop" } | { type: "snapshot"; snapshot: RemoteSnapshot };
export type HostOut =
  | { type: "cmd"; cmd: PollResponse["cmds"][number]["cmd"]; at: number }
  | { type: "status"; ok: boolean; store?: string; paused?: boolean };

/** Con actividad del celular reciente se pregunta seguido; si no, más despacio (cuida la cuota del Runtime Cache). */
const HOT_MS = 450;
const COLD_MS = 1500;
const HOT_FOR = 5 * 60 * 1000;
/** Sin órdenes ni cambios en pantalla en este tiempo se deja de preguntar (p. ej. el control quedó abierto toda la semana). */
const PAUSE_AFTER = 3 * 60 * 60 * 1000;
const HEARTBEAT = 30 * 1000;

const post = (m: HostOut) => (self as unknown as { postMessage: (m: HostOut) => void }).postMessage(m);

let room: string | null = null;
let gen = 0;
let seen = new Set<string>();
let primed = false;
let lastActivity = 0;
/** Último cambio hecho en la PC: no acelera las consultas, pero evita la pausa (alguien puede estar solo viendo). */
let lastChange = 0;
let snapshot: RemoteSnapshot | null = null;
let published = "";
let lastPublish = 0;
let publishTimer: ReturnType<typeof setTimeout> | null = null;

async function publish() {
  publishTimer = null;
  if (!room || !snapshot) return;
  const body = JSON.stringify(snapshot);
  published = body;
  lastPublish = Date.now();
  try {
    await remoteApi({ op: "publish", room, snapshot });
  } catch {
    published = ""; // se reintenta en la próxima vuelta
  }
}

function schedulePublish(delay: number) {
  if (publishTimer) clearTimeout(publishTimer);
  publishTimer = setTimeout(publish, delay);
}

async function loop(g: number) {
  if (g !== gen || !room) return;
  let ok = true;
  try {
    const r = await remoteApi<PollResponse>({ op: "poll", room });
    if (g !== gen) return;
    for (const q of r.cmds) {
      if (seen.has(q.id)) continue;
      seen.add(q.id);
      // Al arrancar, lo que ya estaba en el buzón es viejo: no se ejecuta.
      if (!primed && q.at < r.now - 6000) continue;
      lastActivity = Date.now();
      post({ type: "cmd", cmd: q.cmd, at: q.at });
    }
    if (seen.size > 400) seen = new Set(r.cmds.map((q) => q.id));
    primed = true;
    post({ type: "status", ok: true, store: r.store });
  } catch {
    ok = false;
    post({ type: "status", ok: false });
  }
  if (g !== gen) return;
  if (Date.now() - lastPublish > HEARTBEAT || (snapshot && JSON.stringify(snapshot) !== published)) schedulePublish(0);
  const idle = Date.now() - lastActivity;
  if (Math.min(idle, Date.now() - lastChange) > PAUSE_AFTER) {
    room = null;
    post({ type: "status", ok: true, paused: true });
    return;
  }
  setTimeout(() => loop(g), !ok ? 2500 : idle < HOT_FOR ? HOT_MS : COLD_MS);
}

self.onmessage = (e: MessageEvent<HostIn>) => {
  const m = e.data;
  if (m.type === "start") {
    room = m.room;
    gen++;
    seen = new Set();
    primed = false;
    lastActivity = Date.now();
    published = "";
    loop(gen);
  } else if (m.type === "stop") {
    room = null;
    gen++;
  } else if (m.type === "snapshot") {
    snapshot = m.snapshot;
    if (JSON.stringify(snapshot) !== published) {
      lastChange = Date.now();
      if (room) schedulePublish(120);
    }
  }
};
