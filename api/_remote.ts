/*
 * Relevo del control remoto (celular ↔ PC del control en vivo).
 *
 * Una página web no puede recibir conexiones, así que el celular y la PC se
 * encuentran en un buzón del servidor: el celular deja órdenes ("siguiente
 * versículo", "Juan 3:16"…) y la PC las recoge; la PC deja una foto de lo que
 * hay en pantalla y el celular la lee. Los dos solo preguntan cada poco, así
 * que funciona con el celular en el Wi-Fi de la iglesia o con datos.
 *
 * La sala es un código aleatorio (≥ 128 bits) que viaja en el QR: quien lo
 * tiene, controla. Los QR de «solo ver las teles» llevan otro código derivado
 * de ese en un solo sentido (viewerCode): sirve para leer lo que hay en
 * pantalla, no para mandar órdenes ni para deducir la sala. Este archivo no depende de Node ni del navegador: lo usan
 * la función de Vercel (api/remote.ts) y el servidor de desarrollo de Vite.
 */

export const REMOTE_IDLE_MODES = ["background", "logo", "logo-anim", "logo-xmas", "logo-black", "black"] as const;
export type RemoteIdleMode = (typeof REMOTE_IDLE_MODES)[number];

export type RemoteCommand =
  /** El celular se acaba de abrir (la PC lo muestra como conectado). */
  | { type: "hello"; device: string }
  /** Cita tecleada o versículo tocado: "Juan 3:16-18". */
  | { type: "show"; ref: string }
  | { type: "step"; delta: 1 | -1 }
  | { type: "clear" }
  | { type: "idle"; mode: RemoteIdleMode }
  /** Una de las citas de hoy (por id; el índice por si la lista se regeneró). */
  | { type: "today"; id: string; index: number }
  | { type: "background"; id: string | null };

/** Orden ya en el buzón: `at` lo pone el servidor. */
export interface QueuedCommand {
  id: string;
  at: number;
  cmd: RemoteCommand;
}

/** Con qué dibujar en el celular lo mismo que sale en las teles. */
export interface RemoteStage {
  slide: { id: string; kind: "verse" | "title"; label: string; text: string; fontSize?: number } | null;
  /** Diseño (ver src/lib/design.ts); un logo subido por el usuario no viaja: va null y `ownLogo`. */
  design: Record<string, unknown>;
  ownLogo: boolean;
  /** Cuántas teles unidas forman la imagen (1 = pantalla única o espejo) y proporción de cada una. */
  of: number;
  aspect: number;
}

/** Lo que la PC publica para que el celular sepa qué hay en pantalla y qué puede tocar. */
export interface RemoteSnapshot {
  current: { id: string; label: string; text: string } | null;
  idle: RemoteIdleMode;
  /** Capítulo del versículo en pantalla, para la cuadrícula de versículos. */
  chapter: { bookName: string; chapter: number; verses: number; chapters: number; from?: number; to?: number } | null;
  today: { id: string; label: string; text: string }[];
  backgrounds: { id: string; kind: "video" | "image"; name: string }[];
  background: string | null;
  /** Ventanas de salida encendidas. */
  screens: number;
  version: string;
  stage?: RemoteStage;
}

export type RemoteRequest =
  | { op: "send"; room: string; cmds: { id: string; cmd: RemoteCommand }[] }
  | { op: "poll"; room: string }
  | { op: "publish"; room: string; snapshot: RemoteSnapshot }
  /** El control lee con su sala; una vista de «solo ver», con su código de espectador. */
  | { op: "watch"; room: string }
  | { op: "watch"; viewer: string };

export interface PollResponse {
  cmds: QueuedCommand[];
  now: number;
  store: string;
}

export interface WatchResponse {
  snapshot: RemoteSnapshot | null;
  /** Cuándo la publicó la PC (hora del servidor); con `now` se sabe si la PC sigue viva. */
  at: number | null;
  now: number;
}

/** Almacén clave-valor con caducidad (Runtime Cache de Vercel, Upstash Redis o memoria). */
export interface RemoteStore {
  name: string;
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown, ttlSeconds: number): Promise<void>;
}

const ROOM = /^[A-Za-z0-9_-]{20,64}$/;
const ID = /^[A-Za-z0-9_.:-]{1,48}$/;
const INBOX_TTL = 60 * 60;
const SNAPSHOT_TTL = 12 * 60 * 60;
/** Las órdenes viejas no sirven: si la PC no las recogió en este tiempo, se descartan. */
const INBOX_MAX_AGE = 10 * 60 * 1000;
const INBOX_MAX = 40;
const SNAPSHOT_MAX_BYTES = 120_000;

