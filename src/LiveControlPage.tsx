import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import clsx from "clsx";
import { chapterInfo, VERSIONS, type VersionAbbr } from "./lib/bible";
import { DESIGN_KEY, loadDesign, PRESETS, type Design } from "./lib/design";
import { loadOptions, loadText, OPTS_KEY, TEXT_KEY } from "./lib/options";
import { parseMessage } from "./lib/references";
import { buildSlides, type Slide } from "./lib/slides";
import { useLive } from "./hooks/useLive";
import { LivePanel, type LivePanelApi } from "./components/LivePanel";
import { BackgroundsPanel } from "./components/BackgroundsPanel";
import { ScreenBar } from "./components/ScreenBar";
import { RemoteButton, RemotePanel } from "./components/RemotePanel";
import { useRemoteHost } from "./hooks/useRemoteHost";
import { BUILTIN_BACKGROUNDS, listBackgrounds, type Background } from "./lib/backgrounds";
import type { RemoteCommand, RemoteSnapshot } from "./lib/remote";
import { loadSplit } from "./lib/live";

const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

/**
 * /envivo — ventana de control para el servicio: cita rápida, pantallas
 * unidas, reposo y fondos. Separada de la página de versículos para no
 * mezclar la preparación del domingo con la operación en vivo.
 */
