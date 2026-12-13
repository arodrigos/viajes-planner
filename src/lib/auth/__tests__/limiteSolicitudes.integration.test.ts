import { describe, expect, it } from "vitest";
import { barrerSolicitudesCodigo, hashCorreo, permitirSolicitudCodigo } from "@/lib/auth/limiteSolicitudes";
import { clienteDePrueba } from "@/lib/db/clienteDePrueba";

const SUPABASE_URL = process.env.SUPABASE_URL;
const ANON_KEY = process.env.SUPABASE_ANON_KEY;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

// seg-ac2 contra la base real: el límite lo decide la función SQL y la tabla
// solo guarda el hash. Los 60 s no se esperan: se envejecen las filas a mano.
describe.skipIf(!SUPABASE_URL || !ANON_KEY || !SERVICE_KEY)("límite propio de solicitudes de código (seg-ac2)", () => {
  const supabase = clienteDePrueba();
  const nuevoCorreo = () => `limite-codigo-${Date.now()}-${Math.random().toString(36).slice(2)}@ej.com`;

  it("la segunda solicitud en menos de 60 s se rechaza y la tabla no guarda el correo", async () => {
    const correo = nuevoCorreo();
    expect(await permitirSolicitudCodigo(supabase, correo)).toBe(true);
    expect(await permitirSolicitudCodigo(supabase, correo)).toBe(false);

    const hash = hashCorreo(correo, SERVICE_KEY!);
    const { data } = await supabase.from("solicitudes_codigo").select("correo_hash").eq("correo_hash", hash);
    expect(data).toHaveLength(1);
    expect(JSON.stringify(data)).not.toContain("limite-codigo");
  });

  it("la sexta de la hora se rechaza aunque pasaran más de 60 s entre ellas", async () => {
    const correo = nuevoCorreo();
    const hash = hashCorreo(correo, SERVICE_KEY!);
    const hace = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
    await supabase.from("solicitudes_codigo").insert([5, 10, 15, 20, 25].map((m) => ({ correo_hash: hash, creado_en: hace(m) })));
    expect(await permitirSolicitudCodigo(supabase, correo)).toBe(false);
  });

  it("el barrido borra las filas de más de 24 h y respeta las recientes", async () => {
    const vieja = hashCorreo(nuevoCorreo(), SERVICE_KEY!);
    await supabase.from("solicitudes_codigo").insert({ correo_hash: vieja, creado_en: new Date(Date.now() - 25 * 3_600_000).toISOString() });
    const reciente = hashCorreo(nuevoCorreo(), SERVICE_KEY!);
    await supabase.from("solicitudes_codigo").insert({ correo_hash: reciente });
    await barrerSolicitudesCodigo(supabase);
    const contar = async (hash: string) =>
      (await supabase.from("solicitudes_codigo").select("id", { count: "exact", head: true }).eq("correo_hash", hash)).count;
    expect(await contar(vieja)).toBe(0);
    expect(await contar(reciente)).toBe(1);
  });

  it("con la clave anon la tabla no se lee ni se escribe", async () => {
    const anon = clienteDePrueba("anonimo");
    const lectura = await anon.from("solicitudes_codigo").select("id").limit(1);
    expect(lectura.data ?? []).toEqual([]);
    const escritura = await anon.from("solicitudes_codigo").insert({ correo_hash: "a".repeat(64) });
    expect(escritura.error).not.toBeNull();
  });
});
