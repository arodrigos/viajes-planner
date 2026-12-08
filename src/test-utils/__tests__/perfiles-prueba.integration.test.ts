import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { clienteDePrueba } from "@/lib/db/clienteDePrueba";
import { contenidoPerfil, PERFILES, sembrarPerfil } from "../perfiles-prueba";

const SUPABASE_URL = process.env.SUPABASE_URL;

// b1-ac2: los tres perfiles quedan en la pila local con los recuentos del
// contrato, y sembrar otra vez no duplica nada.
describe.skipIf(!SUPABASE_URL)("perfiles de prueba en la pila local (b1-ac2)", () => {
  it("siembra cada perfil con sus recuentos y es idempotente", async () => {
    const servicio = clienteDePrueba("servicio");
    const creado = await servicio.auth.admin.createUser({ email: `perfiles-${randomUUID()}@example.test`, email_confirm: true });
    if (creado.error) throw new Error(`No se pudo crear el usuario de prueba: ${creado.error.message}`);
    const duenyo = creado.data.user.id;
    for (const id of PERFILES) {
      await sembrarPerfil(servicio, id, duenyo);
      const planId = await sembrarPerfil(servicio, id, duenyo);
      const esperado = contenidoPerfil(id, "2027-03-06");
      for (const [tabla, n] of [["reservas", esperado.reservas.length], ["gastos", esperado.gastos.length], ["preparativos_marcas", esperado.marcas.length]] as const) {
        const { count } = await servicio.from(tabla).select("*", { count: "exact", head: true }).eq("plan_id", planId);
        expect(count, `${tabla} de ${id}`).toBe(n);
      }
      const { count: trabajos } = await servicio.from("trabajos").select("*", { count: "exact", head: true }).eq("plan_id", planId);
      expect(trabajos).toBe(1);
    }
  });
});
