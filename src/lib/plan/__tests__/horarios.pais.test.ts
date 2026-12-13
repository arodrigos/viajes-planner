// @vitest-environment node
import { readFileSync } from "node:fs";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { calcularApertura } from "@/lib/alternativas/encaje";
import { diaParaConflictos } from "@/app/plan/[id]/conflictosVista";
import { aPlanPublico } from "../publico";
import { evaluarDia } from "../conflictos";
import { calcularTiemposDia } from "../tiempos";
import { paisDelDia } from "../pais";
import type { Plan, Parada } from "../tipos";

const FRANJAS = [
  { id: "manana", etiqueta: "Mañana", hora_inicio: "09:00", hora_fin: "13:00" },
  { id: "tarde", etiqueta: "Tarde", hora_inicio: "15:00", hora_fin: "20:00" },
];
const REGLA_PH = "Mo-Su 08:00-20:00; PH off";
const MADRID = { lat: 40.4168, lon: -3.7038 };

function paradaOsm(id: string, franja: string, regla: string, extra: Partial<Parada> = {}, pais: string | null = "es"): Parada {
  return {
    id,
    franja_id: franja,
    nombre: id,
    descripcion: "d",
    duracion_min: 60,
    prioridad: 50,
    procedencia: { fuente: "osm", url: "https://www.openstreetmap.org/node/1" },
    coordenadas: MADRID,
    lugar: { fuente: "osm", id: `osm:${id}`, url: "https://www.openstreetmap.org/node/1", nombre_fuente: id, etiquetas: { opening_hours: regla, ...(pais ? { codigo_pais: pais } : {}) }, resuelto_en: "2027-10-01T00:00:00Z" },
    ...extra,
  };
}
const plan = (fechas: string[], paradas: (i: number) => Parada[]): Plan => ({
  id: "p",
  version: 1,
  destino: "Madrid",
  personas: 2,
  dias: fechas.map((fecha, i) => ({ fecha, franjas: FRANJAS, paradas: paradas(i) })),
});

describe("hor-ac2 (B11): los textos de apertura respetan los festivos", () => {
  const intervalo = { fecha: "2027-10-12", inicio: "10:30", fin: "11:30" };

  it("calcularApertura: con país conocido un festivo con PH off es cerrada; sin país, desconocida", () => {
    expect(calcularApertura(REGLA_PH, intervalo, "Europe/Madrid", "es").estado).toBe("cerrada");
    expect(calcularApertura(REGLA_PH, intervalo, "Europe/Madrid").estado).toBe("desconocida");
    expect(calcularApertura(REGLA_PH, { ...intervalo, fecha: "2027-10-13" }, "Europe/Madrid", "es").estado).toBe("abierta");
    // Una regla sin festivos no necesita país.
    expect(calcularApertura("Mo-Su 10:00-18:00", intervalo, "Europe/Madrid").estado).toBe("abierta");
  });

  it("la tarjeta no dice «Abierto durante la visita» y la alternativa no dice «Abre a esa hora» el 12/10/2027", () => {
    const alternativa = { nombre: "Galería", descripcion: "d", motivo: "m", duracion_min: 60, categoria: "museo" as const, origen: "modelo" as const, coordenadas: MADRID, lugar: paradaOsm("alt", "manana", REGLA_PH).lugar };
    const p = plan(["2027-10-12"], () => [paradaOsm("m", "manana", REGLA_PH, { categoria: "museo", alternativas: [alternativa] })]);
    const publico = aPlanPublico(p).dias[0].paradas[0];
    expect(publico.horario?.apertura).not.toBe("Abierto durante la visita");
    expect(publico.horario?.apertura).toBe("Cerrado a esa hora");
    expect(publico.alternativas?.[0].etiquetasEncaje.join("|")).not.toContain("Abre a esa hora");
    // El mismo caso un día normal sí abre: la regla no se descarta entera.
    const normal = aPlanPublico(plan(["2027-10-13"], () => [paradaOsm("m", "manana", REGLA_PH)])).dias[0].paradas[0];
    expect(normal.horario?.apertura).toBe("Abierto durante la visita");
  });
});

describe("hor-ac3 (B4): «Optimizar» y los arreglos usan el perfil y el transporte del plan", () => {
  it("aPlanPublico entrega al navegador las opciones con las que calculó las horas", () => {
    const p = plan(["2027-10-13"], () => [paradaOsm("m", "manana", REGLA_PH)]);
    expect(aPlanPublico(p, "con-bebe", null, ["a-pie"]).calculo).toEqual({ perfil: "con-bebe", transporte: ["a-pie"] });
    expect(aPlanPublico(p).calculo).toEqual({ perfil: null, transporte: null });
  });

  it("invariante: con cualquier perfil y transporte, las opciones públicas reproducen las horas que calculó el servidor", () => {
    const perfiles = fc.constantFrom<string | null>(null, "familiar", "con-bebe", "pareja");
    const transportes = fc.constantFrom<string[] | null>(null, ["a-pie"], ["coche"], ["a-pie", "coche"]);
    const duraciones = fc.array(fc.integer({ min: 15, max: 150 }), { minLength: 1, maxLength: 4 });
    fc.assert(
      fc.property(perfiles, transportes, duraciones, (perfil, transporte, durs) => {
        const p = plan(["2027-10-13"], () => durs.map((d, k) => paradaOsm(`p${k}`, "manana", REGLA_PH, { duracion_min: d, coordenadas: { lat: 40.41 + k * 0.01, lon: -3.7 + k * 0.02 } })));
        const publico = aPlanPublico(p, perfil, null, transporte);
        const { dia, horarios: delServidor } = diaParaConflictos(publico.dias[0] as unknown as Parameters<typeof diaParaConflictos>[0]);
        const opciones = publico.calculo ?? { perfil: null };
        // Sin pasarle los horarios, evaluarDia los recalcula con las opciones: deben coincidir con los del servidor.
        const recalculados = calcularTiemposDia(dia as unknown as Parameters<typeof calcularTiemposDia>[0], opciones).horarios;
        for (const [id, h] of Object.entries(delServidor)) {
          expect({ inicioMin: recalculados[id].inicioMin, finMin: recalculados[id].finMin }).toEqual(h);
        }
        expect(evaluarDia(dia, { opciones }).conflictos).toEqual(evaluarDia(dia, { opciones, horarios: delServidor }).conflictos);
      }),
      { numRuns: 30 },
    );
  });
});

describe("paisDelDia", () => {
  it("la moda de los códigos, sin distinguir mayúsculas, y undefined si ninguno lo trae", () => {
    const con = (c?: string) => ({ lugar: { etiquetas: c ? { codigo_pais: c } : {} } });
    expect(paisDelDia([con("ES"), con("es"), con("pt")])).toBe("es");
    expect(paisDelDia([con(), { }])).toBeUndefined();
    expect(paisDelDia([])).toBeUndefined();
    expect(paisDelDia([con("pt"), con("es")])).toBe("pt");
  });
});

describe("hor-ac4 (T2): las suites de conflictos no fijan el país a mano", () => {
  it.each(["conflictos.test.ts", "conflictos.reservas.test.ts", "arreglos.test.ts"])("%s no contiene countryCode", (fichero) => {
    expect(readFileSync(new URL(`./${fichero}`, import.meta.url), "utf8")).not.toContain("countryCode");
  });
});
