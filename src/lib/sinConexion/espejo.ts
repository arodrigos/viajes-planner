import type { OperacionCola } from "./colaSalida";
import type { MarcaLocal } from "@/lib/preparativos/vista";

const ESTADOS = ["pendiente", "hecho", "no_hace_falta"];

// Primer pintado de las marcas (#461): el espejo guardado y, encima, lo que aún
// no se ha subido. Para cada elemento manda el pendiente más nuevo; si el espejo
// tiene un sello posterior (el servidor ya aceptó algo más reciente), gana el espejo.
export function leerEspejoConPendientes(espejo: readonly MarcaLocal[], pendientes: readonly OperacionCola[], prefijoClave: string): MarcaLocal[] {
  const salida = new Map(espejo.map((m) => [m.elemento, m]));
  const porRev = [...pendientes].sort((a, b) => a.rev - b.rev);
  for (const op of porRev) {
    if (!op.clave.startsWith(prefijoClave) || op.tipo !== "guardar" || op.estado === "rechazada") continue;
    const cuerpo = op.cuerpo as { estado?: unknown; actualizado_cliente?: unknown } | undefined;
    if (!cuerpo || typeof cuerpo.estado !== "string" || !ESTADOS.includes(cuerpo.estado) || typeof cuerpo.actualizado_cliente !== "string") continue;
    const elemento = op.clave.slice(prefijoClave.length);
    const previa = salida.get(elemento);
    if (previa && previa.actualizado_cliente > cuerpo.actualizado_cliente) continue;
    salida.set(elemento, { elemento, estado: cuerpo.estado as MarcaLocal["estado"], actualizado_cliente: cuerpo.actualizado_cliente });
  }
  return [...salida.values()];
}
