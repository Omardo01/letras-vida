import type { ReactNode } from "react";
import clsx from "clsx";
import type { RemoteStatus } from "../../hooks/useRemoteClient";

const DOT: Record<RemoteStatus["tone"], string> = { ok: "bg-emerald-400", warn: "bg-amber-400", bad: "bg-red-500", wait: "bg-slate-500" };

const button = "flex h-11 shrink-0 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-slate-200 active:bg-white/15";

/** Estado de la conexión, cambio de vista (`children`) y escanear otro código. */
export function TopBar({ status, onScan, children, className }: { status: RemoteStatus; onScan: () => void; children?: ReactNode; className?: string }) {
  return (
    <div className={clsx("flex items-center gap-1", className)}>
      <p role="status" className="flex min-w-0 flex-1 items-center gap-2 text-xs text-slate-300">
        <span className={clsx("size-2.5 shrink-0 rounded-full", DOT[status.tone])} />
        <span className="line-clamp-2">{status.text}</span>
      </p>
      {children}
      <button onClick={onScan} className={clsx(button, "-mr-2 px-2.5")} aria-label="Escanear otro código" title="Escanear otro código">
        <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
          <path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16M7 12h10" />
        </svg>
      </button>
    </div>
  );
}

export function TopBarButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button onClick={onClick} className={button}>
      {children}
    </button>
  );
}
