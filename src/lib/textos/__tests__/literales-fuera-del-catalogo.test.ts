import { readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

// b7-ac2: el texto visible del recorrido de crear y planificar vive en
// src/lib/textos, no repartido por los componentes.
const FICHEROS = [
  "src/app/criterios/FormularioCriterios.tsx",
  "src/app/criterios/PanelAcceso.tsx",
  "src/app/plan/[id]/SeccionGastos.tsx",
  "src/app/plan/[id]/SeccionReservas.tsx",
  "src/app/plan/[id]/ImportarReservas.tsx",
];

// Nombres propios o técnicos que no se traducen ni se redactan.
const LISTA_BLANCA = new Set<string>([]);
const ATRIBUTOS_VISIBLES = new Set(["aria-label", "aria-description", "title", "placeholder", "alt"]);

const palabras = (texto: string) => texto.trim().split(/\s+/).filter((p) => /\p{L}/u.test(p)).length;

export function literalesVisibles(codigo: string, nombre = "x.tsx"): string[] {
  const fuente = ts.createSourceFile(nombre, codigo, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const hallados: string[] = [];
  const mirar = (nodo: ts.Node): void => {
    if (ts.isImportDeclaration(nodo)) return;
    if (ts.isJsxAttribute(nodo) && !ATRIBUTOS_VISIBLES.has(nodo.name.getText())) return;
    if (ts.isJsxText(nodo)) {
      if (palabras(nodo.text) > 3) hallados.push(nodo.text.trim().replace(/\s+/g, " "));
    } else if (ts.isStringLiteral(nodo) || ts.isNoSubstitutionTemplateLiteral(nodo)) {
      if (palabras(nodo.text) > 3) hallados.push(nodo.text);
    } else if (ts.isTemplateExpression(nodo)) {
      const trozos = [nodo.head.text, ...nodo.templateSpans.map((s) => s.literal.text)].join(" ");
      if (palabras(trozos) > 3) hallados.push(trozos);
    }
    ts.forEachChild(nodo, mirar);
  };
  mirar(fuente);
  return hallados.filter((h) => !LISTA_BLANCA.has(h));
}

describe("literales visibles fuera de src/lib/textos (b7-ac2)", () => {
  it.each(FICHEROS)("%s no tiene frases de más de 3 palabras", (ruta) => {
    expect(literalesVisibles(readFileSync(join(process.cwd(), ruta), "utf8"), ruta)).toEqual([]);
  });

  it("control: detecta texto JSX, cadenas, plantillas y aria-label, e ignora clases y comentarios", () => {
    const codigo = `
      // un comentario con muchas palabras sueltas aquí
      const a = "una frase de cinco palabras";
      export const X = () => <div className="una clase con muchas palabras sueltas" aria-label="etiqueta con cuatro palabras">Texto de relleno en pantalla {\`tienes \${n} gastos sin subir\`}</div>;
      const corto = "dos palabras";
    `;
    const hallados = literalesVisibles(codigo);
    expect(hallados).toContain("una frase de cinco palabras");
    expect(hallados).toContain("etiqueta con cuatro palabras");
    expect(hallados).toContain("Texto de relleno en pantalla");
    expect(hallados.some((h) => h.includes("gastos sin subir"))).toBe(true);
    expect(hallados.some((h) => h.includes("una clase"))).toBe(false);
    expect(hallados).not.toContain("dos palabras");
  });
});
