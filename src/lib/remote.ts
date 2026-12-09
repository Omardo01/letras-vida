import type { RemoteRequest } from "../../api/_remote";

export { viewerCode } from "../../api/_remote";
export type { PollResponse, QueuedCommand, RemoteCommand, RemoteSnapshot, RemoteStage, WatchResponse } from "../../api/_remote";

export const REMOTE_PATH = "/remoto";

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

/**
 * Qué abre un QR: el control completo, o solo ver las teles (`part` = una de
 * las unidas, empezando en 1; null = la imagen completa).
 */
export type Pairing = { kind: "control"; room: string } | { kind: "view"; viewer: string; part: number | null };

export const pairingHash = (p: Pairing) => (p.kind === "control" ? p.room : `ver.${p.viewer}.${p.part ?? "todo"}`);

/** Enlace que va en el QR. El código va después de # para que no viaje en ninguna petición. */
export const remoteLink = (p: Pairing) => `${window.location.origin}${REMOTE_PATH}#${pairingHash(p)}`;

export function parsePairingHash(hash: string): Pairing | null {
  const h = hash.replace(/^#/, "");
  if (validRoom(h)) return { kind: "control", room: h };
  const m = /^ver\.([A-Za-z0-9_-]{20,64})\.(todo|[1-8])$/.exec(h);
  return m ? { kind: "view", viewer: m[1], part: m[2] === "todo" ? null : Number(m[2]) } : null;
}

/** Lo leído de un QR: el emparejamiento, o por qué no sirve. */
export function parseScanned(text: string, origin: string): { pairing: Pairing } | { error: string } {
  let url: URL;
  try {
    url = new URL(text.trim());
  } catch {
    return { error: "Ese código no es del control en vivo." };
  }
  const pairing = url.pathname.replace(/\/$/, "") === REMOTE_PATH ? parsePairingHash(url.hash) : null;
  if (!pairing) return { error: "Ese código no es del control en vivo." };
  if (url.origin !== origin) return { error: `Ese código es de otra dirección (${url.host}). Abre el control de la PC en ${new URL(origin).host}.` };
  return { pairing };
}

const PAIRING_KEY = "letrasvida.remote.pairing";
const OLD_ROOM_KEY = "letrasvida.remote.last-room";

/** Con qué está emparejado este celular: lo que trae el enlace o lo último que escaneó. */
export function loadPairing(): Pairing | null {
  const fromLink = parsePairingHash(window.location.hash);
  if (fromLink) {
    savePairing(fromLink);
    return fromLink;
  }
  try {
    return parsePairingHash(localStorage.getItem(PAIRING_KEY) ?? localStorage.getItem(OLD_ROOM_KEY) ?? "");
  } catch {
    return null;
  }
}

export function savePairing(p: Pairing | null) {
  try {
    localStorage.removeItem(OLD_ROOM_KEY);
    if (p) localStorage.setItem(PAIRING_KEY, pairingHash(p));
    else localStorage.removeItem(PAIRING_KEY);
  } catch {
    /* ignore */
  }
}

/** Nombre de una de las teles unidas. */
export const teleName = (part: number, of: number) => (of === 2 ? (part === 1 ? "Tele izquierda" : "Tele derecha") : `Tele ${part}`);

export const isLocalHost = () => /^(localhost|127\.0\.0\.1|\[::1\])$/.test(window.location.hostname);

export async function remoteApi<T>(req: RemoteRequest, signal?: AbortSignal): Promise<T> {
  const res = await fetch("/api/remote", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(req), cache: "no-store", signal });
  if (!res.ok) throw new Error(`relevo ${res.status}`);
  return (await res.json()) as T;
}
