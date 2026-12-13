// Análisis puro de una lista pegada de sitios (una línea, un sitio). Lo usan a
// la vez la hoja del cliente (vista previa) y el servidor (revalidación): una
// sola función garantiza que lo que se previsualiza es lo que se guarda.
import { extraerDeEnlace } from "./enlaces";
import { NOMBRE_MAX, NOMBRE_MIN, longitud } from "@/lib/plan/sitiosPropios";

export const MAX_PENDIENTES = 20;

// Sitios propios que aún se están buscando, contando lo que el usuario ya ha
// hecho en pantalla y el servidor no ha confirmado (altas provisionales, quitados
// y nombres corregidos). Es lo que cuenta contra el tope de MAX_PENDIENTES.
export function contarPendientes(
  propias: ReadonlyArray<{ id: string; estadoSitio?: string }>,
  quitados: ReadonlySet<string>,
  corregidos: Readonly<Record<string, string>>,
  provisionales: number,
): number {
  const delServidor = propias.filter((p) => !quitados.has(p.id) && (p.estadoSitio === "buscando" || corregidos[p.id] !== undefined)).length;
  return delServidor + provisionales;
}

export type EstadoLinea = "se-anade" | "repetido" | "muy-corto" | "muy-largo" | "enlace-corto" | "enlace-sin-nombre" | "no-cabe";

export interface LineaAnalizada {
  original: string;
  nombre?: string;
  // El nombre salió de un enlace pegado (la hoja lo indica; la URL nunca se guarda).
  delEnlace?: boolean;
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
    let nombre = original.replace(/[\u0000-\u001f\u007f-\u009f\s]+/g, " ").trim().normalize("NFC");
    if (nombre === "") continue;
    const enlace = extraerDeEnlace(original);
    if (enlace && "rechazo" in enlace) {
      lineas.push({ original, estado: enlace.rechazo });
      continue;
    }
    const delEnlace = enlace !== null;
    if (enlace) nombre = enlace.nombre;
    const extra = delEnlace ? { delEnlace } : {};
    const n = longitud(nombre);
    if (n < NOMBRE_MIN) lineas.push({ original, nombre, estado: "muy-corto" });
    else if (n > NOMBRE_MAX) lineas.push({ original, nombre, estado: "muy-largo" });
    else if (vistos.has(clave(nombre))) lineas.push({ original, nombre, ...extra, estado: "repetido" });
    else if (huecos <= 0) lineas.push({ original, nombre, ...extra, estado: "no-cabe" });
    else {
      vistos.add(clave(nombre));
      huecos -= 1;
      lineas.push({ original, nombre, ...extra, estado: "se-anade" });
    }
  }
  return { lineas };
}

// Lo que sigue en el campo tras añadir: las repetidas ya están en el plan y se
// van; las demás (no cupieron o no valían) se conservan para reintentar.
export function lineasQueQuedan(lineas: readonly LineaAnalizada[]): string[] {
  return lineas.filter((l) => l.estado !== "se-anade" && l.estado !== "repetido").map((l) => l.original);
}
