import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { auditarCss, parsearColor, ratio } from "../lib/contraste";

// Valores resueltos a mano con la fórmula WCAG 2.x (no salen del código).
describe("ratio de contraste WCAG", () => {
  it("negro sobre blanco es 21:1 y blanco sobre blanco 1:1", () => {
    expect(ratio("#000000", "#ffffff")).toBe(21);
    expect(ratio("#fff", "#ffffff")).toBe(1);
  });
  it("#555 sobre #0a0a0a da 2,66:1 (el fallo de .atribucion-guia)", () => {
    expect(ratio("#555", "#0a0a0a")).toBe(2.66);
  });
  it("#fff sobre #60a5fa da 2,54:1 (el fallo de .marcador-parada)", () => {
    expect(ratio("#fff", "#60a5fa")).toBe(2.54);
  });
  it("acepta 3 dígitos, mayúsculas y var() con valor de reserva", () => {
    expect(parsearColor("#FFF")).toBe("#ffffff");
    expect(parsearColor("var(--muted, #555)")).toBe("#555555");
    expect(parsearColor("var(--muted)")).toBeNull();
  });
  it("invariante: simétrico, entre 1 y 21 y redondeado a 2 decimales", () => {
    const hex = fc.oneof(
      fc.constantFrom("#000", "#fff", "#FFF", "#0a0a0a", "#60a5fa"),
      fc.tuple(fc.integer({ min: 0, max: 255 }), fc.integer({ min: 0, max: 255 }), fc.integer({ min: 0, max: 255 })).map(([r, g, b]) => `#${[r, g, b].map((n) => n.toString(16).padStart(2, "0")).join("")}`),
    );
    fc.assert(
      fc.property(hex, hex, (a, b) => {
        const r = ratio(a, b);
        expect(r).toBe(ratio(b, a));
        expect(r).toBeGreaterThanOrEqual(1);
        expect(r).toBeLessThanOrEqual(21);
        expect(Math.round(r * 100)).toBeCloseTo(r * 100, 6);
      }),
    );
  });
});

describe("auditarCss", () => {
  const css = `:root { --background: #ffffff; --foreground: #171717; --borde: #d4d4d4; --foco: #1d4ed8; }
  @media (prefers-color-scheme: dark) { :root { --background: #0a0a0a; --foreground: #ededed; --borde: #3f3f3f; --foco: #60a5fa; } }
  .atribucion-guia { color: var(--muted, #555); }
  .marcador-parada { background: var(--foco); color: #fff; }`;
  const filas = auditarCss(css);
  it("da una fila por par y modo, y marca los que no llegan", () => {
    const f = (par: string, modo: string) => filas.find((x) => x.par === par && x.modo === modo);
    expect(f(".atribucion-guia", "oscuro")?.cumple).toBe(false);
    expect(f(".atribucion-guia", "claro")?.cumple).toBe(true);
    expect(f(".marcador-parada", "oscuro")?.cumple).toBe(false);
    expect(f("foreground/background", "claro")?.umbral).toBe(4.5);
    expect(f("borde/background", "claro")?.umbral).toBe(3);
    expect(f("borde/background", "claro")?.cumple).toBe(false);
  });
});
