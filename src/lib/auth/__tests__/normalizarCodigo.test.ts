import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { normalizarCodigo } from "@/lib/auth/codigoValido";

describe("normalizarCodigo", () => {
  it.each([
    ["48 21 39", "482139"],
    ["482-139\n", "482139"],
    ["", ""],
    ["４８２", ""],
    ["🔒 12 34 🔒", "1234"],
  ])("%j -> %j", (entrada, esperado) => {
    expect(normalizarCodigo(entrada)).toBe(esperado);
  });

  it("invariante: solo dígitos ASCII, en el orden original y como mucho 10", () => {
    const fragmento = fc.oneof(
      fc.string(),
      fc.constantFrom("", " ", "-", "\n", "４８２", "🔒", "áé ñ", "0", "12", "999"),
    );
    fc.assert(
      fc.property(fc.array(fragmento), fc.string({ maxLength: 500 }), (trozos, largo) => {
        for (const entrada of [trozos.join(""), largo]) {
          const salida = normalizarCodigo(entrada);
          expect(salida).toMatch(/^\d{0,10}$/);
          expect(salida).toBe(entrada.replace(/\D/g, "").slice(0, 10));
        }
      }),
    );
  });
});
