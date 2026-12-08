import { readFileSync } from "node:fs";
import { join } from "node:path";
import { auditarCss } from "./lib/contraste";

// Informe de contraste de todos los pares de globals.css. No bloquea: sale con
// 0 aunque haya pares por debajo del umbral (b4 los corrige y los vuelve test).
const css = readFileSync(join(import.meta.dirname, "..", "src", "app", "globals.css"), "utf8");
const filas = auditarCss(css);
console.log(JSON.stringify(filas, null, 2));
const falla = filas.filter((f) => !f.cumple);
console.error(`${filas.length} pares auditados, ${falla.length} por debajo del umbral: ${falla.map((f) => `${f.par} (${f.modo}, ${f.ratio ?? "sin resolver"})`).join("; ")}`);
