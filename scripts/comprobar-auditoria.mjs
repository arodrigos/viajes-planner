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

// --final (b10): cada hallazgo con su estado, la tabla de vitals con «antes» y
// «después» y al menos 8 propuestas con valor, esfuerzo y riesgo.
const MINIMO_PROPUESTAS = 8;

export function comprobarFinal(texto) {
  const errores = [];
  const estados = new Map();
  for (const linea of (seccion(texto, "Estado de los hallazgos") ?? "").split("\n")) {
    if (!/^\|\s*UX-\d+/.test(linea)) continue;
    const celdas = linea.split("|").slice(1, -1).map((c) => c.trim());
    estados.set(celdas[0], celdas[1] ?? "");
  }
  for (const linea of (seccion(texto, "Hallazgos") ?? "").split("\n")) {
    const id = /^\|\s*(UX-\d+)/.exec(linea)?.[1];
    if (!id) continue;
    const estado = estados.get(id);
    if (!estado) errores.push(`${id}: sin estado en «Estado de los hallazgos»`);
    else if (!/^(corregido en el PR #\d+|propuesta)\b/.test(estado)) errores.push(`${id}: el estado «${estado}» no es «corregido en el PR #n» ni «propuesta»`);
  }
  const vitals = seccion(texto, "Vitals y axe, antes y después") ?? "";
  if (!/\|[^\n]*antes[^\n]*\|[^\n]*después/i.test(vitals)) errores.push("Falta la tabla de vitals con las columnas «antes» y «después»");
  // Una celda «sin medir» es un hueco, no una cifra: --final no cierra con ella (ni en la tabla ni en la línea de axe).
  if (/sin medir/i.test(vitals)) errores.push("La sección «Vitals y axe, antes y después» todavía dice «sin medir»: hacen falta medidas reales");
  const propuestas = (seccion(texto, "Propuestas no construidas") ?? "").split("\n").filter((l) => /^- /.test(l));
  const completas = propuestas.filter((l) => /valor:/i.test(l) && /esfuerzo:/i.test(l) && /riesgo:/i.test(l));
  if (completas.length < MINIMO_PROPUESTAS) errores.push(`Hay ${completas.length} propuestas con valor, esfuerzo y riesgo y hacen falta ${MINIMO_PROPUESTAS}`);
  return { errores };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const args = process.argv.slice(2);
    const final = args.includes("--final");
    const texto = readFileSync(args.find((a) => a !== "--final") ?? "docs/auditoria-ux.md", "utf8");
    const { errores, hallazgos } = comprobarAuditoria(texto);
    if (final) errores.push(...comprobarFinal(texto).errores);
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
