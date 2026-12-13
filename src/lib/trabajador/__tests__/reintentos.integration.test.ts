// @vitest-environment node
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clienteDePrueba } from "@/lib/db/clienteDePrueba";
import type { CriteriosViaje } from "@/lib/criterios/tipos";
import { crearFuenteLugaresGrabada } from "@/lib/lugares/fuenteGrabada";
import { tomarSiguienteTrabajo } from "@/lib/cola/tomar";
import { crearEjecutorClaudeCode } from "../ejecutorClaudeCode";
import { LimiteDeUsoAlcanzado, PlanInvalido, type EjecutorModelo } from "../ejecutorModelo";
import { procesarTrabajo } from "../procesarTrabajo";
import { tick } from "../tick";

const SUPABASE_URL = process.env.SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const SCRIPT = path.join(import.meta.dirname, "__fixtures__", "ejecutor-colgado.sh");
const FUENTE_LUGARES_SIN_RED = crearFuenteLugaresGrabada({ destinos: {}, nominatim: {} });
const CRITERIOS: CriteriosViaje = {
  destino_o_tipo: "Sevilla",
  fechas: { modo: "epoca", epoca: "otoño" },
  dias: 5,
  personas: [{ edad: 8 }, { edad: 38 }, { edad: 36 }, { edad: 9 }],
  perfil: "familiar",
  presupuesto_eur: 2000,
};

