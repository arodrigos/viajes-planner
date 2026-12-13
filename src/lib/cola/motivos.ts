import { TiempoAgotadoEjecutor, PlanInvalido } from "@/lib/trabajador/ejecutorModelo";

export const MOTIVOS = ["tiempo-agotado", "servicio-externo", "modelo-fallo", "plan-invalido", "intentos-agotados", "datos-invalidos"] as const;
export type MotivoFallo = (typeof MOTIVOS)[number];

// Reintentar un trabajo con estos motivos repetiría el mismo fallo con los
// mismos criterios: la pantalla no ofrece el botón.
export const MOTIVOS_DEFINITIVOS: ReadonlySet<MotivoFallo> = new Set<MotivoFallo>(["plan-invalido", "datos-invalidos"]);

export function esReintentable(motivo: MotivoFallo): boolean {
  return !MOTIVOS_DEFINITIVOS.has(motivo);
}

export const MAX_DETALLE = 500;

// Lo que acaba en la base (ultimo_error) puede acabar en un log o en el
// diagnóstico: fuera rutas, variables de entorno, correos, claves largas y
// todo lo que viaje entre <criterios-usuario> (datos de la familia, también
// de menores). Un bloque sin cerrar se corta hasta el final.
export function sanear(texto: string): string {
  const limpio = texto
    .replace(/<criterios-usuario>[\s\S]*?(?:<\/criterios-usuario>|$)/gi, "[criterios]")
    .replace(/<\/?criterios-usuario>/gi, "")
    .replace(/(?:\/[\w.@~+-]+){2,}\/?/g, "[ruta]")
    .replace(/\b[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+\b/g, "[variable]")
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "[correo]")
    .replace(/[A-Za-z0-9_-]{32,}/g, "[secreto]")
    .replace(/\s+/g, " ")
    .trim();
  // Por puntos de código: char_length de Postgres no cuenta mitades de emoji.
  return Array.from(limpio).slice(0, MAX_DETALLE).join("");
}

function textoDe(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  if (error && typeof error === "object" && typeof (error as { message?: unknown }).message === "string") return (error as { message: string }).message;
  return "fallo desconocido";
}

export interface FalloClasificado {
  motivo: MotivoFallo;
  transitorio: boolean;
  detalle: string;
}

// Solo la cola reintenta (los fetch no): lo transitorio vuelve a encolado con
// espera; lo definitivo, o agotado el tope, queda fallido con su motivo.
export function clasificarFallo(error: unknown): FalloClasificado {
  const detalle = sanear(textoDe(error));
  const nombre = error instanceof Error ? error.name : "";
  const codigo = (error as { code?: unknown } | null)?.code;
  if (error instanceof TiempoAgotadoEjecutor) return { motivo: "tiempo-agotado", transitorio: true, detalle };
  if (error instanceof PlanInvalido) return { motivo: "plan-invalido", transitorio: false, detalle };
  if (codigo === "E2BIG") return { motivo: "datos-invalidos", transitorio: false, detalle };
  if (nombre === "TimeoutError" || nombre === "AbortError" || (error instanceof TypeError && /fetch failed/i.test(detalle))) {
    return { motivo: "servicio-externo", transitorio: true, detalle };
  }
  return { motivo: "modelo-fallo", transitorio: true, detalle };
}