const inboxKey = (room: string) => `remote:${room}:in`;
const snapshotKey = (viewer: string) => `remote:${viewer}:out`;

/** Código de espectador de una sala: SHA-256 recortado a 128 bits (de aquí no se puede volver a la sala). */
export async function viewerCode(room: string): Promise<string> {
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`letrasvida:ver:${room}`)));
  return btoa(String.fromCharCode(...hash.slice(0, 16))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function readSnapshot(viewer: string, store: RemoteStore, now: number): Promise<WatchResponse> {
  const v = await store.get(snapshotKey(viewer));
  return isObj(v) ? { snapshot: v.snapshot as RemoteSnapshot, at: v.at as number, now } : { snapshot: null, at: null, now };
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown, max: number) => typeof v === "string" && v.length <= max;

function validCommand(c: unknown): c is RemoteCommand {
  if (!isObj(c)) return false;
  switch (c.type) {
    case "hello":
      return str(c.device, 80);
    case "show":
      return str(c.ref, 120) && (c.ref as string).trim().length > 0;
    case "step":
      return c.delta === 1 || c.delta === -1;
    case "clear":
      return true;
    case "idle":
      return (REMOTE_IDLE_MODES as readonly unknown[]).includes(c.mode);
    case "today":
      return str(c.id, 64) && Number.isInteger(c.index) && (c.index as number) >= 0 && (c.index as number) < 500;
    case "background":
      return c.id === null || str(c.id, 64);
    default:
      return false;
  }
}

const bad = (message: string) => ({ status: 400, body: { error: message } });

export async function handleRemote(req: unknown, store: RemoteStore, now = Date.now()): Promise<{ status: number; body: unknown }> {
  if (isObj(req) && req.op === "watch" && req.room === undefined) {
    if (typeof req.viewer !== "string" || !ROOM.test(req.viewer)) return bad("código inválido");
    return { status: 200, body: await readSnapshot(req.viewer, store, now) };
  }
  if (!isObj(req) || typeof req.room !== "string" || !ROOM.test(req.room)) return bad("sala inválida");
  const room = req.room;

  switch (req.op) {
    case "send": {
      const cmds = req.cmds;
      if (!Array.isArray(cmds) || cmds.length === 0 || cmds.length > 10) return bad("órdenes inválidas");
      for (const c of cmds) if (!isObj(c) || typeof c.id !== "string" || !ID.test(c.id) || !validCommand(c.cmd)) return bad("orden inválida");
      // El celular reenvía sus últimas órdenes: si una lectura vieja del buzón perdió alguna, vuelve a entrar.
      const prev = await store.get(inboxKey(room));
      const inbox = (Array.isArray(prev) ? (prev as QueuedCommand[]) : []).filter((q) => now - q.at < INBOX_MAX_AGE);
      const have = new Set(inbox.map((q) => q.id));
      for (const c of cmds as { id: string; cmd: RemoteCommand }[]) {
        if (!have.has(c.id)) inbox.push({ id: c.id, at: now, cmd: c.cmd });
      }
      await store.set(inboxKey(room), inbox.slice(-INBOX_MAX), INBOX_TTL);
      return { status: 200, body: { ok: true, now } };
    }
    case "poll": {
      const v = await store.get(inboxKey(room));
      const body: PollResponse = { cmds: Array.isArray(v) ? (v as QueuedCommand[]) : [], now, store: store.name };
      return { status: 200, body };
    }
    case "publish": {
      if (!isObj(req.snapshot)) return bad("foto inválida");
      if (JSON.stringify(req.snapshot).length > SNAPSHOT_MAX_BYTES) return { status: 413, body: { error: "foto demasiado grande" } };
      await store.set(snapshotKey(await viewerCode(room)), { snapshot: req.snapshot, at: now }, SNAPSHOT_TTL);
      return { status: 200, body: { ok: true, now, store: store.name } };
    }
    case "watch":
      return { status: 200, body: await readSnapshot(await viewerCode(room), store, now) };
    default:
      return bad("operación desconocida");
  }
}

/** Para desarrollo local (y de respaldo): todo en memoria del proceso. */
export function memoryStore(name = "memoria"): RemoteStore {
  const map = new Map<string, { value: string; until: number }>();
  return {
    name,
    async get(key) {
      const e = map.get(key);
      if (!e || e.until < Date.now()) return null;
      return JSON.parse(e.value);
    },
    async set(key, value, ttl) {
      map.set(key, { value: JSON.stringify(value), until: Date.now() + ttl * 1000 });
    },
  };
}
