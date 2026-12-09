import { getCache } from "@vercel/functions";
import { handleRemote, type RemoteStore } from "./_remote.js";

/**
 * Buzón del control remoto. Por defecto usa el Runtime Cache de Vercel (viene
 * en todos los planes, sin configurar nada). Si el proyecto tiene conectado
 * Upstash Redis (Marketplace de Vercel), usa ese, que es más durable.
 */
function upstashStore(): RemoteStore | null {
  const url = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  const call = async (command: (string | number)[]) => {
    const res = await fetch(url, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(command) });
    if (!res.ok) throw new Error(`Upstash respondió ${res.status}`);
    return ((await res.json()) as { result: unknown }).result;
  };
  return {
    name: "upstash",
    async get(key) {
      const v = await call(["GET", key]);
      return typeof v === "string" ? JSON.parse(v) : null;
    },
    async set(key, value, ttl) {
      await call(["SET", key, JSON.stringify(value), "EX", ttl]);
    },
  };
}

function runtimeCacheStore(): RemoteStore {
  // Claves tal cual (ya validadas y con un código de 128 bits): el hash por defecto es de 32 bits.
  const cache = getCache({ namespace: "letrasvida", keyHashFunction: (k) => k });
  // Sin las variables del Runtime Cache, getCache() cae a memoria del proceso: se reporta para que el control avise.
  const shared = Boolean(process.env.RUNTIME_CACHE_ENDPOINT) || Boolean(process.env.VERCEL);
  return {
    name: shared ? "vercel" : "memoria",
    get: (key) => cache.get(key),
    set: (key, value, ttl) => cache.set(key, value, { ttl, name: key.endsWith(":in") ? "remote-inbox" : "remote-snapshot" }),
  };
}

let store: RemoteStore | null = null;
const getStore = () => (store ??= upstashStore() ?? runtimeCacheStore());

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });

export async function POST(request: Request): Promise<Response> {
  const text = await request.text();
  if (text.length > 200_000) return json(413, { error: "demasiado grande" });
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return json(400, { error: "JSON inválido" });
  }
  try {
    const r = await handleRemote(body, getStore());
    return json(r.status, r.body);
  } catch (e) {
    console.error("remote:", e);
    return json(502, { error: "el almacén no respondió" });
  }
}