function vivo(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

describe.skipIf(!SUPABASE_URL || !SERVICE_KEY)("trabajador: un trabajo nunca se queda en curso (cola-ac1, ac3, ac5, ac8)", () => {
  const supabase = clienteDePrueba();
  const carpetas: string[] = [];

  beforeEach(async () => {
    await supabase.from("cerrojo_trabajador").update({ tomado_por: null, tomado_hasta: null }).eq("id", 1);
    await supabase.from("trabajos").delete().neq("id", "00000000-0000-0000-0000-000000000000");
    // Sin planes pendientes el barrido del tick no sale a la red.
    await supabase.from("planes").delete().neq("id", "00000000-0000-0000-0000-000000000000");
  });
  afterEach(() => {
    vi.restoreAllMocks();
    carpetas.splice(0).forEach((c) => rmSync(c, { recursive: true, force: true }));
  });

  async function sembrar(criterios: CriteriosViaje = CRITERIOS): Promise<string> {
    const { data, error } = await supabase.from("trabajos").insert({ tipo: "generacion", criterios }).select("id").single();
    if (error || !data) throw new Error(`No se pudo sembrar: ${error?.message}`);
    return data.id as string;
  }
  const leer = async (id: string) =>
    (await supabase.from("trabajos").select("estado, intentos, motivo_fallo, fallado_en, reintento_no_antes_de, ultimo_error, tomado_por").eq("id", id).single()).data;

  it("cola-ac1-c1: tres ticks con el ejecutor colgado dejan encolado, encolado y fallido por tiempo-agotado sin procesos vivos", async () => {
    const id = await sembrar();
    const dir = mkdtempSync(path.join(tmpdir(), "reintentos-"));
    carpetas.push(dir);
    const fichero = path.join(dir, "pids");
    const ejecutor = crearEjecutorClaudeCode({
      timeoutMs: 2000,
      construir: () => ({ comando: "bash", argumentos: [SCRIPT, fichero], entorno: { PATH: process.env.PATH ?? "" }, cwd: dir }),
    });
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);

    for (const intentos of [1, 2, 3]) {
      const inicio = Date.now();
      await tick(supabase, { ejecutor, directorio: dir, fuenteLugares: FUENTE_LUGARES_SIN_RED, esperaOciosaMs: 0, intervaloOciosoMs: 0, esperaReintentoMs: () => 60_000 });
      expect(Date.now() - inicio).toBeLessThan(15_000);
      const [hijo, nieto] = readFileSync(fichero, "utf8").trim().split(" ").map(Number);
      expect(vivo(hijo) || vivo(nieto)).toBe(false);
      const fila = await leer(id);
      expect(fila?.intentos).toBe(intentos);
      if (intentos < 3) {
        expect(fila?.estado).toBe("encolado");
        expect(new Date(fila?.reintento_no_antes_de as string).getTime()).toBeGreaterThan(Date.now());
        // El siguiente tick no esperaría un minuto de verdad.
        await supabase.from("trabajos").update({ reintento_no_antes_de: null }).eq("id", id);
      } else {
        expect(fila?.estado).toBe("fallido");
        expect(fila?.motivo_fallo).toBe("tiempo-agotado");
        expect(fila?.fallado_en).not.toBeNull();
      }
    }

    // cola-ac8: una línea JSON por paso a fallido, sin criterios.
    const lineas = log.mock.calls.map((c) => String(c[0])).filter((l) => l.includes("trabajo-fallido"));
    expect(lineas).toHaveLength(1);
    expect(JSON.parse(lineas[0])).toEqual({ evento: "trabajo-fallido", trabajo_id: id, motivo: "tiempo-agotado", intentos: 3 });
  }, 60_000);

  it("cola-ac3: un límite de uso pausa el trabajo sin gastar intento", async () => {
    const id = await sembrar();
    const ejecutor: EjecutorModelo = {
      async invocar() {
        throw new LimiteDeUsoAlcanzado(new Date(Date.now() + 3_600_000).toISOString(), null);
      },
    };
    const tomado = await tomarSiguienteTrabajo(supabase, "w");
    expect(tomado?.intentos).toBe(1);
    const r = await procesarTrabajo(supabase, { id, plan_id: null, criterios: CRITERIOS, intentos: 1, max_intentos: 3 }, { ejecutor, directorio: tmpdir(), fuenteLugares: FUENTE_LUGARES_SIN_RED, tomadoPor: "w" });
    expect(r.estado).toBe("pausado-por-cuota");
    const fila = await leer(id);
    expect(fila?.estado).toBe("pausado-por-cuota");
    expect(fila?.intentos).toBe(0);
  });

  it("cola-ac3: una salida inválida contra el esquema deja fallido al primer intento, sin reencolar", async () => {
    const id = await sembrar();
    const ejecutor: EjecutorModelo = { invocar: async () => ({ texto: "esto no es JSON" }) };
    await tomarSiguienteTrabajo(supabase, "w");
    const r = await procesarTrabajo(supabase, { id, plan_id: null, criterios: CRITERIOS, intentos: 1, max_intentos: 3 }, { ejecutor, directorio: tmpdir(), fuenteLugares: FUENTE_LUGARES_SIN_RED, tomadoPor: "w" });
    expect(r.estado).toBe("fallido");
    const fila = await leer(id);
    expect(fila).toMatchObject({ estado: "fallido", motivo_fallo: "plan-invalido", intentos: 1 });
    expect(fila?.fallado_en).not.toBeNull();
  });

  // dat-ac1: un JSON bien formado que no cubre los días pedidos no se guarda.
  const CRITERIOS_14_17: CriteriosViaje = { ...CRITERIOS, fechas: { modo: "fechas", inicio: "2027-06-14", fin: "2027-06-17" }, dias: 4 };
  const respuestaConFechas = (fechas: string[]) =>
    JSON.stringify({
      dias: fechas.map((fecha) => ({
        fecha,
        paradas: [{ franja_id: "manana", nombre: "Catedral de Sevilla", descripcion: "Visita guiada", duracion_min: 90, prioridad: 80 }],
      })),
    });

  it.each([
    ["3 días para un viaje del 14 al 17", ["2027-06-14", "2027-06-15", "2027-06-16"]],
    ["4 días con fechas que no son las pedidas", ["2027-06-20", "2027-06-21", "2027-06-22", "2027-06-23"]],
  ])("dat-ac1: %s deja fallido con plan-invalido al primer intento y sin plan guardado", async (_titulo, fechas) => {
    const id = await sembrar(CRITERIOS_14_17);
    let llamadas = 0;
    const ejecutor: EjecutorModelo = {
      invocar: async () => {
        llamadas += 1;
        return { texto: respuestaConFechas(fechas) };
      },
    };
    await tomarSiguienteTrabajo(supabase, "w");
    const r = await procesarTrabajo(supabase, { id, plan_id: null, criterios: CRITERIOS_14_17, intentos: 1, max_intentos: 3 }, { ejecutor, directorio: tmpdir(), fuenteLugares: FUENTE_LUGARES_SIN_RED, tomadoPor: "w" });
    expect(r.estado).toBe("fallido");
    // El único reintento es el de corregir al modelo dentro de la misma pasada.
    expect(llamadas).toBe(2);
    const fila = await leer(id);
    expect(fila).toMatchObject({ estado: "fallido", motivo_fallo: "plan-invalido", intentos: 1 });
    const { count } = await supabase.from("planes").select("id", { count: "exact", head: true });
    expect(count).toBe(0);
  });

  it("cola-ac3: un E2BIG es definitivo (datos-invalidos) al primer intento", async () => {
    const id = await sembrar();
    const ejecutor: EjecutorModelo = {
      invocar: async () => {
        throw Object.assign(new Error("spawn E2BIG"), { code: "E2BIG" });
      },
    };
    await tomarSiguienteTrabajo(supabase, "w");
    await procesarTrabajo(supabase, { id, plan_id: null, criterios: CRITERIOS, intentos: 1, max_intentos: 3 }, { ejecutor, directorio: tmpdir(), fuenteLugares: FUENTE_LUGARES_SIN_RED, tomadoPor: "w" });
    expect(await leer(id)).toMatchObject({ estado: "fallido", motivo_fallo: "datos-invalidos" });
  });

  it("cola-ac6: lo que llega a ultimo_error va saneado", async () => {
    const id = await sembrar();
    const ejecutor: EjecutorModelo = {
      invocar: async () => {
        throw new PlanInvalido("fallo en /home/viajes-trabajador/.claude con <criterios-usuario>Ana Pérez, 7 años</criterios-usuario> y SUPABASE_SERVICE_ROLE_KEY");
      },
    };
    await tomarSiguienteTrabajo(supabase, "w");
    await procesarTrabajo(supabase, { id, plan_id: null, criterios: CRITERIOS, intentos: 1, max_intentos: 3 }, { ejecutor, directorio: tmpdir(), fuenteLugares: FUENTE_LUGARES_SIN_RED, tomadoPor: "w" });
    const fila = await leer(id);
    for (const prohibido of ["/home/viajes-trabajador", "Ana", "SUPABASE_SERVICE_ROLE_KEY", "criterios-usuario"]) {
      expect(fila?.ultimo_error).not.toContain(prohibido);
    }
  });

  it("cola-ac5: renovar entre fases impide que un segundo trabajador tome el trabajo; sin renovar, lo toma", async () => {
    const id = await sembrar();
    await tomarSiguienteTrabajo(supabase, "a");
    // Reloj simulado: cada fase de 4 min se representa adelantando el vencimiento 4 min.
    const adelantar = async (min: number) => {
      const { data } = await supabase.from("trabajos").select("tomado_hasta").eq("id", id).single();
      await supabase.from("trabajos").update({ tomado_hasta: new Date(new Date(data?.tomado_hasta as string).getTime() - min * 60_000).toISOString() }).eq("id", id);
    };
    for (let fase = 0; fase < 3; fase++) {
      await adelantar(4);
      expect(await tomarSiguienteTrabajo(supabase, "b")).toBeNull();
      const r = await supabase.rpc("renovar_arrendamiento", { p_id: id, p_tomado_por: "a", p_arrendamiento_min: 10 });
      expect(r.data).toBe(true);
    }
    await adelantar(11);
    expect((await tomarSiguienteTrabajo(supabase, "b"))?.id).toBe(id);
  });

  it("cola-ac5: un trabajador que ya no es el dueño no cambia ninguna fila", async () => {
    const id = await sembrar();
    await tomarSiguienteTrabajo(supabase, "nuevo");
    const antes = await leer(id);
    const ejecutor: EjecutorModelo = { invocar: vi.fn(async () => ({ texto: "{}" })) };
    const r = await procesarTrabajo(supabase, { id, plan_id: null, criterios: CRITERIOS, intentos: 1, max_intentos: 3 }, { ejecutor, directorio: tmpdir(), fuenteLugares: FUENTE_LUGARES_SIN_RED, tomadoPor: "viejo" });
    expect(r.estado).toBe("arrendamiento-perdido");
    expect(ejecutor.invocar).not.toHaveBeenCalled();
    expect(await leer(id)).toEqual(antes);
  });
});
