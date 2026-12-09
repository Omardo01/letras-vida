import { drawChristmas } from "./christmas";
import type { Design } from "./design";
import type { IdleMode } from "./live";
import { drawLogo } from "./render";

/**
 * Reposo (sin versículo) sobre la composición W×H de `of` teles: negro, fondo
 * del diseño, logo o escena navideña. Lo usan la ventana de salida y la vista
 * de las teles en el celular. Con `hasMedia` el fondo en movimiento va detrás
 * del lienzo, así que no se pinta encima. `t` = segundos desde que apareció
 * (sin valor: quieto); `scene` = reloj común de las ventanas.
 */
export function drawIdle(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  of: number,
  { idle, design, logo, hasMedia, scene, t }: { idle: IdleMode; design: Design; logo: HTMLImageElement | null; hasMedia: boolean; scene: number; t?: number },
) {
  if (idle === "logo-xmas") {
    drawChristmas(ctx, W, H, of, logo, design.logo, scene, t ?? 10);
    return;
  }
  const black = idle === "black" || idle === "logo-black";
  if (black || !hasMedia) {
    ctx.fillStyle = black || design.background === "transparent" ? "#000000" : design.background;
    ctx.fillRect(0, 0, W, H);
  }
  if (logo && (idle === "logo" || idle === "logo-anim" || idle === "logo-black")) {
    // Un logo por tele: al centro de la composición lo partiría la unión.
    const tw = W / of;
    const h = Math.min(H * 0.42, (tw * 0.4 * logo.naturalHeight) / logo.naturalWidth);
    for (let i = 0; i < of; i++) drawLogo(ctx, logo, (i + 0.5) * tw, H / 2, h, design, idle === "logo-anim" ? (t ?? 10) : undefined);
  }
}

/** Proporción de lo que muestra una vista: una tele, o todas las unidas. */
export const stageAspect = (stage: { aspect: number; of: number }, part: number | null) => stage.aspect * (part ? 1 : stage.of);
