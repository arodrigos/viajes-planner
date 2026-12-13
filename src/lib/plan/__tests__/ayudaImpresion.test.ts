// @vitest-environment node
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { ayudaImpresion, TEXTO_AYUDA_IOS, TEXTO_AYUDA_RESTO, TEXTO_PLAN_B } from "../ayudaImpresion";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const IPAD = "Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const IPADOS_COMO_MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";
const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36";
const WINDOWS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";

describe("ayudaImpresion (imp-ac10)", () => {
  // El esperado sale del criterio: iPhone/iPad → Compartir; el resto → «Guardar como PDF».
  const tabla: [string, string, number | undefined, boolean, "ios" | "resto", boolean][] = [
    ["iPhone Safari", IPHONE, 5, false, "ios", false],
    ["iPad", IPAD, 5, false, "ios", false],
    ["iPadOS como Macintosh táctil", IPADOS_COMO_MAC, 5, false, "ios", false],
    ["Mac sin táctil", IPADOS_COMO_MAC, 0, false, "resto", false],
    ["Mac con maxTouchPoints indefinido", IPADOS_COMO_MAC, undefined, false, "resto", false],
    ["Android Chrome", ANDROID, 5, false, "resto", false],
    ["Windows", WINDOWS, 0, false, "resto", false],
    ["iPhone con la app instalada", IPHONE, 5, true, "ios", true],
    ["iPadOS como Macintosh instalado", IPADOS_COMO_MAC, 5, true, "ios", true],
    ["Android instalado: sin plan B", ANDROID, 5, true, "resto", false],
    ["Windows instalado: sin plan B", WINDOWS, 0, true, "resto", false],
  ];

  it.each(tabla)("%s", (_nombre, userAgent, maxTouchPoints, standalone, plataforma, planB) => {
    const ayuda = ayudaImpresion({ userAgent, maxTouchPoints, standalone });
    expect(ayuda.texto).toBe(plataforma === "ios" ? TEXTO_AYUDA_IOS : TEXTO_AYUDA_RESTO);
    expect(ayuda.planB).toBe(planB);
    expect(ayuda.textoCompleto.includes("¿No se abre el diálogo? Toca «Copiar enlace» y ábrelo en Safari")).toBe(planB);
    expect(TEXTO_PLAN_B).toBe("¿No se abre el diálogo? Toca «Copiar enlace» y ábrelo en Safari");
  });

  it("dice lo que el criterio dice, con las comillas tipográficas", () => {
    expect(TEXTO_AYUDA_IOS).toBe("En el diálogo de imprimir toca Compartir para guardarlo en Archivos o enviarlo");
    expect(TEXTO_AYUDA_RESTO).toBe("Elige “Guardar como PDF” como impresora");
  });

  // Invariante: siempre exactamente una de las dos ayudas, y el plan B solo en iOS instalada.
  it("para cualquier entrada devuelve una de las dos ayudas y el plan B solo en iOS instalado", () => {
    const agentes = fc.oneof(fc.string({ maxLength: 2048 }), fc.constantFrom("", IPHONE, IPAD, IPADOS_COMO_MAC, ANDROID, WINDOWS, "😀 iPhone 😀", "ÁÉÍ iPad  "));
    fc.assert(
      fc.property(agentes, fc.option(fc.integer({ min: 0, max: 10 }), { nil: undefined }), fc.boolean(), (userAgent, maxTouchPoints, standalone) => {
        const ayuda = ayudaImpresion({ userAgent, maxTouchPoints, standalone });
        const esIos = ayuda.texto === TEXTO_AYUDA_IOS;
        expect(esIos || ayuda.texto === TEXTO_AYUDA_RESTO).toBe(true);
        expect(ayuda.planB).toBe(esIos && standalone);
      }),
    );
  });
});
