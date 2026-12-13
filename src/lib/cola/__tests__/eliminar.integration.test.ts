import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { clienteDePrueba } from "@/lib/db/clienteDePrueba";
import { eliminarViaje } from "@/lib/cola/eliminar";
import { limpiarPlanes, sembrarPlan } from "@/test-utils/semilla-compartir";
import { usuarioDePrueba, type UsuarioDePrueba } from "@/test-utils/sesiones";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

// dat-ac3 (B9): se marca primero y se borra después; si el borrado falla se desmarca (ver eliminar.test.ts).
describe.skipIf(!SUPABASE_URL || !ANON_KEY)("eliminar_viaje (dat-ac3)", () => {
  const servicio = clienteDePrueba("servicio");
  const planes: string[] = [];
  let a: UsuarioDePrueba;
  let b: UsuarioDePrueba;

  beforeAll(async () => {
    a = await usuarioDePrueba("ci-test-eliminar-duenyo@example.com");
    b = await usuarioDePrueba("ci-test-eliminar-ajeno@example.com");
  });
  afterAll(async () => {
    for (const id of planes) await servicio.from("gastos").delete().eq("plan_id", id);
    await limpiarPlanes(servicio, planes);
  });

  async function viaje(sufijo: string) {
    const id = `plan-elim-${sufijo}-${Date.now()}`;
    planes.push(id);
    await sembrarPlan(servicio, id, a.usuarioId);
    const gasto = await servicio.from("gastos").insert({ id: crypto.randomUUID(), plan_id: id, importe_centimos: 500, categoria: "entradas", fecha: "2027-03-05", actualizado_cliente: "2027-01-01T10:00:00.000Z" });
    expect(gasto.error).toBeNull();
    const { data } = await servicio.from("trabajos").select("id").eq("plan_id", id).single();
    return { planId: id, trabajoId: data!.id as string };
  }
  const gastos = async (id: string) => (await servicio.from("gastos").select("id").eq("plan_id", id)).data ?? [];
  const marcado = async (t: string) => (await servicio.from("trabajos").select("eliminado_en").eq("id", t).single()).data?.eliminado_en;

  it("el dueño: se borran los gastos y se marca el viaje a la vez; repetirlo da false", async () => {
    const v = await viaje("ok");
    expect(await eliminarViaje(servicio, v.trabajoId, a.usuarioId)).toBe(true);
    expect(await gastos(v.planId)).toHaveLength(0);
    expect(await marcado(v.trabajoId)).not.toBeNull();
    expect(await eliminarViaje(servicio, v.trabajoId, a.usuarioId)).toBe(false);
  });

  it("un usuario ajeno no borra nada ni marca nada", async () => {
    const v = await viaje("ajeno");
    expect(await eliminarViaje(servicio, v.trabajoId, b.usuarioId)).toBe(false);
    expect(await gastos(v.planId)).toHaveLength(1);
    expect(await marcado(v.trabajoId)).toBeNull();
  });
});
