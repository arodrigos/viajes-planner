import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { validarCriterios } from "@/lib/criterios/validar";
import { LIMITE_TRABAJOS_POR_HORA } from "./config";

export type ResultadoCrearTrabajo =
  | { estado: "creado"; id: string }
  | { estado: "criterios-invalidos"; errores: string[] }
  | { estado: "limite-superado" };

export type ResultadoCrearConLimite = { estado: "creado"; id: string } | { estado: "limite-superado" } | { estado: "ya-reintentado" };

// Contar e insertar van en una sola función SQL con un bloqueo por usuario
// (crear_trabajo_con_limite): dos peticiones simultáneas ya no pasan las dos
// el límite. Sus excepciones de negocio llegan como el texto del mensaje.
export async function crearConLimite(
  supabase: SupabaseClient,
  usuarioId: string,
  criterios: unknown,
  opciones: { planId?: string | null; reintentoDe?: string | null } = {},
): Promise<ResultadoCrearConLimite> {
  const { data, error } = await supabase.rpc("crear_trabajo_con_limite", {
    p_usuario: usuarioId,
    p_criterios: criterios,
    p_plan: opciones.planId ?? null,
    p_limite: LIMITE_TRABAJOS_POR_HORA,
    p_reintento_de: opciones.reintentoDe ?? null,
  });
  if (error) {
    if (error.message === "limite-por-hora") return { estado: "limite-superado" };
    if (error.message === "ya-reintentado") return { estado: "ya-reintentado" };
    throw new Error(`No se pudo encolar el trabajo: ${error.message}`);
  }
  if (typeof data !== "string") throw new Error("No se pudo encolar el trabajo: sin id devuelto");
  return { estado: "creado", id: data };
}

// acceso-ac3: encolar devuelve identificador al instante y el trabajo queda
// "encolado" desde ese momento — no hay nada más que esperar aquí, el
// trabajador (bloque trabajador) es quien tarda.
export async function crearTrabajoGeneracion(
  supabase: SupabaseClient,
  usuarioId: string,
  criterios: unknown,
): Promise<ResultadoCrearTrabajo> {
  const validacion = validarCriterios(criterios);
  if (!validacion.valido) {
    return { estado: "criterios-invalidos", errores: validacion.errores };
  }
  const r = await crearConLimite(supabase, usuarioId, criterios);
  if (r.estado === "creado") return r;
  return { estado: "limite-superado" };
}
