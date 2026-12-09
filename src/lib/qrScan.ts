type Source = HTMLVideoElement | ImageBitmap;
/** Busca un QR en la imagen; null si no hay ninguno legible. */
export type QrDecoder = (source: Source) => Promise<string | null>;

interface Detector {
  detect(source: CanvasImageSource): Promise<{ rawValue: string }[]>;
}
type DetectorClass = { new (o: { formats: string[] }): Detector; getSupportedFormats(): Promise<string[]> };

async function nativeDetector(): Promise<Detector | null> {
  const Native = (window as { BarcodeDetector?: DetectorClass }).BarcodeDetector;
  try {
    return Native && (await Native.getSupportedFormats()).includes("qr_code") ? new Native({ formats: ["qr_code"] }) : null;
  } catch {
    return null;
  }
}

const sizeOf = (s: Source) => (s instanceof HTMLVideoElement ? { w: s.videoWidth, h: s.videoHeight } : { w: s.width, h: s.height });

/** Usa el lector del sistema si el navegador lo trae (Chrome en Android); en iPhone, jsQR. */
export async function createQrDecoder(): Promise<QrDecoder> {
  let native = await nativeDetector();
  let jsQR: typeof import("jsqr").default | null = null;
  const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;

  return async (source) => {
    const { w, h } = sizeOf(source);
    if (!w || !h) return null;
    if (native) {
      try {
        return (await native.detect(source))[0]?.rawValue ?? null;
      } catch {
        native = null; // hay equipos donde existe pero falla: se sigue con jsQR
      }
    }
    jsQR ??= (await import("jsqr")).default;
    // Video: un solo intento por cuadro, rápido. Foto: varios tamaños, que el código puede salir chico o enorme.
    for (const max of source instanceof HTMLVideoElement ? [720] : [1400, 900, 500]) {
      const k = Math.min(1, max / Math.max(w, h));
      const cw = Math.round(w * k);
      const ch = Math.round(h * k);
      ctx.canvas.width = cw;
      ctx.canvas.height = ch;
      ctx.drawImage(source, 0, 0, cw, ch);
      const hit = jsQR(ctx.getImageData(0, 0, cw, ch).data, cw, ch, { inversionAttempts: "dontInvert" });
      if (hit?.data) return hit.data;
    }
    return null;
  };
}
