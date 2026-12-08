import type { SupabaseClient } from "@supabase/supabase-js";
import { guardarGasto } from "@/lib/gastos/repositorio";
import { franjasComoArray } from "@/lib/plan/config-franjas";
import { guardarPlan } from "@/lib/plan/repositorio";
import type { Parada, Plan } from "@/lib/plan/tipos";
import { guardarMarca } from "@/lib/preparativos/repositorio";
import { crearReserva } from "@/lib/reservas/repositorio";
import { contenidoPerfil, type IdPerfil } from "./__fixtures__/perfiles-contenido";

export { contenidoPerfil, PERFILES, PREFIJO_PERFIL } from "./__fixtures__/perfiles-contenido";
export type { ContenidoPerfil, IdPerfil } from "./__fixtures__/perfiles-contenido";

const DIA_MS = 86_400_000;
const sumar = (fecha: string, n: number) => new Date(Date.parse(`${fecha}T00:00:00Z`) + n * DIA_MS).toISOString().slice(0, 10);

const FRANJAS = franjasComoArray("Roma");
function parada(id: string, lat: number): Parada {
  return { id, franja_id: "manana", nombre: `Sitio ${id}`, descripcion: "Descripción de prueba", duracion_min: 60, prioridad: 50, procedencia: { fuente: "propuesto-sin-verificar" }, coordenadas: { lat, lon: 12.49 } };
}

// Siembra el perfil en la pila local (nunca contra DEV) y devuelve el id del plan.
// Idempotente: el id del plan es fijo por perfil y todo lo demás es upsert.
export async function sembrarPerfil(servicio: SupabaseClient, id: IdPerfil, duenyoId: string, inicio = "2027-03-06"): Promise<string> {
  const c = contenidoPerfil(id, inicio);
  const planId = `perfil-prueba-${id}`;
  const plan: Plan = {
    id: planId,
    version: 1,
    destino: c.destino,
    personas: 2,
    dias: Array.from({ length: c.dias }, (_, d) => ({
      fecha: sumar(inicio, d),
      franjas: FRANJAS,
      paradas: [parada(`${id}-${d}-a`, 41.89 + d / 100), parada(`${id}-${d}-b`, 41.9 + d / 100)],
    })),
  };
  await guardarPlan(servicio, plan);
  const previo = await servicio.from("trabajos").select("id").eq("plan_id", planId).maybeSingle();
  if (!previo.data) {
    const { error } = await servicio.from("trabajos").insert({ usuario_id: duenyoId, tipo: "generacion", criterios: { destino_o_tipo: c.destino }, estado: "completado", plan_id: planId });
    if (error) throw new Error(`No se pudo sembrar el trabajo del perfil ${id}: ${error.message}`);
  }
  await servicio.from("reservas").delete().eq("plan_id", planId);
  for (const r of c.reservas) await crearReserva(servicio, planId, r);
  for (const g of c.gastos) await guardarGasto(servicio, planId, g.id, g.entrada);
  for (const m of c.marcas) await guardarMarca(servicio, planId, m.elemento, m.entrada);
  return planId;
}
