// @vitest-environment node
import { describe, expect, it } from "vitest";
import fc from "fast-check";
import type { CriteriosViaje } from "@/lib/criterios/tipos";
import type { Plan } from "../tipos";
import { validarPlanGuardable } from "../validar";

const plan = (fechas: string[]): Plan => ({ id: "p", version: 1, destino: "Lisboa", personas: 2, dias: fechas.map((fecha) => ({ fecha, franjas: [], paradas: [] })) }) as unknown as Plan;
const criterios = (inicio: string, fin: string): CriteriosViaje =>
  ({ destino_o_tipo: "Lisboa", fechas: { modo: "fechas", inicio, fin }, dias: 4, personas: [{ edad: 30 }], perfil: "pareja", presupuesto_eur: 500 }) as CriteriosViaje;

// Fechas consecutivas calculadas a mano, sin Date, para que el esperado no salga del código.
describe("validarPlanGuardable (dat-ac1)", () => {
  it("3 días para un viaje pedido del 14 al 17 (4 días) no es guardable", () => {
    const e = validarPlanGuardable(plan(["2027-06-14", "2027-06-15", "2027-06-16"]), criterios("2027-06-14", "2027-06-17"));
    expect(e).toHaveLength(1);
    expect(e[0].mensaje).toMatch(/4 días/);
  });

  it("fechas que no son las pedidas no son guardables", () => {
    expect(validarPlanGuardable(plan(["2027-06-15", "2027-06-16", "2027-06-17", "2027-06-18"]), criterios("2027-06-14", "2027-06-17"))).not.toHaveLength(0);
  });

  it("fechas salteadas o repetidas no son guardables", () => {
    expect(validarPlanGuardable(plan(["2027-06-14", "2027-06-14", "2027-06-16", "2027-06-17"]), criterios("2027-06-14", "2027-06-17"))).not.toHaveLength(0);
  });

  it("cruce de fin de mes, de año y 29 de febrero bisiesto", () => {
    expect(validarPlanGuardable(plan(["2027-12-30", "2027-12-31", "2028-01-01"]), criterios("2027-12-30", "2028-01-01"))).toEqual([]);
    expect(validarPlanGuardable(plan(["2028-02-28", "2028-02-29", "2028-03-01"]), criterios("2028-02-28", "2028-03-01"))).toEqual([]);
    expect(validarPlanGuardable(plan(["2027-03-27", "2027-03-28", "2027-03-29"]), criterios("2027-03-27", "2027-03-29"))).toEqual([]);
  });

  it("un viaje de 1 día", () => {
    expect(validarPlanGuardable(plan(["2027-06-14"]), criterios("2027-06-14", "2027-06-14"))).toEqual([]);
    expect(validarPlanGuardable(plan([]), criterios("2027-06-14", "2027-06-14"))).not.toHaveLength(0);
  });

  it("modo época: solo cuenta el nº de días pedido", () => {
    const c = { ...criterios("", ""), fechas: { modo: "epoca", epoca: "verano" }, dias: 3 } as CriteriosViaje;
    expect(validarPlanGuardable(plan(["2027-07-01", "2027-07-02", "2027-07-03"]), c)).toEqual([]);
    expect(validarPlanGuardable(plan(["2027-07-01", "2027-07-02"]), c)).not.toHaveLength(0);
  });

  it("invariante (property): guardable si y solo si hay (fin − inicio + 1) días consecutivos desde inicio", () => {
    const inicios = fc.constantFrom("2027-01-01", "2027-02-27", "2028-02-27", "2027-12-29", "2027-03-27", "2027-10-30");
    fc.assert(
      fc.property(inicios, fc.integer({ min: 1, max: 30 }), fc.integer({ min: 0, max: 31 }), fc.integer({ min: -1, max: 1 }), (inicio, n, hay, desvio) => {
        const dia = (base: string, k: number) => new Date(Date.parse(`${base}T00:00:00Z`) + k * 86_400_000).toISOString().slice(0, 10);
        const fechas = Array.from({ length: hay }, (_, k) => dia(inicio, k + (k === hay - 1 ? desvio : 0)));
        const esperado = hay === n && desvio === 0;
        const e = validarPlanGuardable(plan(fechas), criterios(inicio, dia(inicio, n - 1)));
        expect(e.length === 0).toBe(esperado);
      }),
    );
  });
});
