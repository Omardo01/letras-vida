import { DEFAULT_DESIGN } from "./design";
import { clamp01, easeOutCubic, spring } from "./render";

/*
 * «Logo navideño»: fondo blanco, copos de nieve en los colores del logo y, en
 * el centro de cada tele, el logo con un gorrito de Santa que le cae en la
 * cabeza y se mece. La nieve se dibuja sobre la composición completa con un
 * reloj común, así que en teles unidas cruza la unión sin cortes.
 */

const TAU = Math.PI * 2;

/** Cabeza (el círculo) del logo de la iglesia, en fracciones del ancho/alto de logo.png (1200×770). */
const HEAD = { x: 575.8 / 1200, y: 234.6 / 770, r: 84 / 770, tilt: -0.32 };
/** Otro logo: el gorro va ladeado en la esquina de arriba a la izquierda. */
const CORNER = { x: 0.16, y: 0.13, r: 0.13, tilt: -0.55 };

/** Copos: azul claro, celeste y gris del logo (sobre blanco, un copo blanco no se vería). */
const SNOW_COLORS = ["#8fcbe8", "#8fcbe8", "#03acdb", "#b4c0cc"];

/** Pseudoaleatorio determinista (mulberry32): todas las ventanas generan la misma nieve. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Flake {
  x: number;
  y: number;
  /** 0 = lejos (chico, lento, tenue) · 1 = cerca. */
  depth: number;
  phase: number;
  sway: number;
  spin: number;
  color: string;
  crystal: boolean;
}

const flakeCache = new Map<number, Flake[]>();
function flakes(count: number): Flake[] {
  let list = flakeCache.get(count);
  if (!list) {
    const r = rng(1225);
    list = Array.from({ length: count }, () => {
      const depth = r() ** 1.4;
      return {
        x: r(),
        y: r(),
        depth,
        phase: r() * TAU,
        sway: 0.25 + r() * 0.5,
        spin: (r() - 0.5) * 1.2,
        color: SNOW_COLORS[Math.floor(r() * SNOW_COLORS.length)],
        crystal: depth > 0.28,
      };
    });
    flakeCache.set(count, list);
  }
  return list;
}

const sprites = new Map<string, HTMLCanvasElement>();
function sprite(key: string, size: number, draw: (g: CanvasRenderingContext2D, s: number) => void) {
  let c = sprites.get(key);
  if (!c) {
    c = document.createElement("canvas");
    c.width = c.height = size;
    draw(c.getContext("2d")!, size);
    sprites.set(key, c);
  }
  return c;
}

/** Copo de seis brazos con ramitas. */
const crystal = (color: string) =>
  sprite(`crystal:${color}`, 128, (g, s) => {
    g.translate(s / 2, s / 2);
    g.strokeStyle = color;
    g.lineCap = "round";
    g.lineJoin = "round";
    for (let k = 0; k < 6; k++) {
      g.rotate(TAU / 6);
      g.lineWidth = 7;
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(0, -56);
      g.stroke();
      g.lineWidth = 5;
      g.beginPath();
      for (const [y, l] of [
        [-22, 13],
        [-38, 11],
      ]) {
        g.moveTo(0, y);
        g.lineTo(-l, y - l);
        g.moveTo(0, y);
        g.lineTo(l, y - l);
      }
      g.stroke();
    }
    g.fillStyle = color;
    g.beginPath();
    g.arc(0, 0, 8, 0, TAU);
    g.fill();
  });

/** Copo lejano: punto suave. */
const dot = (color: string) =>
  sprite(`dot:${color}`, 64, (g, s) => {
    g.fillStyle = color;
    g.shadowColor = color;
    g.shadowBlur = 10;
    g.beginPath();
    g.arc(s / 2, s / 2, s * 0.28, 0, TAU);
    g.fill();
  });

