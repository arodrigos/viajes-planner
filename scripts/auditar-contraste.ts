import { readFileSync } from "node:fs";
import { join } from "node:path";
import { auditarCss } from "./lib/contraste";

// Informe de contraste de todos los pares de globals.css. Sale con 1 si algún
// par queda por debajo del umbral (b4: ya es bloqueante).
const css = readFileSync(join(import.meta.dirname, "..", "src", "app", "globals.css"), "utf8");
const filas = auditarCss(css);
console.log(JSON.stringify(filas, null, 2));
const falla = filas.filter((f) => !f.cumple);
console.error(`${filas.length} pares auditados, ${falla.length} por debajo del umbral: ${falla.map((f) => `${f.par} (${f.modo}, ${f.ratio ?? "sin resolver"})`).join("; ")}`);
if (falla.length > 0) process.exitCode = 1;
