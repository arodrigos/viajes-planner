// @vitest-environment jsdom
import fc from "fast-check";
import { beforeEach, describe, expect, it } from "vitest";
import { borrarAccesoPendiente, guardarAccesoPendiente, leerAccesoPendiente, type AccesoPendiente } from "@/lib/auth/accesoPendiente";
import type { CriteriosViaje } from "@/lib/criterios/tipos";

const HORA = 3_600_000;
const CLAVE = "viajes:acceso-pendiente";

const criterios = (destino: string, edades: number[]): CriteriosViaje => ({
  destino_o_tipo: destino,
  fechas: { modo: "epoca", epoca: "" },
  dias: 3,
  personas: edades.map((edad) => ({ edad })),
  perfil: "familiar",
  presupuesto_eur: 1000,
});

const pendiente = (destino = "Oporto", edades = [30, 30, 6], correo = "carmen.prueba@example.com", pedidoEn = 1_000): AccesoPendiente => ({
  criterios: criterios(destino, edades),
  correo,
  pedidoEn,
});

beforeEach(() => window.sessionStorage.clear());

describe("accesoPendiente", () => {
  it("guarda en sessionStorage y no en localStorage", () => {
    guardarAccesoPendiente(pendiente());
    expect(window.sessionStorage.getItem(CLAVE)).not.toBeNull();
    expect(window.localStorage.getItem(CLAVE)).toBeNull();
  });

  it("caduca a la hora exacta", () => {
    const x = pendiente();
    guardarAccesoPendiente(x);
    expect(leerAccesoPendiente(x.pedidoEn + HORA - 1)).toEqual(x);
    expect(leerAccesoPendiente(x.pedidoEn + HORA)).toBeNull();
  });

  it.each([
    ["JSON corrupto", "{no es json"],
    ["objeto de otra versión", JSON.stringify({ v: 99, criterios: {}, correo: "a@b.c", pedidoEn: 1 })],
    ["tipos erróneos", JSON.stringify({ v: 1, criterios: null, correo: 3, pedidoEn: "x" })],
  ])("%s -> null sin lanzar", (_n, crudo) => {
    window.sessionStorage.setItem(CLAVE, crudo);
    expect(leerAccesoPendiente(2_000)).toBeNull();
  });

  it("sin clave o con el reloj hacia atrás -> null", () => {
    expect(leerAccesoPendiente(2_000)).toBeNull();
    guardarAccesoPendiente(pendiente(undefined, undefined, undefined, 5_000));
    expect(leerAccesoPendiente(1_000)).toBeNull();
  });

  it("borrar deja siempre null", () => {
    guardarAccesoPendiente(pendiente());
    borrarAccesoPendiente();
    expect(window.sessionStorage.getItem(CLAVE)).toBeNull();
    expect(leerAccesoPendiente(2_000)).toBeNull();
  });

  it("sessionStorage no disponible: no lanza", () => {
    const original = Object.getOwnPropertyDescriptor(window, "sessionStorage")!;
    Object.defineProperty(window, "sessionStorage", { get() { throw new DOMException("denegado", "SecurityError"); }, configurable: true });
    try {
      expect(() => guardarAccesoPendiente(pendiente())).not.toThrow();
      expect(leerAccesoPendiente(2_000)).toBeNull();
      expect(() => borrarAccesoPendiente()).not.toThrow();
    } finally {
      Object.defineProperty(window, "sessionStorage", original);
    }
  });

  it("invariante: lo guardado se lee intacto antes de 1 h y es null desde 1 h", () => {
    const destino = fc.oneof(fc.string({ maxLength: 120 }), fc.constantFrom("Málaga ñandú", "Roma 🍕", "", "a".repeat(120)));
    const correo = fc.constantFrom("Carmen+viaje@Example.com", "a@b.co", "carmen.prueba@example.com");
    fc.assert(
      fc.property(destino, fc.array(fc.integer({ min: 0, max: 17 }), { maxLength: 8 }), correo, fc.integer({ min: 0, max: 2_000_000_000_000 }), fc.integer({ min: 0, max: 2 * HORA }), (d, edades, c, t0, dt) => {
        window.sessionStorage.clear();
        const x = pendiente(d, edades, c, t0);
        guardarAccesoPendiente(x);
        expect(leerAccesoPendiente(t0 + dt)).toEqual(dt < HORA ? x : null);
      }),
    );
  });
});