export function LiveControlPage() {
  const [design, setDesign] = useState<Design>(loadDesign);
  const [opts, setOpts] = useState(loadOptions);
  const [text, setText] = useState(loadText);
  const [today, setToday] = useState<Slide[]>([]);
  const [tab, setTab] = useState<"citas" | "fondos">("citas");
  const live = useLive(design);

  // Lo que se cambie en la página principal (diseño, opciones, citas) llega aquí solo.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === DESIGN_KEY) setDesign(loadDesign());
      if (e.key === OPTS_KEY) setOpts(loadOptions());
      if (e.key === TEXT_KEY) setText(loadText());
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const version: VersionAbbr = opts.versions[0];
  const resolve = useCallback(
    (t: string) => buildSlides(parseMessage(t), { versions: [version], maxChars: opts.maxChars, verseNumbers: opts.verseNumbers }),
    [version, opts.maxChars, opts.verseNumbers],
  );
  const info = useCallback((bookId: string, chapter: number) => chapterInfo(version, bookId, chapter), [version]);

  // Citas de hoy: las pegadas en la página principal, listas con un clic.
  const items = useMemo(() => parseMessage(text), [text]);
  useEffect(() => {
    let cancelled = false;
    if (!items.length) {
      setToday([]);
      return;
    }
    resolve(text).then((s) => !cancelled && setToday(s.filter((x) => !x.error)));
    return () => {
      cancelled = true;
    };
  }, [items, text, resolve]);

  // ── Control remoto (celular) ──
  const panelApi = useRef<LivePanelApi | null>(null);
  const [remoteOpen, setRemoteOpen] = useState(false);
  const [mine, setMine] = useState<Background[]>([]);
  useEffect(() => {
    listBackgrounds().then(setMine);
  }, [tab]);
  const backgrounds = useMemo(
    () => [...BUILTIN_BACKGROUNDS.map((b) => ({ id: b.id, kind: b.kind as "video" | "image", name: b.name })), ...mine.map((b) => ({ id: b.id, kind: b.kind, name: b.name }))],
    [mine],
  );
  // Capítulo del último versículo mostrado: el celular lo usa para su cuadrícula de versículos.
  const [chapterCtx, setChapterCtx] = useState<(NonNullable<RemoteSnapshot["chapter"]> & { bookId: string }) | null>(null);
  const cur = live.current;
  useEffect(() => {
    if (!cur?.bookId || !cur.chapter) return;
    if (chapterCtx && chapterCtx.bookId === cur.bookId && chapterCtx.chapter === cur.chapter) return;
    let cancelled = false;
    const bookId = cur.bookId;
    info(bookId, cur.chapter).then((ci) => !cancelled && setChapterCtx(ci ? { ...ci, bookId } : null));
    return () => {
      cancelled = true;
    };
  }, [cur, info, chapterCtx]);
  const outputs = Object.values(live.outputs);
  const screens = outputs.length;
  // Cuántas teles forman la imagen: las encendidas o, si están apagadas, las del último lanzamiento.
  const teles = outputs.length ? Math.max(...outputs.map((o) => o.of)) : loadSplit("letrasvida-live-1").of;
  const teleAspect = teles > 1 ? live.layout.aspect : outputs[0] ? outputs[0].width / outputs[0].height : 16 / 9;
  const versionShort = VERSIONS.find((v) => v.abbr === version)?.short ?? version;
  // Un logo subido pesa demasiado para mandarlo en cada foto.
  const ownLogo = Boolean(design.logo?.startsWith("data:"));
  const snapshot = useMemo<RemoteSnapshot>(() => {
    const onChapter = Boolean(cur && chapterCtx && cur.bookId === chapterCtx.bookId && cur.chapter === chapterCtx.chapter);
    return {
      current: cur ? { id: cur.id, label: cur.label, text: clip(cur.text, 320) } : null,
      idle: live.idle,
      chapter: chapterCtx
        ? { bookName: chapterCtx.bookName, chapter: chapterCtx.chapter, verses: chapterCtx.verses, chapters: chapterCtx.chapters, from: onChapter ? cur?.verseFrom : undefined, to: onChapter ? cur?.verseTo : undefined }
        : null,
      today: today.map((s) => ({ id: s.id, label: s.label, text: clip(s.text, 140) })),
      backgrounds,
      background: live.background?.id ?? null,
      screens,
      version: versionShort,
      stage: {
        slide: cur ? { id: cur.id, kind: cur.kind, label: cur.label, text: cur.text, fontSize: cur.fontSize } : null,
        design: { ...design, logo: ownLogo ? null : design.logo },
        ownLogo,
        of: teles,
        aspect: teleAspect,
      },
    };
  }, [cur, chapterCtx, live.idle, today, backgrounds, live.background, screens, versionShort, design, ownLogo, teles, teleAspect]);

  const onRemote = (cmd: RemoteCommand) => {
    switch (cmd.type) {
      case "show":
        panelApi.current?.showRef(cmd.ref);
        break;
      case "step":
        panelApi.current?.step(cmd.delta);
        break;
      case "clear":
        live.clear();
        break;
      case "idle":
        live.showIdle(cmd.mode);
        break;
      case "today": {
        const s = today.find((x) => x.id === cmd.id) ?? today[cmd.index];
        if (s) live.show(s);
        break;
      }
      case "background": {
        const b = cmd.id ? backgrounds.find((x) => x.id === cmd.id) : null;
        if (!cmd.id || b) live.setBackground(b ? { id: b.id, kind: b.kind } : null);
        break;
      }
    }
  };
  const remote = useRemoteHost(snapshot, onRemote);

  const presetName = PRESETS.find((p) => Object.entries(p.values).every(([k, v]) => design[k as keyof Design] === v))?.name ?? "personalizado";

  return (
    <main className="mx-auto max-w-5xl px-4 py-4 sm:px-6">
      <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Control en vivo</h1>
          <p className="text-xs text-muted">
            Versión {VERSIONS.find((v) => v.abbr === version)?.short} · diseño {presetName} ·{" "}
            <a href="/" className="underline underline-offset-2 hover:text-ink">cambiar en Versículos</a>
          </p>
        </div>
        <div className="flex items-center gap-2">
        <RemoteButton remote={remote} open={remoteOpen} onToggle={() => setRemoteOpen((v) => !v)} />
        <div className="flex gap-1 rounded-xl border border-line bg-panel p-1 text-sm">
          {(["citas", "fondos"] as const).map((t) => (
            <button key={t} onClick={() => setTab(t)} className={clsx("rounded-lg px-3 py-1 font-semibold", tab === t ? "bg-accent text-white" : "text-muted hover:text-ink")}>
              {t === "citas" ? "Citas" : "Fondos"}
              {t === "fondos" && live.background && <span className="ml-1 inline-block h-1.5 w-1.5 rounded-full bg-white/80 align-middle" />}
            </button>
          ))}
        </div>
        </div>
      </header>

      {remoteOpen && <RemotePanel remote={remote} teles={teles} onClose={() => setRemoteOpen(false)} />}

      <ScreenBar current={live.current} idle={live.idle} onIdle={live.showIdle} background={live.background} onBackground={live.setBackground} refreshKey={tab} />

      <div className={clsx("space-y-4", tab !== "citas" && "hidden")}>
          <section className="rounded-2xl border-2 border-accent-2/40 bg-panel p-4">
            <LivePanel
              apiRef={panelApi}
              connected={live.connected}
              current={live.current}
              resolve={resolve}
              chapterInfo={info}
              onShow={live.show}
              onClear={live.clear}
              onOpenOutput={live.openOutput}
              onLaunch={live.launch}
              onCloseOutputs={live.closeOutputs}
              onIdentify={live.identify}
              onSwap={live.swap}
              onAssign={live.assign}
              onRename={live.rename}
              outputs={live.outputs}
              layout={live.layout}
              onLayout={live.setLayout}
              onCalibrate={live.calibrate}
            />
          </section>

          <section className="rounded-2xl border border-line bg-panel p-4">
            <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-accent">Citas de hoy</h2>
            {today.length === 0 ? (
              <p className="text-xs text-muted">Las citas que pegues en la página de Versículos aparecen aquí como botones.</p>
            ) : (
              <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {today.map((s, i) => {
                  const on = live.current?.id === s.id;
                  return (
                    <li key={s.id}>
                      <button
                        onClick={() => live.show(s)}
                        className={clsx("w-full rounded-xl border px-3 py-2 text-left transition-colors", on ? "border-good bg-green-50" : "border-line hover:border-accent/60")}
                      >
                        <span className="block text-xs font-bold text-accent">{String(i + 1).padStart(2, "0")} · {s.label || "Título"}{on ? " · en pantalla" : ""}</span>
                        <span className="line-clamp-2 text-sm">{s.text}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
      </div>
      {tab === "fondos" && (
        <section className="rounded-2xl border border-line bg-panel p-4">
          <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-accent">Fondos de pantalla</h2>
          <BackgroundsPanel active={live.background} onSelect={live.setBackground} />
        </section>
      )}
    </main>
  );
}
