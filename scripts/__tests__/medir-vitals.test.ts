import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { construirInforme, mediana, origenDe } from "../lib/informe-vitals";

const PROHIBIDO = /_vercel_jwt|x-vercel-protection-bypass|sb-[\s\S]*-auth-token|cookie|authorization/i;

describe("informe de vitals", () => {
  it("la mediana de corridas es el valor central (par: media de los dos centrales)", () => {
    expect(mediana([300, 100, 200])).toBe(200);
    expect(mediana([100, 200, 300, 400])).toBe(250);
    expect(mediana([])).toBeNull();
  });
  it("de la URL solo queda el origen", () => {
    expect(origenDe("https://viajes.vercel.app/plan/x?x-vercel-protection-bypass=abc#h")).toBe("https://viajes.vercel.app");
    expect(origenDe("no es una url")).toBe("origen-no-valido");
  });
  it("invariante: sea cual sea la URL y el texto de atribución, el JSON no lleva credenciales", () => {
    const peligroso = fc.oneof(
      fc.string(),
      fc.constantFrom("_vercel_jwt=1", "x-vercel-protection-bypass", "sb-abc-auth-token", "SB-x-AUTH-TOKEN", "Cookie: a=b", "Authorization: Bearer x", "CoCookieokie", "sb-sb--auth-token-auth-token", "año ñ 😀 ", "", "a b"),
      fc.tuple(fc.string(), fc.constantFrom("_vercel_jwt", "Cookie", "sb-", "-auth-token", "authorization"), fc.string()).map(([a, b, c]) => a + b + c),
    );
    fc.assert(
      fc.property(fc.array(peligroso, { maxLength: 4 }), peligroso, peligroso, (urls, el, inter) => {
        const informe = construirInforme({
          urlBase: `https://x.vercel.app/${urls.join("?")}`,
          commit: el,
          medidas: urls.map((u) => ({ ruta: `/${u}`, perfil: u, viewport: "360x640" as const, corridas: [{ lcp_ms: 1, cls: 0, inp_ms: null, lcp_elemento: el, inp_interaccion: inter, cls_origen: u }] })),
        });
        expect(PROHIBIDO.test(JSON.stringify(informe))).toBe(false);
      }),
      { numRuns: 300 },
    );
  });
  it("calcula la mediana de cada métrica y deja inp null si ninguna corrida lo midió", () => {
    const informe = construirInforme({
      urlBase: "https://x.vercel.app/",
      commit: "abc",
      medidas: [{ ruta: "/viajes", perfil: "largo", viewport: "360x640", corridas: [{ lcp_ms: 2000, cls: 0.1, inp_ms: null }, { lcp_ms: 1000, cls: 0, inp_ms: null }, { lcp_ms: 3000, cls: 0.05, inp_ms: null }] }],
    });
    expect(informe.medidas[0].mediana).toEqual({ lcp_ms: 2000, cls: 0.05, inp_ms: null });
    expect(informe.medidas[0].corridas).toBe(3);
  });
});
