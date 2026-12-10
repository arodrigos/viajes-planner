import { describe, expect, it } from "vitest";
import { comprobarAuditoria, comprobarFinal } from "../comprobar-auditoria.mjs";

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

// b10-ac6: modo --final
describe("comprobarFinal (b10-ac6)", () => {
  const propuesta = (n: number) => `- **Propuesta ${n}**: valor: alto; esfuerzo: medio; riesgo: bajo.`;
  const final = (estados: string[], vitals = "| ruta | métrica | antes | después |\n|---|---|---|---|\n| /plan | LCP | 3000 | 2000 |", props = 8) =>
    `# A\n## Hallazgos\n| UX-01 | a | molestia | c | e | b2 |\n| UX-02 | a | molestia | c | e | propuesta |\n## Estado de los hallazgos\n| id | estado |\n|---|---|\n${estados.join("\n")}\n## Vitals y axe, antes y después\n${vitals}\n## Propuestas no construidas\n${Array.from({ length: props }, (_, i) => propuesta(i)).join("\n")}\n`;
  const buenos = ["| UX-01 | corregido en el PR #465 |", "| UX-02 | propuesta |"];

  it("acepta un informe completo", () => expect(comprobarFinal(final(buenos)).errores).toEqual([]));
  it("«corregido» sin número de PR falla y nombra el hallazgo", () => {
    expect(comprobarFinal(final(["| UX-01 | corregido |", buenos[1]])).errores.join()).toContain("UX-01");
  });
  it("un hallazgo sin estado falla", () => expect(comprobarFinal(final([buenos[0]])).errores.join()).toContain("UX-02"));
  it("«sin medir» en la tabla de vitals o en la línea de axe hace fallar --final (b10-ac6)", () => {
    const sinMedir = "| ruta | métrica | antes | después |\n|---|---|---|---|\n| /plan | LCP | 3000 | sin medir |";
    expect(comprobarFinal(final(buenos, sinMedir)).errores.join()).toContain("sin medir");
    expect(comprobarFinal(final(buenos, `${sinMedir.replace("sin medir", "2000")}\n\naxe: Sin medir.`)).errores.join()).toContain("sin medir");
    expect(comprobarFinal(final(buenos, "| ruta | métrica | antes | después |\n|---|---|---|---|\n| /plan | LCP | 3000 | 2000 |\n\naxe: 0 violaciones.")).errores).toEqual([]);
  });
  it("sin columnas antes/después o con menos de 8 propuestas falla", () => {
    expect(comprobarFinal(final(buenos, "| ruta | LCP |\n|---|---|")).errores.join()).toContain("antes");
    expect(comprobarFinal(final(buenos, undefined, 7)).errores.join()).toContain("8");
  });
});
