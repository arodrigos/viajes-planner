import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { MOTIVOS } from "./motivos";

const DIA_MS = 24 * 60 * 60 * 1000;
export const DIAS_RETENCION_ERROR = 30;

// Recuento de los trabajos que pasaron a fallido en las últimas 24 h, por
// motivo (todos los motivos presentes, a cero si no hay): lo que se mira para
// saber si la cola está sana sin abrir la base.
export async function contarFallidos24h(supabase: SupabaseClient, ahora: Date = new Date()): Promise<Record<string, number>> {
  const { data, error } = await supabase
    .from("trabajos")
    .select("motivo_fallo")
    .eq("estado", "fallido")
    .gte("fallado_en", new Date(ahora.getTime() - DIA_MS).toISOString());
  if (error) throw new Error(`No se pudieron contar los fallidos: ${error.message}`);
  const cuentas: Record<string, number> = Object.fromEntries(MOTIVOS.map((m) => [m, 0]));
  for (const fila of data ?? []) {
    const motivo = (fila as { motivo_fallo: string | null }).motivo_fallo;
    if (motivo && motivo in cuentas) cuentas[motivo] += 1;
  }
  return cuentas;
}

// El detalle del error puede arrastrar restos de lo que ve el modelo: pasado
// un mes ya no sirve para diagnosticar y se borra, dejando el motivo.
export async function limpiarErroresAntiguos(supabase: SupabaseClient, ahora: Date = new Date()): Promise<void> {
  const { error } = await supabase
    .from("trabajos")
    .update({ ultimo_error: null })
    .eq("estado", "fallido")
    .not("ultimo_error", "is", null)
    .lt("fallado_en", new Date(ahora.getTime() - DIAS_RETENCION_ERROR * DIA_MS).toISOString());
  if (error) throw new Error(`No se pudo limpiar ultimo_error: ${error.message}`);
}
