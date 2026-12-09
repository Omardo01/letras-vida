import { describe, expect, it } from "vitest";
import { DEFAULT_DESIGN } from "./design";
import { canvasLayout } from "./render";

describe("acomodo del diseño según la pantalla", () => {
  it("dos teles unidas (32:9) quedan como el diseño original", () => {
    const L = canvasLayout(3840, 1080, DEFAULT_DESIGN);
    expect(L.RW).toBeCloseTo(2000, -1);
    expect(L.boxWidth).toBeCloseTo(DEFAULT_DESIGN.boxWidth, -1);
    expect(L.boxHeight).toBeCloseTo(DEFAULT_DESIGN.boxHeight, 5);
  });

  it("una sola tele 16:9 usa todo el alto y angosta la caja con los mismos márgenes", () => {
    const L = canvasLayout(1920, 1080, DEFAULT_DESIGN);
    expect(L.S * 563).toBeCloseTo(1080, 5);
    expect(L.RW).toBeCloseTo(1000.9, 1);
    expect(L.RW - L.boxWidth).toBeCloseTo(2000 - DEFAULT_DESIGN.boxWidth, 5);
  });

  it("una pantalla 4:3 crece la caja hacia abajo", () => {
    const L = canvasLayout(1024, 768, DEFAULT_DESIGN);
    expect(L.RW).toBe(1000);
    expect(L.boxHeight).toBeGreaterThan(DEFAULT_DESIGN.boxHeight);
  });
});
