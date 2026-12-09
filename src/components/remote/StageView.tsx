import { useEffect, useMemo, useRef, useState } from "react";
import { BUILTIN_BACKGROUNDS } from "../../lib/backgrounds";
import { ensureFont, normalizeDesign, type Design } from "../../lib/design";
import { idleAnimated, idleHidesMedia, type IdleMode } from "../../lib/live";
import type { RemoteSnapshot } from "../../lib/remote";
import { drawSlide, IN_SECONDS, loadLogo } from "../../lib/render";
import type { Slide } from "../../lib/slides";
import { drawIdle, stageAspect } from "../../lib/stage";

/**
 * Las teles, redibujadas en el celular con el mismo código que la salida (no
 * es video: viajan el texto y el diseño). `part` = solo esa tele; `video` =
 * reproduce el fondo en movimiento en vez de un cuadro fijo. Ocupa todo el
 * ancho sin pasar de `maxHeight`.
 */
export function StageView({ snapshot, part, video = false, maxHeight }: { snapshot: RemoteSnapshot; part: number | null; video?: boolean; maxHeight: string }) {
  const stage = snapshot.stage!;
  const { of } = stage;
  const aspect = stageAspect(stage, part);
  const slide = stage.slide as Slide | null;
  const idle: IdleMode = snapshot.idle;
  const design = useMemo(() => normalizeDesign(stage.design as Partial<Design>), [stage]);

  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(boxRef.current!);
    return () => ro.disconnect();
  }, []);

  const hasMedia = Boolean(snapshot.background);
  const builtin = BUILTIN_BACKGROUNDS.find((b) => b.id === snapshot.background);
  const showMedia = hasMedia && (Boolean(slide) || !idleHidesMedia(idle));

  // Entra con su animación solo lo que cambió; un cambio de tamaño o de diseño se repinta quieto.
  const key = slide ? `${slide.id}|${slide.fontSize ?? ""}|${slide.text}` : idle;
  const shown = useRef({ key: "", at: 0 });
  useEffect(() => {
    if (!width) return;
    if (shown.current.key !== key) shown.current = { key, at: performance.now() };
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    let stop = false;
    let raf = 0;
    (async () => {
      await ensureFont(design.fontFamily);
      const logo = await loadLogo(design.logo);
      if (stop) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const H = width / aspect;
      const tw = part ? width : width / of;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(H * dpr);
      const draw = () => {
        const t = (performance.now() - shown.current.at) / 1000;
        const moving = slide ? t < IN_SECONDS + 0.3 : idleAnimated(idle);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, width, H);
        if (part) ctx.translate(-(part - 1) * tw, 0);
        if (slide) drawSlide(ctx, tw * of, H, hasMedia ? { ...design, background: "transparent" } : design, slide, logo, moving ? { t, outStart: Infinity } : undefined);
        else drawIdle(ctx, tw * of, H, of, { idle, design, logo, hasMedia, scene: t, t: moving ? t : undefined });
        if (moving) raf = requestAnimationFrame(draw);
      };
      draw();
    })();
    return () => {
      stop = true;
      cancelAnimationFrame(raf);
    };
  }, [key, slide, idle, design, hasMedia, part, of, aspect, width]);

  // El fondo cubre la imagen completa; con una sola tele se ve su tramo.
  const span = part ? { width: `${of * 100}%`, left: `${-(part - 1) * 100}%` } : { width: "100%", left: 0 };
  const label = snapshot.current ? `En pantalla: ${snapshot.current.label} ${snapshot.current.text}` : "Pantallas sin versículo";

  return (
    <div ref={boxRef} role="img" aria-label={label} className="relative mx-auto overflow-hidden bg-black" style={{ width: `min(100%, calc(${maxHeight} * ${aspect}))`, aspectRatio: aspect }}>
      {showMedia &&
        (!builtin ? (
          // Un fondo subido vive solo en la PC.
          <div className="absolute inset-0 bg-linear-to-br from-slate-700 to-slate-950" />
        ) : video ? (
          <video key={builtin.id} src={builtin.url} poster={builtin.poster} autoPlay loop muted playsInline className="absolute top-0 h-full max-w-none object-cover" style={span} />
        ) : (
          <img src={builtin.poster} alt="" className="absolute top-0 h-full max-w-none object-cover" style={span} />
        ))}
      <canvas ref={canvasRef} className="absolute inset-0 block h-full w-full" />
    </div>
  );
}