function drawSnow(ctx: CanvasRenderingContext2D, W: number, H: number, list: Flake[], t: number, front: boolean) {
  for (const f of list) {
    if (front !== f.depth > 0.8) continue;
    const speed = 0.035 + f.depth * 0.09; // altos de pantalla por segundo
    const y = (((f.y + t * speed) % 1.15) - 0.07) * H;
    const wind = t * H * 0.008 * (0.4 + f.depth);
    const x = (((f.x * W + wind + Math.sin(t * f.sway + f.phase) * H * (0.01 + 0.025 * f.depth)) % W) + W) % W;
    const r = H * (0.0035 + f.depth * f.depth * 0.011);
    ctx.globalAlpha = (0.4 + 0.5 * f.depth) * (front ? 0.85 : 1);
    if (f.crystal) {
      const s = r * 3.2;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(t * f.spin + f.phase);
      ctx.drawImage(crystal(f.color), -s / 2, -s / 2, s, s);
      ctx.restore();
    } else {
      ctx.drawImage(dot(f.color), x - r * 1.6, y - r * 1.6, r * 3.2, r * 3.2);
    }
  }
  ctx.globalAlpha = 1;
}

/** Peluche blanco (pompón): bola con borde esponjado y sombra suave abajo. */
function pompom(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.1, x, y, r * 1.1);
  g.addColorStop(0, "#ffffff");
  g.addColorStop(0.65, "#f6f8fb");
  g.addColorStop(1, "#d9e1ea");
  ctx.fillStyle = g;
  ctx.beginPath();
  const bumps = 11;
  for (let i = 0; i <= bumps; i++) {
    const a0 = (i / bumps) * TAU;
    const a1 = ((i + 0.5) / bumps) * TAU;
    const p = (a: number, k: number) => [x + Math.cos(a) * r * k, y + Math.sin(a) * r * k] as const;
    const [x0, y0] = p(a0, 0.94);
    if (i === 0) ctx.moveTo(x0, y0);
    else {
      const [cx, cy] = p(a1 - TAU / bumps, 1.12);
      ctx.quadraticCurveTo(cx, cy, x0, y0);
    }
  }
  ctx.closePath();
  ctx.fill();
}

/**
 * Gorrito de Santa con la cabeza en el origen y radio 1 (coordenadas ya
 * escaladas al radio de la cabeza). La punta cae hacia la izquierda.
 */
function hat(ctx: CanvasRenderingContext2D, tipSwing: number) {
  // La punta se mece un poco por su cuenta.
  const tx = -1.78 + 0.14 * tipSwing;
  const ty = -1.5 - 0.06 * Math.abs(tipSwing);

  ctx.save();
  const red = ctx.createLinearGradient(-1.3, 0, 1.1, 0);
  red.addColorStop(0, "#9d0f19");
  red.addColorStop(0.5, "#e1252e");
  red.addColorStop(1, "#b0141d");
  ctx.fillStyle = red;
  ctx.beginPath();
  ctx.moveTo(0.98, -0.8);
  ctx.bezierCurveTo(1.08, -1.9, 0.75, -2.85, -0.05, -3.02);
  ctx.bezierCurveTo(-0.75, -3.15, -1.45, -2.55, tx, ty);
  ctx.bezierCurveTo(-1.38, -2.0, -1.0, -2.15, -0.82, -1.72);
  ctx.bezierCurveTo(-0.9, -1.35, -1.0, -1.05, -1.0, -0.8);
  ctx.closePath();
  ctx.fill();
  // Sombra del doblez: la cara de abajo de la punta.
  ctx.fillStyle = "rgba(70,0,8,0.28)";
  ctx.beginPath();
  ctx.moveTo(-0.05, -3.02);
  ctx.bezierCurveTo(-0.55, -2.75, -0.8, -2.25, -0.82, -1.72);
  ctx.bezierCurveTo(-1.0, -2.15, -1.38, -2.0, tx, ty);
  ctx.bezierCurveTo(-1.45, -2.55, -0.75, -3.15, -0.05, -3.02);
  ctx.fill();
  // Brillo suave a la derecha del cono.
  ctx.strokeStyle = "rgba(255,255,255,0.25)";
  ctx.lineWidth = 0.1;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(0.7, -1.05);
  ctx.bezierCurveTo(0.76, -1.75, 0.5, -2.4, 0.05, -2.72);
  ctx.stroke();
  ctx.restore();

  // Borde de peluche: banda gruesa que sigue la curva de la cabeza.
  ctx.save();
  const fur = ctx.createLinearGradient(0, -1.2, 0, -0.38);
  fur.addColorStop(0, "#ffffff");
  fur.addColorStop(0.6, "#f4f7fa");
  fur.addColorStop(1, "#d6dee8");
  ctx.strokeStyle = fur;
  ctx.lineWidth = 0.56;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(-1.08, -0.66);
  ctx.quadraticCurveTo(0, -1.18, 1.08, -0.66);
  ctx.stroke();
  // Textura: piquitos de peluche en el borde de arriba.
  ctx.fillStyle = "#ffffff";
  for (let i = 0; i <= 10; i++) {
    const u = i / 10;
    const x = -1.08 + 2.16 * u;
    const y = -0.66 - 0.52 * u * (1 - u) * 2 - 0.25;
    ctx.beginPath();
    ctx.arc(x, y, 0.09 + 0.03 * Math.sin(i * 2.3), 0, TAU);
    ctx.fill();
  }
  ctx.restore();

  pompom(ctx, tx - 0.04, ty + 0.1, 0.42);
}

