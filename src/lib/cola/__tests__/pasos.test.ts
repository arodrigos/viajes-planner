import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { ETAPAS_GENERACION } from "../etapas";
import { pasoActual, pasosDelTrabajo } from "../pasos";

const conocidos = ["encolado", "en-curso", "pausado", "pausado-por-cuota", "completado", "fallido", "caducado"];

describe("pasosDelTrabajo", () => {
  it("encolado: cuatro pasos y el primero en curso", () => {
    expect(pasosDelTrabajo("encolado").map((p) => p.estado)).toEqual(["en-curso", "pendiente", "pendiente", "pendiente"]);
  });

  it("en curso con la etapa «ubicando las paradas» marca hecho el segundo y en curso el tercero", () => {
    expect(pasosDelTrabajo("en-curso", "ubicando las paradas").map((p) => p.estado)).toEqual(["hecho", "hecho", "en-curso", "pendiente"]);
  });

  it("completado: todos hechos y ninguno en curso", () => {
    expect(pasosDelTrabajo("completado").every((p) => p.estado === "hecho")).toBe(true);
  });

  it("fallido en «guardando»: el último paso queda fallido, los anteriores hechos", () => {
    expect(pasosDelTrabajo("fallido", "guardando").map((p) => p.estado)).toEqual(["hecho", "hecho", "hecho", "fallido"]);
  });

  it("estado desconocido, vacío o con mayúsculas y espacios: no lanza y deja el primero en curso", () => {
    for (const raro of ["", "   ", "ZZZ", undefined, null]) {
      expect(pasosDelTrabajo(raro as string).map((p) => p.estado)).toEqual(["en-curso", "pendiente", "pendiente", "pendiente"]);
    }
    expect(pasosDelTrabajo("  Completado ").every((p) => p.estado === "hecho")).toBe(true);
  });

  it("una etapa con nombre de propiedad del prototipo (valueOf, constructor) no rompe los pasos", () => {
    for (const etapa of ["valueOf", "constructor", "__proto__", "toString"]) {
      expect(pasosDelTrabajo("caducado", etapa).map((p) => p.estado)).toEqual(["fallido", "pendiente", "pendiente", "pendiente"]);
      expect(pasosDelTrabajo("fallido", etapa).map((p) => p.estado)).toEqual(["hecho", "fallido", "pendiente", "pendiente"]);
      expect(pasosDelTrabajo("en-curso", etapa).map((p) => p.estado)).toEqual(["hecho", "en-curso", "pendiente", "pendiente"]);
    }
  });

  it("pasoActual devuelve el número del paso en curso (1 a 4) y el total", () => {
    expect(pasoActual("en-curso", "calculando desplazamientos")).toEqual({ n: 4, de: 4 });
  });

  // Invariante: para cualquier estado y etapa hay 4 pasos con un único en curso,
  // salvo hecho (ninguno) y fallido (ninguno en curso y uno fallido).
  it("invariante: forma estable para cualquier entrada", () => {
    const estados = fc.oneof(fc.constantFrom(...conocidos, "", " ", "  EN-CURSO "), fc.string(), fc.constant(undefined));
    const etapas = fc.oneof(fc.constantFrom(...ETAPAS_GENERACION), fc.string(), fc.constant(null), fc.constant(undefined));
    fc.assert(
      fc.property(estados, etapas, (estado, etapa) => {
        const pasos = pasosDelTrabajo(estado as string, etapa as string | null);
        expect(pasos.length).toBeGreaterThanOrEqual(3);
        expect(pasos.length).toBeLessThanOrEqual(4);
        const norm = String(estado ?? "").trim().toLowerCase();
        const enCurso = pasos.filter((p) => p.estado === "en-curso").length;
        const fallidos = pasos.filter((p) => p.estado === "fallido").length;
        if (norm === "completado") expect(pasos.every((p) => p.estado === "hecho")).toBe(true);
        else if (norm === "fallido" || norm === "caducado") {
          expect(enCurso).toBe(0);
          expect(fallidos).toBe(1);
        } else {
          expect(enCurso).toBe(1);
          expect(fallidos).toBe(0);
        }
      }),
    );
  });
});
