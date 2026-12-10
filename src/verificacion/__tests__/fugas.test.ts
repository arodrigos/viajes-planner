import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { asegurarSinFugas, detectarFugas } from "../fugas";

// b10-ac2 (#241): fixtures a mano a partir de un call log de Playwright con la
// forma real, con valores inventados.
const CALL_LOG = [
  "Error: apiRequestContext.get: Request failed",
  "Call log:",
  "  - → GET https://ejemplo.vercel.app/api/plan?x-vercel-protection-bypass=abc123&x-vercel-set-bypass-cookie=true",
  "  -   user-agent: Playwright",
  "  -   cookie: _vercel_jwt=eyJhbGciOi; sb-ihgounrvbggdowbdtzrr-auth-token=base64-abc",
].join("\n");

describe("detectarFugas", () => {
  it("detecta los tres patrones en un call log", () => {
    expect(detectarFugas(CALL_LOG).sort()).toEqual(["sb-auth-token", "vercel-bypass", "vercel-jwt"]);
  });

  it.each([
    ["JSON escapado", JSON.stringify({ log: 'cookie: sb-abcdefgh-auth-token=x; _vercel_jwt=1' })],
    ["codificado en URL", "https://x.test/?a=sb-abc-auth-token%3Dx&b=%5Fvercel%5Fjwt%3D1&c=X%2DVercel%2DProtection%2DBypass"],
    ["partido por saltos de línea de log", "x-vercel-prot\n  - ection-bypass: s\nsb-abc-au\n  - th-token=1\n_vercel_\r\n  - jwt=1"],
    ["mayúsculas", "SB-ABC-AUTH-TOKEN _VERCEL_JWT= X-Vercel-Protection-Bypass"],
    ["unicode escapado", String.raw`_vercel_jwt=1`],
  ])("detecta %s", (_n, texto) => {
    expect(detectarFugas(texto).length).toBeGreaterThan(0);
  });

  it("no da falso positivo con «auth-token» suelto ni con texto de ayuda", () => {
    expect(detectarFugas("Pega el auth-token que te damos; el prefijo sb- no se comparte")).toEqual([]);
    expect(detectarFugas("")).toEqual([]);
    expect(detectarFugas("año ñ 😀 sin nada")).toEqual([]);
  });

  it("invariante: cualquier ref, relleno y mayúsculas se detecta", () => {
    const ref = fc.stringMatching(/^[a-z0-9]{1,24}$/);
    fc.assert(
      fc.property(fc.string(), ref, fc.string(), fc.boolean(), (antes, r, despues, mayus) => {
        const marca = `sb-${r}-auth-token`;
        const texto = `${antes.replace(/[\r\n]/g, " ")}${mayus ? marca.toUpperCase() : marca}${despues}`;
        return detectarFugas(texto).includes("sb-auth-token");
      }),
    );
    fc.assert(
      fc.property(fc.string(), fc.constantFrom("_vercel_jwt=", "x-vercel-protection-bypass"), fc.string(), (a, m, b) =>
        detectarFugas(`${a.replace(/[\r\n]/g, " ")}${m}${b}`).length > 0,
      ),
    );
  });
});

describe("asegurarSinFugas", () => {
  it("lanza sin copiar el valor y deja pasar lo limpio", () => {
    expect(() => asegurarSinFugas("todo bien", "log")).not.toThrow();
    expect(() => asegurarSinFugas(CALL_LOG, "log")).toThrow(/log.*vercel-jwt/);
    try {
      asegurarSinFugas(CALL_LOG, "log");
    } catch (e) {
      expect(String(e)).not.toContain("eyJhbGciOi");
    }
  });
});
