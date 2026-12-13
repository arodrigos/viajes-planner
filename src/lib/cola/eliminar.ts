import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { borrarGastosDelPlan } from "@/lib/gastos/repositorio";
import { borrarMarcasDelPlan } from "@/lib/preparativos/repositorio";
import { borrarReservasDelPlan } from "@/lib/reservas/repositorio";

// borrar-ac2/borrar-ac3: MARCA, nunca borra -la fila, su plan, sus versiones
// y sus paradas siguen existiendo, así que se puede deshacer a mano
// poniendo esta columna a null. El filtro `usuario_id` es la defensa real
// (mismo patrón que listarViajes/obtenerTrabajo: la clave de servicio
// atraviesa RLS, así que el control vive aquí). `is("eliminado_en", null)`
// hace la operación idempotente: una segunda llamada no encuentra fila que
// marcar y devuelve el mismo `false` que un trabajo ajeno, sin distinguir
// los dos casos -que es justo lo que impide confirmar a nadie que un
// identificador existe si no es (ya) suyo.
//
// res-ac6, gas-ac6: lo único que SÍ se borra de verdad son las reservas y los
// gastos y marcas de preparativos del viaje (datos personales nuevos: localizador, horas, hotel, importes). Un ON DELETE CASCADE hacia
// planes nunca salta con el borrado marcado, así que se borran aquí.
//
// B9: primero se MARCA y después se borra. Antes era al revés y, si el marcado
// fallaba, quedaba un viaje vivo sin sus datos. Si el borrado falla, se
// desmarca para que el viaje siga entero y se pueda reintentar. No es una
// transacción SQL a propósito: el job que aplica las migraciones rechaza todo
// `delete from`, así que una función que borrase no llegaría a la base.
// atajo: si fallan el borrado y el desmarcado a la vez, el viaje queda oculto
// con sus datos intactos (no se pierde ni se expone nada); arreglarlo a mano.
export async function eliminarViaje(supabase: SupabaseClient, trabajoId: string, usuarioId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from("trabajos")
    .update({ eliminado_en: new Date().toISOString() })
    .eq("id", trabajoId)
    .eq("usuario_id", usuarioId)
    .is("eliminado_en", null)
    .select("id, plan_id")
    .maybeSingle();
  if (error) throw new Error(`No se pudo eliminar el viaje: ${error.message}`);
  if (!data) return false;
  const planId = data.plan_id as string | null;
  if (planId) {
    try {
      await borrarReservasDelPlan(supabase, planId);
      await borrarGastosDelPlan(supabase, planId);
      await borrarMarcasDelPlan(supabase, planId);
    } catch (causa) {
      await supabase.from("trabajos").update({ eliminado_en: null }).eq("id", trabajoId).eq("usuario_id", usuarioId);
      throw causa;
    }
  }
  return true;
}
