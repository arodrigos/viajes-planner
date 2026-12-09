import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { auditarCss } from "../../../scripts/lib/contraste";

const css = readFileSync(join(__dirname, "..", "globals.css"), "utf8");
const sinComentarios = css.replace(/\/\*[\s\S]*?\*\//g, "");

// Fuera del bloque :root y del :root oscuro: es donde no se admiten literales.
function fueraDeRaiz(texto: string): string {
  let resto = texto;
  const quitar = (inicio: number) => {
    let prof = 0;
    for (let i = resto.indexOf("{", inicio); i < resto.length; i++) {
      if (resto[i] === "{") prof++;
      if (resto[i] === "}" && --prof === 0) {
        resto = resto.slice(0, inicio) + resto.slice(i + 1);
        return;
      }
    }
  };
  quitar(resto.search(/@media\s*\(prefers-color-scheme:\s*dark\)\s*\{/));
  quitar(resto.search(/:root\s*\{/));
  return resto;
}

describe("b4-ac1: contraste de los pares de globals.css", () => {
  const filas = auditarCss(css);
  it("ningún par queda por debajo de su umbral, en claro y en oscuro", () => {
    const mal = filas.filter((f) => !f.cumple).map((f) => `${f.par} (${f.modo}) ${f.ratio ?? "sin resolver"} < ${f.umbral}`);
    expect(mal).toEqual([]);
  });
  it("audita .marcador-parada y .atribucion-guia en los dos modos", () => {
    for (const par of [".marcador-parada", ".atribucion-guia", "texto-suave/background", "texto-suave/superficie"]) {
      expect(filas.filter((f) => f.par === par).map((f) => f.modo).sort()).toEqual(["claro", "oscuro"]);
    }
  });
  it("números resueltos a mano: #0a0a0a sobre #60a5fa ≈ 8:1 y #a3a3a3 sobre #0a0a0a ≈ 8:1", () => {
    const m = filas.find((f) => f.par === ".marcador-parada" && f.modo === "oscuro");
    const a = filas.find((f) => f.par === ".atribucion-guia" && f.modo === "oscuro");
    expect(m?.ratio).toBeGreaterThanOrEqual(7.7);
    expect(a?.ratio).toBeGreaterThanOrEqual(7.7);
  });
  it("un par nuevo con un color malo hace fallar y nombra la clase", () => {
    const roto = css.replace(/(\.marcador-parada\s*\{[^}]*?)color:\s*var\(--texto-sobre-foco\)/, "$1color: #ffffff");
    expect(roto).not.toBe(css);
    const mal = auditarCss(roto).filter((f) => !f.cumple);
    expect(mal.map((f) => f.par)).toContain(".marcador-parada");
  });
});

describe("b4-ac4: sin literales fuera de :root", () => {
  const resto = fueraDeRaiz(sinComentarios);
  it("ningún color #hex", () => {
    expect(resto.match(/#[0-9a-fA-F]{3,8}\b/g) ?? []).toEqual([]);
  });
  it("ningún var() con valor de reserva", () => {
    expect(resto.match(/var\(\s*--[\w-]+\s*,/g) ?? []).toEqual([]);
  });
  it("ningún tamaño de letra ni radio literal (se admiten 0, 50% y los de var())", () => {
    const letra = [...resto.matchAll(/font-size:\s*([^;]+);/g)].map((m) => m[1].trim()).filter((v) => !v.startsWith("var("));
    const radio = [...resto.matchAll(/border-radius:\s*([^;]+);/g)].map((m) => m[1].trim()).filter((v) => !/^(var\([^)]*\)|0)(\s+(var\([^)]*\)|0))*$/.test(v) && v !== "0" && v !== "50%");
    expect({ letra, radio }).toEqual({ letra: [], radio: [] });
  });
  it("las opacidades solo atenúan lo deshabilitado o arrastrado, no el texto", () => {
    const selectores = [...resto.matchAll(/([^{}]+)\{[^{}]*opacity:\s*0?\.\d+;[^{}]*\}/g)].map((m) => m[1].trim());
    expect(selectores).toEqual([
      ".tarjeta-parada[data-dnd-placeholder]",
      ".boton-orden:disabled",
      ".tramo-dia-recalculando .horario-parada,\n.tramo-dia-recalculando .tramo-parada",
    ]);
  });
});

describe("b4-ac6: movimiento reducido", () => {
  it("hay una regla global que anula transiciones y animaciones", () => {
    const m = sinComentarios.match(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[\s\S]*?\n\}/);
    expect(m?.[0]).toMatch(/transition-duration:\s*0s\s*!important/);
    expect(m?.[0]).toMatch(/animation-duration:\s*0s\s*!important/);
  });
});
