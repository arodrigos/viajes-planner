import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { TEXTOS_CRITERIOS as T } from "@/lib/textos/criterios";
import type { CriteriosViaje } from "../tipos";
import { erroresDeCampos } from "../erroresCampo";

const BASE: CriteriosViaje = {
  destino_o_tipo: "Sevilla",
  fechas: { modo: "epoca", epoca: "primavera" },
  dias: 3,
  personas: [{ edad: 30 }, { edad: 4 }],
  perfil: "familiar",
  presupuesto_eur: 1000,
};

describe("erroresDeCampos", () => {
  it("unos criterios completos no dan errores", () => {
    expect(erroresDeCampos(BASE)).toEqual({});
  });

  it("b7-u1: la vuelta anterior a la ida se explica en el campo de fechas", () => {
    const c: CriteriosViaje = { ...BASE, fechas: { modo: "fechas", inicio: "2026-05-10", fin: "2026-05-03" } };
    expect(erroresDeCampos(c)).toEqual({ fechas: T.errorFechasOrden.texto });
  });

  it("una fecha incompleta pide las dos, y la misma fecha de ida y vuelta vale", () => {
    expect(erroresDeCampos({ ...BASE, fechas: { modo: "fechas", inicio: "2026-05-10", fin: "" } }).fechas).toBe(T.errorFechas.texto);
    expect(erroresDeCampos({ ...BASE, fechas: { modo: "fechas", inicio: "2026-05-10", fin: "2026-05-10" } })).toEqual({});
  });

  it("destino vacío o solo espacios, época vacía, días, presupuesto, edad y alojamiento", () => {
    const c: CriteriosViaje = {
      ...BASE,
      destino_o_tipo: "   ",
      fechas: { modo: "epoca", epoca: "" },
      dias: 61,
      presupuesto_eur: 0,
      personas: [{ edad: 121 }],
      alojamiento: { direccion: " " },
    };
    expect(erroresDeCampos(c)).toEqual({
      destino: T.errorDestino.texto,
      fechas: T.errorEpoca.texto,
      dias: T.errorDias.texto,
      presupuesto: T.errorPresupuesto.texto,
      edad: T.errorEdad.texto,
      alojamiento: T.errorAlojamiento.texto,
    });
  });

  // Invariante: lo que el servidor aceptaría (esquema) nunca da error de campo.
  it("para cualquier dato dentro de los límites del producto no hay errores", () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 120 }).filter((s) => s.trim() !== ""),
        fc.integer({ min: 1, max: 60 }),
        fc.array(fc.integer({ min: 0, max: 120 }), { minLength: 1, maxLength: 20 }),
        fc.double({ min: 0.01, max: 1e6, noNaN: true }),
        (destino, dias, edades, presupuesto) => {
          const c: CriteriosViaje = { ...BASE, destino_o_tipo: destino, dias, personas: edades.map((edad) => ({ edad })), presupuesto_eur: presupuesto };
          expect(erroresDeCampos(c)).toEqual({});
        },
      ),
    );
  });
});
