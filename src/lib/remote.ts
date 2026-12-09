import type { RemoteRequest } from "../../api/_remote";

export type { PollResponse, QueuedCommand, RemoteCommand, RemoteSnapshot, WatchResponse } from "../../api/_remote";

export const REMOTE_PATH = "/remoto";
export const isRemotePage = () => window.location.pathname.replace(/\/$/, "") === REMOTE_PATH;

const ROOM_KEY = "letrasvida.remote.room";
const ON_KEY = "letrasvida.remote.on";

/** Código de sala: 16 bytes aleatorios en base64url (22 caracteres). */
export function newRoom(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export const validRoom = (room: string | null | undefined): room is string => Boolean(room && /^[A-Za-z0-9_-]{20,64}$/.test(room));

/** La sala de esta PC: la misma cada domingo, para que el celular ya emparejado siga funcionando. */
export function loadRoom(): string {
  try {
    const saved = localStorage.getItem(ROOM_KEY);
    if (validRoom(saved)) return saved;
    const room = newRoom();
    localStorage.setItem(ROOM_KEY, room);
    return room;
  } catch {
    return newRoom();
  }
}

export function saveRoom(room: string) {
  try {
    localStorage.setItem(ROOM_KEY, room);
  } catch {
    /* ignore */
  }
}

export function loadRemoteOn(): boolean {
  try {
    return localStorage.getItem(ON_KEY) === "1";
  } catch {
    return false;
  }
}

export function saveRemoteOn(on: boolean) {
  try {
    localStorage.setItem(ON_KEY, on ? "1" : "0");
  } catch {
    /* ignore */
  }
}

/** Enlace que va en el QR. El código va después de # para que no viaje en ninguna petición. */
export const remoteLink = (room: string) => `${window.location.origin}${REMOTE_PATH}#${room}`;

/** La sala que trae el enlace del QR (o la última usada en este celular). */
export function roomFromLocation(): string | null {
  const hash = window.location.hash.replace(/^#/, "");
  return validRoom(hash) ? hash : null;
}

export const isLocalHost = () => /^(localhost|127\.0\.0\.1|\[::1\])$/.test(window.location.hostname);

export async function remoteApi<T>(req: RemoteRequest, signal?: AbortSignal): Promise<T> {
  const res = await fetch("/api/remote", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(req), cache: "no-store", signal });
  if (!res.ok) throw new Error(`relevo ${res.status}`);
  return (await res.json()) as T;
}
