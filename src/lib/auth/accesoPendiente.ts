import type { CriteriosViaje } from "@/lib/criterios/tipos";

// Lo pendiente del acceso vive solo en sessionStorage: sobrevive a que el móvil
// descarte la pestaña al ir al correo, pero no queda en el dispositivo tras
// cerrarla (ni va a localStorage ni a la base: lleva edades de menores).
const CLAVE = "viajes:acceso-pendiente";
const VERSION = 1;
// Lo que dura el código de Supabase Auth.
export const CADUCIDAD_ACCESO_PENDIENTE_MS = 3_600_000;

export interface AccesoPendiente {
  criterios: CriteriosViaje;
  correo: string;
  pedidoEn: number;
}

// Modo privado estricto: acceder a sessionStorage puede lanzar. El flujo sigue en memoria.
function almacen(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export function guardarAccesoPendiente(datos: AccesoPendiente): void {
  try {
    almacen()?.setItem(CLAVE, JSON.stringify({ v: VERSION, ...datos }));
  } catch {
    // Cuota o almacenamiento denegado: se pierde solo la recuperación tras recargar.
  }
}

function leerGuardado(): AccesoPendiente | null {
  try {
    const crudo = almacen()?.getItem(CLAVE);
    if (!crudo) return null;
    const x = JSON.parse(crudo) as Record<string, unknown> | null;
    if (!x || x.v !== VERSION) return null;
    const { criterios, correo, pedidoEn } = x;
    if (typeof criterios !== "object" || criterios === null || typeof correo !== "string" || typeof pedidoEn !== "number") return null;
    return { criterios: criterios as CriteriosViaje, correo, pedidoEn };
  } catch {
    return null;
  }
}

export function leerAccesoPendiente(ahora: number): AccesoPendiente | null {
  const guardado = leerGuardado();
  if (!guardado) return null;
  const edad = ahora - guardado.pedidoEn;
  return edad >= 0 && edad < CADUCIDAD_ACCESO_PENDIENTE_MS ? guardado : null;
}

// Para avisar «el código ha caducado» en vez de volver a los criterios sin explicación.
export function accesoPendienteCaducado(ahora: number): boolean {
  const guardado = leerGuardado();
  return guardado !== null && ahora - guardado.pedidoEn >= CADUCIDAD_ACCESO_PENDIENTE_MS;
}

export function borrarAccesoPendiente(): void {
  try {
    almacen()?.removeItem(CLAVE);
  } catch {
    // Nada que borrar si no hay almacenamiento.
  }
}
