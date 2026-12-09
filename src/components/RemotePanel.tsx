import { useEffect, useMemo, useState } from "react";
import clsx from "clsx";
import { renderSVG } from "uqr";
import { isLocalHost, remoteLink } from "../lib/remote";
import type { useRemoteHost } from "../hooks/useRemoteHost";

type Remote = ReturnType<typeof useRemoteHost>;

/** Hace cuánto, en palabras cortas. */
function ago(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `hace ${s} s`;
  const m = Math.round(s / 60);
  return m < 60 ? `hace ${m} min` : `hace ${Math.round(m / 60)} h`;
}

/** Vuelve a pintar cada `ms` (para los «hace X s»). */
function useNow(ms: number) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), ms);
    return () => window.clearInterval(t);
  }, [ms]);
  return now;
}

/** Puntito del botón «Celular» en la cabecera: verde = un celular activo hace poco. */
function remoteDot(remote: Remote, now: number): string | null {
  if (!remote.on) return null;
  if (remote.status.ok === false) return "bg-bad";
  if (remote.status.paused) return "bg-muted";
  return remote.phone && now - remote.phone.at < 10 * 60 * 1000 ? "bg-good" : "bg-warn";
}

export function RemoteButton({ remote, open, onToggle }: { remote: Remote; open: boolean; onToggle: () => void }) {
  const now = useNow(10_000);
  const dot = remoteDot(remote, now);
  return (
    <button
      onClick={onToggle}
      className={clsx("flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-sm font-semibold", open ? "border-accent bg-blue-50 text-accent" : "border-line bg-panel hover:border-accent/60")}
      title="Controlar desde el celular escaneando un código QR"
    >
      <span aria-hidden>📱</span> Celular
      {dot && <span className={clsx("h-2 w-2 rounded-full", dot)} />}
    </button>
  );
}

/**
 * Emparejar el celular: QR con el enlace de esta PC, estado de la conexión y
 * opciones. El celular puede estar en el Wi-Fi o con datos; la PC necesita internet.
 */
export function RemotePanel({ remote, onClose }: { remote: Remote; onClose: () => void }) {
  const now = useNow(2000);
  const link = remoteLink(remote.room);
  const svg = useMemo(() => renderSVG(link, { border: 2, ecc: "M" }), [link]);
  const [copied, setCopied] = useState(false);
  const local = isLocalHost();
  const { status, phone } = remote;

  // Abrir el panel es querer usarlo: se activa solo.
  useEffect(() => {
    if (!remote.on) remote.setOn(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      /* sin permiso de portapapeles */
    }
  };

  let state: { tone: string; text: string };
  if (!remote.on) state = { tone: "text-muted", text: "Desactivado: el celular no puede controlar." };
  else if (status.paused) state = { tone: "text-muted", text: "En pausa: pasaron horas sin usar el celular." };
  else if (status.ok === false) state = { tone: "text-bad", text: "No hay conexión con el servidor. ¿Tiene internet esta PC?" };
  else if (status.ok === null) state = { tone: "text-muted", text: "Conectando…" };
  else if (phone && now - phone.at < 10 * 60 * 1000) state = { tone: "text-good", text: `Celular conectado${phone.device ? ` (${phone.device})` : ""} · última orden ${ago(now - phone.at)}` };
  else state = { tone: "text-warn", text: "Listo. Escanea el código con la cámara del celular." };

  return (
    <section className="mb-4 rounded-2xl border-2 border-accent/30 bg-panel p-4">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold uppercase tracking-wide text-accent">Control desde el celular</h2>
          <p className={clsx("mt-0.5 text-sm font-semibold", state.tone)}>{state.text}</p>
        </div>
        <button onClick={onClose} className="rounded-lg px-2 py-1 text-sm text-muted hover:text-ink" aria-label="Cerrar">
          ✕
        </button>
      </div>

      <div className="flex flex-wrap items-start gap-5">
        <div
          className={clsx("w-48 shrink-0 overflow-hidden rounded-xl border border-line bg-white p-1", !remote.on && "opacity-30")}
          // El SVG lo genera uqr a partir del enlace (solo módulos negros sobre blanco).
          dangerouslySetInnerHTML={{ __html: svg }}
        />
        <div className="min-w-0 flex-1 space-y-2.5 text-sm">
          <ol className="list-decimal space-y-1 pl-5 text-ink">
            <li>Abre la cámara del celular y apunta al código.</li>
            <li>Toca el enlace que aparece: se abre el control en el navegador.</li>
            <li>Listo: cambia versículos, limpia y pon el logo desde ahí. Puedes agregarlo a la pantalla de inicio.</li>
          </ol>
          <p className="text-xs text-muted">El celular puede estar en el Wi-Fi de la iglesia o con datos; esta PC necesita internet. El enlace sirve todos los domingos hasta que cambies el código.</p>
          <div className="flex items-center gap-2">
            <code className="min-w-0 flex-1 truncate rounded-lg border border-line bg-bg px-2 py-1 text-xs">{link}</code>
            <button onClick={copy} className="shrink-0 rounded-lg border border-line px-2.5 py-1 text-xs font-semibold hover:border-accent/60">
              {copied ? "Copiado ✓" : "Copiar"}
            </button>
          </div>
          {local && (
            <p className="rounded-lg border border-warn/40 bg-amber-50 px-2.5 py-1.5 text-xs text-warn">
              Estás en la versión de prueba (<b>{window.location.host}</b>): el celular no puede abrir ese enlace. Usa la página publicada para emparejarlo.
            </p>
          )}
          {!local && status.store === "memoria" && (
            <p className="rounded-lg border border-warn/40 bg-amber-50 px-2.5 py-1.5 text-xs text-warn">
              El servidor no tiene caché compartida: el celular podría no llegar a esta PC. Conecta Upstash Redis al proyecto en Vercel.
            </p>
          )}
          <div className="flex flex-wrap gap-2 pt-1">
            {remote.on ? (
              <button onClick={() => remote.setOn(false)} className="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold hover:border-bad/50 hover:text-bad">
                Desactivar
              </button>
            ) : (
              <button onClick={() => remote.setOn(true)} className="rounded-lg bg-accent px-3 py-1.5 text-xs font-bold text-white hover:brightness-110">
                Activar
              </button>
            )}
            {status.paused && (
              <button onClick={remote.resume} className="rounded-lg bg-accent px-3 py-1.5 text-xs font-bold text-white hover:brightness-110">
                Reanudar
              </button>
            )}
            <button
              onClick={() => window.confirm("¿Cambiar el código? Los celulares emparejados dejarán de funcionar hasta que escaneen el código nuevo.") && remote.rotate()}
              className="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold hover:border-accent/60"
            >
              Cambiar código
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
