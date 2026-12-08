import { describe, expect, it } from "vitest";
import { comprobarAuditoria } from "../comprobar-auditoria.mjs";

const CAB = "| id | pantalla | severidad | criterio | evidencia | bloque |\n|---|---|---|---|---|---|";
const fila = (n: number, bloque = "b4") => `| UX-${String(n).padStart(2, "0")} | /viajes | molestia | WCAG 1.4.3 | medida | ${bloque} |`;
const doc = (filas: string[], base = "LCP 2000 ms, CLS 0.02, INP 120 ms") =>
  `# Auditoría\n## Línea base\n${base}\n## Hallazgos\n${CAB}\n${filas.join("\n")}\n## Propuestas no construidas\n- nada\n`;
const veinte = Array.from({ length: 20 }, (_, i) => fila(i + 1));

describe("comprobarAuditoria (b1-ac6)", () => {
  it("acepta un informe con las tres secciones y 20 hallazgos completos", () => {
    const r = comprobarAuditoria(doc(veinte));
    expect(r.errores).toEqual([]);
    expect(r.hallazgos).toBe(20);
  });
  it("un hallazgo sin bloque ni «propuesta» falla y lo nombra", () => {
    const r = comprobarAuditoria(doc([...veinte.slice(0, 19), fila(20, "b11")]));
    expect(r.errores.join("\n")).toContain("UX-20");
  });
  it("«propuesta» vale como bloque", () => {
    expect(comprobarAuditoria(doc([...veinte.slice(0, 19), fila(20, "propuesta")])).errores).toEqual([]);
  });
  it("una celda vacía, un id repetido y menos de 20 hallazgos fallan", () => {
    expect(comprobarAuditoria(doc([...veinte.slice(0, 19), "| UX-20 | /viajes | molestia | WCAG | | b4 |"])).errores.join()).toContain("UX-20");
    expect(comprobarAuditoria(doc([...veinte.slice(0, 19), fila(1)])).errores.join()).toContain("repetido");
    expect(comprobarAuditoria(doc(veinte.slice(0, 5))).errores.join()).toContain("20");
  });
  it("falta una sección o la mediana de LCP, CLS e INP", () => {
    expect(comprobarAuditoria(doc(veinte).replace("## Propuestas no construidas", "## Otra")).errores.join()).toContain("Propuestas no construidas");
    expect(comprobarAuditoria(doc(veinte, "sin medir")).errores.join()).toContain("Línea base");
  });
});
