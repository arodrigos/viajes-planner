// @vitest-environment node
import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { ajustarDia } from "../dias";

describe("cli-ac3 ajustarDia", () => {
  it("nunca sale del rango [1, total] para cualquier entrada", () => {
    fc.assert(
      fc.property(
        fc.oneof(fc.integer({ min: -5, max: 400 }), fc.constantFrom(0, NaN, 1.5, "x", null, undefined)),
        fc.integer({ min: 0, max: 60 }),
        (dia, total) => {
          const r = ajustarDia(dia, total);
          expect(r).toBeGreaterThanOrEqual(1);
          expect(r).toBeLessThanOrEqual(Math.max(total, 1));
        },
      ),
    );
  });
  it("conserva el resumen y un día válido", () => {
    expect(ajustarDia("resumen", 3)).toBe("resumen");
    expect(ajustarDia(2, 3)).toBe(2);
    expect(ajustarDia(5, 3)).toBe(3);
  });
});
