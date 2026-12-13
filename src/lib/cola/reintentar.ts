import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { crearConLimite } from "./crear";
import { LIMITE_TRABAJOS_POR_HORA } from "./config";
import { esReintentable, type MotivoFallo } from "./motivos";

export type ResultadoReintento =
  | { estado: "creado"; trabajoId: string }
  | { estado: "no-existe" }
  | { estado: "no-reintentable" }
  | { estado: "ya-reintentado"; trabajoId: string }
  | { estado: "limite"; reintentarDesde: string };

// Solo el dueño, solo un fallido con motivo reintentable y una sola vez. El
// trabajo nuevo sale con contador a cero y los mismos criterios y plan, por
// la misma función con límite que usa POST /api/plan.
export async function reintentarTrabajo(supabase: SupabaseClient, id: string, usuarioId: string): Promise<ResultadoReintento> {
  const { data, error } = await supabase
    .from("trabajos")
    .select("id, estado, motivo_fallo, criterios, plan_id, inviable")
    .eq("id", id)
    .eq("usuario_id", usuarioId)
    .is("eliminado_en", null)
    .maybeSingle();
  if (error) throw new Error(`No se pudo leer el trabajo: ${error.message}`);
  if (!data) return { estado: "no-existe" };

  const motivo = data.motivo_fallo as MotivoFallo | null;
  // Un descartado por inviable no es un fallo del sistema: se cambia el viaje, no se reintenta.
  if (data.estado !== "fallido" || data.inviable || (motivo && !esReintentable(motivo))) return { estado: "no-reintentable" };

  const previo = await reintentoDe(supabase, id);
  if (previo) return { estado: "ya-reintentado", trabajoId: previo };

  const r = await crearConLimite(supabase, usuarioId, data.criterios, { planId: data.plan_id as string | null, reintentoDe: id });
  if (r.estado === "creado") return { estado: "creado", trabajoId: r.id };
  if (r.estado === "ya-reintentado") {
    // La otra petición simultánea ya creó el suyo: se devuelve ese.
    const nuevo = await reintentoDe(supabase, id);
    if (nuevo) return { estado: "ya-reintentado", trabajoId: nuevo };
    throw new Error("El reintento se rechazó como duplicado pero no hay trabajo nuevo");
  }
  return { estado: "limite", reintentarDesde: await horaDeLiberacion(supabase, usuarioId) };
}

async function reintentoDe(supabase: SupabaseClient, id: string): Promise<string | null> {
  const { data, error } = await supabase.from("trabajos").select("id").eq("reintento_de", id).maybeSingle();
  if (error) throw new Error(`No se pudo leer el reintento: ${error.message}`);
  return (data?.id as string | undefined) ?? null;
}

// El límite es de ventana deslizante de una hora: se libera un hueco cuando el
// trabajo más antiguo de los últimos LIMITE cumple la hora.
async function horaDeLiberacion(supabase: SupabaseClient, usuarioId: string): Promise<string> {
  const desde = new Date(Date.now() - 3_600_000).toISOString();
  const { data, error } = await supabase
    .from("trabajos")
    .select("creado_en")
    .eq("usuario_id", usuarioId)
    .gte("creado_en", desde)
    .order("creado_en", { ascending: false })
    .limit(LIMITE_TRABAJOS_POR_HORA);
  if (error) throw new Error(`No se pudo calcular la hora del límite: ${error.message}`);
  const masAntiguo = data && data.length > 0 ? new Date(data[data.length - 1].creado_en as string).getTime() : Date.now();
  return new Date(masAntiguo + 3_600_000).toISOString();
}
