// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { tomarSiguienteTrabajo } from "@/lib/cola/tomar";
import { contarFallidos24h, limpiarErroresAntiguos } from "@/lib/cola/fallidos";
import { clienteDePrueba } from "@/lib/db/clienteDePrueba";
import { GET } from "@/app/api/salud/manejador";
import { NextRequest } from "next/server";

const SUPABASE_URL = process.env.SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const DIA_MS = 24 * 60 * 60 * 1000;

describe.skipIf(!SUPABASE_URL || !SERVICE_KEY)("cola: intentos, limpieza y salud (cola-ac2, ac7, ac8, ac9)", () => {
  const supabase = clienteDePrueba();

  beforeEach(async () => {
    await supabase.from("trabajos").delete().neq("id", "00000000-0000-0000-0000-000000000000");
  });

  async function sembrar(extra: Record<string, unknown> = {}): Promise<string> {
    const { data, error } = await supabase.from("trabajos").insert({ tipo: "generacion", criterios: {}, ...extra }).select("id").single();
    if (error || !data) throw new Error(`No se pudo sembrar: ${error?.message}`);
    return data.id as string;
  }
  const vencer = (id: string) => supabase.from("trabajos").update({ tomado_hasta: new Date(Date.now() - 60_000).toISOString() }).eq("id", id);

  it("cola-ac2-c1: tres tomas con el proceso muerto y la cuarta lo da por fallido sin devolverlo", async () => {
    const id = await sembrar();
    for (const esperado of [1, 2, 3]) {
      const tomado = await tomarSiguienteTrabajo(supabase, `w-${esperado}`);
      expect(tomado?.id).toBe(id);
      expect(tomado?.intentos).toBe(esperado);
      await vencer(id);
    }
    expect(await tomarSiguienteTrabajo(supabase, "w-4")).toBeNull();
    const { data } = await supabase.from("trabajos").select("estado, motivo_fallo, fallado_en, intentos").eq("id", id).single();
    expect(data?.estado).toBe("fallido");
    expect(data?.motivo_fallo).toBe("intentos-agotados");
    expect(data?.fallado_en).not.toBeNull();
    expect(data?.intentos).toBe(3);
  });

  it("cola-ac2-c1 (límite): con dos trabajos, la cuarta toma devuelve el otro y falla el agotado en la misma llamada", async () => {
    const agotado = await sembrar({ estado: "en-curso", intentos: 3, tomado_por: "muerto", tomado_hasta: new Date(Date.now() - 60_000).toISOString() });
    const otro = await sembrar();
    const tomado = await tomarSiguienteTrabajo(supabase, "w-5");
    expect(tomado?.id).toBe(otro);
    const { data } = await supabase.from("trabajos").select("estado, motivo_fallo").eq("id", agotado).single();
    expect(data).toEqual({ estado: "fallido", motivo_fallo: "intentos-agotados" });
  });

  it("cola-ac9: renovar_arrendamiento devuelve false si tomado_por no coincide y true si coincide", async () => {
    const id = await sembrar();
    await tomarSiguienteTrabajo(supabase, "dueño");
    const ajeno = await supabase.rpc("renovar_arrendamiento", { p_id: id, p_tomado_por: "otro", p_arrendamiento_min: 10 });
    expect(ajeno.data).toBe(false);
    const propio = await supabase.rpc("renovar_arrendamiento", { p_id: id, p_tomado_por: "dueño", p_arrendamiento_min: 10 });
    expect(propio.data).toBe(true);
  });

  it("cola-ac9: anon no puede ejecutar ninguna de las funciones nuevas", async () => {
    const anon = clienteDePrueba("anonimo");
    const a = await anon.rpc("renovar_arrendamiento", { p_id: "00000000-0000-0000-0000-000000000001", p_tomado_por: "x", p_arrendamiento_min: 10 });
    const b = await anon.rpc("renovar_cerrojo_trabajador", { p_tomado_por: "x", p_ttl_min: 10 });
    expect(a.error).not.toBeNull();
    expect(b.error).not.toBeNull();
  });

  it("cola-ac7: ultimo_error se borra a los 31 días y se conserva a los 29", async () => {
    const viejo = await sembrar({ estado: "fallido", motivo_fallo: "modelo-fallo", ultimo_error: "x", fallado_en: new Date(Date.now() - 31 * DIA_MS).toISOString() });
    const reciente = await sembrar({ estado: "fallido", motivo_fallo: "modelo-fallo", ultimo_error: "x", fallado_en: new Date(Date.now() - 29 * DIA_MS).toISOString() });
    await limpiarErroresAntiguos(supabase);
    const { data } = await supabase.from("trabajos").select("id, ultimo_error, motivo_fallo").in("id", [viejo, reciente]);
    const porId = Object.fromEntries((data ?? []).map((f) => [f.id, f]));
    expect(porId[viejo].ultimo_error).toBeNull();
    expect(porId[viejo].motivo_fallo).toBe("modelo-fallo");
    expect(porId[reciente].ultimo_error).toBe("x");
  });

  it("cola-ac8: salud con Bearer cuenta los fallidos de 24 h por motivo; sin Bearer no los trae", async () => {
    const ahora = Date.now();
    await sembrar({ estado: "fallido", motivo_fallo: "tiempo-agotado", fallado_en: new Date(ahora - 3_600_000).toISOString() });
    await sembrar({ estado: "fallido", motivo_fallo: "tiempo-agotado", fallado_en: new Date(ahora - 7_200_000).toISOString() });
    await sembrar({ estado: "fallido", motivo_fallo: "plan-invalido", fallado_en: new Date(ahora - 3_600_000).toISOString() });
    await sembrar({ estado: "fallido", motivo_fallo: "plan-invalido", fallado_en: new Date(ahora - 2 * DIA_MS).toISOString() });
    expect(await contarFallidos24h(supabase)).toMatchObject({ "tiempo-agotado": 2, "plan-invalido": 1, "modelo-fallo": 0 });

    vi.stubEnv("CRON_SECRET", "secreto-de-prueba");
    try {
      const con = await GET(new NextRequest("http://localhost/api/salud", { headers: { authorization: "Bearer secreto-de-prueba" } }));
      const cuerpo = await con.json();
      expect(cuerpo.fallidos_24h).toMatchObject({ "tiempo-agotado": 2, "plan-invalido": 1 });
      const sin = await GET(new NextRequest("http://localhost/api/salud"));
      expect((await sin.json()).fallidos_24h).toBeUndefined();
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
