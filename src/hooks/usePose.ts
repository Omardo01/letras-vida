import { useSyncExternalStore } from "react";

/**
 * Cómo está el celular, según el espacio y no según el modelo. Medidas de
 * WebKit para el iPhone Duo (px CSS en Safari 27.1):
 * - compact: una columna. Cerrado (382×580) y cualquier celular en vertical.
 * - book: dos páginas lado a lado. Abierto en horizontal (951×585), o cerrado y acostado (594×368).
 * - table: dos mitades, arriba y abajo. Abierto en vertical (669×867), o a medio doblar sobre la mesa.
 * Las mitades son iguales, así que el doblez cae siempre en el espacio entre ellas.
 */
export type Pose = "compact" | "book" | "table";

const wide = window.matchMedia("(min-width: 560px)");
const landscape = window.matchMedia("(orientation: landscape)");

const read = (): Pose => (!wide.matches ? "compact" : landscape.matches ? "book" : "table");

function subscribe(l: () => void) {
  wide.addEventListener("change", l);
  landscape.addEventListener("change", l);
  return () => {
    wide.removeEventListener("change", l);
    landscape.removeEventListener("change", l);
  };
}

export const usePose = () => useSyncExternalStore(subscribe, read);
