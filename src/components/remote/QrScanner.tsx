import { useCallback, useEffect, useRef, useState } from "react";
import clsx from "clsx";
import { parseScanned, type Pairing } from "../../lib/remote";
import { createQrDecoder } from "../../lib/qrScan";
import { usePose } from "../../hooks/usePose";

const cameraError = (e: unknown): string => {
  const name = e instanceof DOMException ? e.name : "";
  if (name === "NotAllowedError") return "No hay permiso para usar la cámara. Actívalo en los ajustes del teléfono, o toma una foto del código.";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "No encontré una cámara en este aparato.";
  return "La cámara no abrió. Reinténtalo, o toma una foto del código.";
};

/**
 * Lector de QR a pantalla completa. La app instalada en un iPhone no comparte
 * datos con Safari, así que el código se escanea desde aquí dentro. Si la
 * cámara en vivo falla (en iOS pasa en apps instaladas), queda tomar una foto
 * del código o pegar el enlace.
 */
export function QrScanner({ onPaired, onClose }: { onPaired: (p: Pairing) => void; onClose: () => void }) {
  const pose = usePose();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<"abriendo" | "buscando" | "error">("abriendo");
  const [message, setMessage] = useState<string | null>(null);
  const [link, setLink] = useState("");
  const doneRef = useRef(false);

  /** true si el texto era un código nuestro. */
  const accept = useCallback(
    (text: string) => {
      if (doneRef.current) return true;
      const r = parseScanned(text, window.location.origin);
      if ("error" in r) {
        setMessage(r.error);
        return false;
      }
      doneRef.current = true;
      navigator.vibrate?.(40);
      onPaired(r.pairing);
      return true;
    },
    [onPaired],
  );

  useEffect(() => {
    let stop = false;
    let timer: number | undefined;
    let stream: MediaStream | null = null;
    const video = videoRef.current!;
    doneRef.current = false;

    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("sin cámara");
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } } });
        if (stop) return stream.getTracks().forEach((t) => t.stop());
        video.srcObject = stream;
        await video.play();
        const decode = await createQrDecoder();
        if (stop) return;
        setState("buscando");
        const look = async () => {
          const text = video.readyState >= 2 ? await decode(video).catch(() => null) : null;
          if (stop || (text && accept(text))) return;
          timer = window.setTimeout(look, 120);
        };
        look();
      } catch (e) {
        if (stop) return;
        setState("error");
        setMessage(cameraError(e));
      }
    })();

    // Al volver de otra app, iOS puede dejar la cámara apagada: se abre de nuevo.
    const onVisible = () => {
      if (!document.hidden && stream && stream.getVideoTracks().some((t) => t.readyState === "ended" || t.muted)) setAttempt((n) => n + 1);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stop = true;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      stream?.getTracks().forEach((t) => t.stop());
      video.srcObject = null;
    };
  }, [attempt, accept]);

  const retry = () => {
    setMessage(null);
    setState("abriendo");
    setAttempt((n) => n + 1);
  };

  const fromPhoto = async (file: File | undefined) => {
    if (!file) return;
    try {
      const bitmap = await createImageBitmap(file);
      const text = await (await createQrDecoder())(bitmap);
      bitmap.close();
      if (text) accept(text);
      else setMessage("No encontré el código en la foto. Acércate y que salga completo.");
    } catch {
      setMessage("No pude leer esa foto.");
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Escanear código"
      className={clsx("fixed inset-0 z-50 grid bg-[#0b1220] text-slate-100 [color-scheme:dark]", pose === "book" ? "grid-cols-2" : pose === "table" ? "grid-rows-2" : "grid-rows-[minmax(0,1fr)_auto]")}
    >
      {/* La cámara ocupa su propia mitad: el recuadro nunca queda partido por el doblez. */}
      <div className="relative min-h-0 overflow-hidden bg-black">
        <video ref={videoRef} playsInline muted autoPlay className={clsx("h-full w-full object-cover transition-opacity", state !== "buscando" && "opacity-0")} />
        <div className="pointer-events-none absolute inset-0 grid place-items-center [container-type:size]">
          <div className="relative size-[min(68cqw,68cqh)]">
            {["left-0 top-0 border-l-4 border-t-4 rounded-tl-3xl", "right-0 top-0 border-r-4 border-t-4 rounded-tr-3xl", "bottom-0 left-0 border-b-4 border-l-4 rounded-bl-3xl", "bottom-0 right-0 border-b-4 border-r-4 rounded-br-3xl"].map((c) => (
              <span key={c} className={clsx("absolute size-1/4", c, state === "buscando" ? "border-white" : "border-white/30")} />
            ))}
            {state !== "buscando" && <p className="absolute inset-0 grid place-items-center px-6 text-center text-sm font-semibold text-slate-300">{state === "abriendo" ? "Abriendo la cámara…" : "Sin cámara"}</p>}
          </div>
        </div>
      </div>

      <div
        className={clsx(
          "flex min-h-0 flex-col gap-3 overflow-y-auto px-5 py-4",
          pose === "book" ? "pb-[max(1rem,env(safe-area-inset-bottom))] pr-[max(1.25rem,env(safe-area-inset-right))] pt-[max(1rem,env(safe-area-inset-top))]" : "pb-[max(1rem,env(safe-area-inset-bottom))]",
        )}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold">Escanea el código de la PC</h2>
            <p className="mt-0.5 text-sm text-slate-300">
              En el Control en vivo toca <b>Celular</b> y elige qué quieres abrir.
            </p>
          </div>
          <button onClick={onClose} className="-mr-2 -mt-1 grid size-11 shrink-0 place-items-center rounded-full text-lg text-slate-300 active:bg-white/10" aria-label="Cerrar">
            ✕
          </button>
        </div>

        {message && (
          <p role="status" className="rounded-xl bg-amber-400/15 px-3 py-2 text-sm font-semibold text-amber-200 ring-1 ring-amber-300/30">
            {message}
          </p>
        )}

        <div className="grid grid-cols-2 gap-2">
          <button onClick={retry} className="min-h-12 rounded-2xl bg-white/8 px-3 text-sm font-semibold ring-1 ring-white/10 active:bg-white/20">
            Reiniciar cámara
          </button>
          <label className="grid min-h-12 cursor-pointer place-items-center rounded-2xl bg-white/8 px-3 text-center text-sm font-semibold ring-1 ring-white/10 active:bg-white/20">
            Tomar foto
            <input
              type="file"
              accept="image/*"
              capture="environment"
              className="sr-only"
              onChange={(e) => {
                fromPhoto(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </label>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            accept(link);
          }}
          className="flex gap-2"
        >
          <input
            value={link}
            onChange={(e) => setLink(e.target.value)}
            placeholder="O pega el enlace"
            aria-label="Enlace del control"
            type="url"
            autoComplete="off"
            className="min-w-0 flex-1 rounded-2xl border border-white/15 bg-white/10 px-4 py-2.5 text-base text-white placeholder:text-slate-400 focus:border-[#03acdb] focus:outline-none"
          />
          <button type="submit" disabled={!link.trim()} className="rounded-2xl bg-[#1178bc] px-4 text-sm font-bold text-white active:brightness-125 disabled:opacity-40">
            Abrir
          </button>
        </form>
      </div>
    </div>
  );
}
