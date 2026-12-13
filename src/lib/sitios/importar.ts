// Análisis puro de una lista pegada de sitios (una línea, un sitio). Lo usan a
// la vez la hoja del cliente (vista previa) y el servidor (revalidación): una
// sola función garantiza que lo que se previsualiza es lo que se guarda.
import { NOMBRE_MAX, NOMBRE_MIN, longitud } from "@/lib/plan/sitiosPropios";

export const MAX_PENDIENTES = 20;

export type EstadoLinea = "se-anade" | "repetido" | "muy-corto" | "muy-largo" | "enlace-corto" | "enlace-sin-nombre" | "no-cabe";

export interface LineaAnalizada {
  original: string;
  nombre?: string;
  estado: EstadoLinea;
}

export interface ContextoImportar {
  existentes: string[];
  pendientes: number;
}

const clave = (nombre: string) => nombre.normalize("NFC").toLowerCase();

export function analizarListaSitios(texto: string, ctx: ContextoImportar): { lineas: LineaAnalizada[] } {
  const vistos = new Set(ctx.existentes.map((e) => clave(e.replace(/\s+/g, " ").trim())));
  let huecos = Math.max(0, MAX_PENDIENTES - ctx.pendientes);
  const lineas: LineaAnalizada[] = [];
  for (const original of texto.split(/\r\n|\r|\n/)) {
    // Los caracteres de control (tabuladores incluidos) se tratan como espacio:
    // el nombre acaba en el prompt del trabajador y en el .ics.
    const nombre = original.replace(/[\u0000-\u001f\u007f-\u009f\s]+/g, " ").trim().normalize("NFC");
    if (nombre === "") continue;
    const n = longitud(nombre);
    if (n < NOMBRE_MIN) lineas.push({ original, nombre, estado: "muy-corto" });
    else if (n > NOMBRE_MAX) lineas.push({ original, nombre, estado: "muy-largo" });
    else if (vistos.has(clave(nombre))) lineas.push({ original, nombre, estado: "repetido" });
    else if (huecos <= 0) lineas.push({ original, nombre, estado: "no-cabe" });
    else {
      vistos.add(clave(nombre));
      huecos -= 1;
      lineas.push({ original, nombre, estado: "se-anade" });
    }
  }
  return { lineas };
}

// Lo que sigue en el campo tras añadir: las repetidas ya están en el plan y se
// van; las demás (no cupieron o no valían) se conservan para reintentar.
export function lineasQueQuedan(lineas: readonly LineaAnalizada[]): string[] {
  return lineas.filter((l) => l.estado !== "se-anade" && l.estado !== "repetido").map((l) => l.original);
}