/**
 * Logo con gorrito centrado en (cx, cy) con alto `h`. `te` = segundos desde
 * que apareció: el logo entra con un rebote, el gorro le cae encima y luego
 * todo respira y el gorro se mece.
 */
function logoWithHat(ctx: CanvasRenderingContext2D, logo: HTMLImageElement, isDefault: boolean, cx: number, cy: number, h: number, t: number, te: number, idx: number) {
  const w = (h * logo.naturalWidth) / logo.naturalHeight;
  const enter = easeOutCubic(te / 0.9);
  const settled = clamp01((te - 0.8) / 1.5);
  const breathe = Math.sin((TAU * t) / 6) * settled;
  const scale = (0.8 + 0.2 * spring(te * 0.85)) * (1 + 0.025 * breathe);
  const y = cy + (1 - enter) * h * 0.14 - Math.sin((TAU * t) / 8) * settled * h * 0.02;

  ctx.save();
  ctx.translate(cx, y);
  ctx.scale(scale, scale);
  ctx.globalAlpha = enter;
  ctx.drawImage(logo, -w / 2, -h / 2, w, h);

  // El gorro cae desde arriba y rebota en la cabeza.
  const a = isDefault ? HEAD : CORNER;
  const hr = a.r * h;
  const dropT = te - 0.75;
  if (dropT > 0) {
    const land = spring(dropT * 1.15);
    const wiggle = Math.exp(-((t + idx * 2.3) % 7) * 1.6) * Math.sin(((t + idx * 2.3) % 7) * 11); // sacudida cada 7 s
    const sway = 0.045 * Math.sin((TAU * t) / 3.6 + idx) * settled + 0.12 * wiggle * clamp01(dropT - 1.5);
    ctx.globalAlpha = enter * clamp01(dropT / 0.15);
    ctx.translate(-w / 2 + a.x * w, -h / 2 + a.y * h - (1 - land) * hr * 5);
    ctx.rotate(a.tilt + sway);
    ctx.scale(hr, hr);
    // Sombrita del gorro sobre el logo (en unidades de la cabeza).
    const m = ctx.getTransform();
    ctx.shadowColor = "rgba(20,40,70,0.18)";
    ctx.shadowBlur = 0.12 * Math.hypot(m.a, m.b);
    ctx.shadowOffsetY = 0.06 * Math.hypot(m.c, m.d);
    hat(ctx, Math.sin((TAU * t) / 2.9 + idx) * settled + wiggle);
  }
  ctx.restore();
}

/**
 * Escena completa sobre la composición W×H de `of` teles.
 * `t` = reloj común de la escena (segundos); `te` = segundos desde que apareció en esta ventana.
 */
export function drawChristmas(ctx: CanvasRenderingContext2D, W: number, H: number, of: number, logo: HTMLImageElement | null, logoSrc: string | null, t: number, te: number) {
  const tw = W / of;
  ctx.save();
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, W, H);

  const list = flakes(Math.round((42 * W) / H));
  drawSnow(ctx, W, H, list, t, false);
  if (logo) {
    // Un logo por tele (al centro de la composición lo partiría la unión); un poco más abajo para que quepa el gorro.
    const h = Math.min(H * 0.46, (tw * 0.42 * logo.naturalHeight) / logo.naturalWidth);
    for (let i = 0; i < of; i++) logoWithHat(ctx, logo, logoSrc === DEFAULT_DESIGN.logo, (i + 0.5) * tw, H * 0.54, h, t, te, i);
  }
  drawSnow(ctx, W, H, list, t, true);
  ctx.restore();
}
