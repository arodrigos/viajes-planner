import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

// Comprueba docs/auditoria-ux.md: las tres secciones, la mediana de LCP, CLS e
// INP en la línea base y que cada hallazgo trae sus 6 columnas con un bloque
// que existe (b2 a b10) o «propuesta».
const SECCIONES = ["Línea base", "Hallazgos", "Propuestas no construidas"];
const SEVERIDADES = ["no_logra_objetivo", "con_esfuerzo", "molestia"];
const BLOQUE = /^(b([2-9]|10)|propuesta)$/;
const MINIMO = 20;

function seccion(texto, titulo) {
  const partes = texto.split(/^## /m).slice(1);
  const p = partes.find((x) => x.startsWith(titulo));
  return p === undefined ? null : p.slice(titulo.length);
}

export function comprobarAuditoria(texto) {
  const errores = [];
  for (const s of SECCIONES) if (seccion(texto, s) === null) errores.push(`Falta la sección «${s}»`);
  const base = seccion(texto, "Línea base") ?? "";
  for (const m of ["LCP", "CLS", "INP"]) if (!base.includes(m)) errores.push(`La sección «Línea base» no trae la mediana de ${m}`);

  const vistos = new Set();
  let hallazgos = 0;
  for (const linea of (seccion(texto, "Hallazgos") ?? "").split("\n")) {
    if (!/^\|\s*UX-\d+/.test(linea)) continue;
    const celdas = linea.split("|").slice(1, -1).map((c) => c.trim());
    const id = celdas[0];
    hallazgos++;
    if (vistos.has(id)) errores.push(`${id}: id repetido`);
    vistos.add(id);
    if (celdas.length !== 6 || celdas.some((c) => c === "")) errores.push(`${id}: faltan columnas o hay celdas vacías (hacen falta 6)`);
    else {
      if (!SEVERIDADES.includes(celdas[2])) errores.push(`${id}: severidad «${celdas[2]}» no válida`);
      if (!BLOQUE.test(celdas[5])) errores.push(`${id}: el bloque «${celdas[5]}» no es b2 a b10 ni «propuesta»`);
    }
  }
  if (hallazgos < MINIMO) errores.push(`Hay ${hallazgos} hallazgos y hacen falta al menos ${MINIMO}`);
  return { errores, hallazgos };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const { errores, hallazgos } = comprobarAuditoria(readFileSync(process.argv[2] ?? "docs/auditoria-ux.md", "utf8"));
    if (errores.length) {
      console.error(errores.join("\n"));
      process.exit(1);
    }
    console.log(`Auditoría OK: ${hallazgos} hallazgos`);
  } catch (error) {
    console.error(`Error: ${error.message}`);
    process.exit(1);
  }
}
