// @vitest-environment node
import { describe, expect, it } from "vitest";
import nextConfig, { CABECERAS_SEGURIDAD } from "../../../next.config";

// seg-ac4: lo que next.config publica para todas las rutas (/, /plan/<id>,
// /api/salud). Que el mapa y la ficha sigan cargando lo comprueba el e2e.
describe("cabeceras de seguridad (seg-ac4)", () => {
  it("las cuatro cabeceras tienen el valor del diseño", () => {
    expect(Object.fromEntries(CABECERAS_SEGURIDAD.map((c) => [c.key, c.value]))).toMatchObject({
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "Content-Security-Policy": "frame-ancestors 'none'",
    });
    expect(CABECERAS_SEGURIDAD.map((c) => c.key)).toContain("Permissions-Policy");
  });

  it("se aplican a todas las rutas", async () => {
    const reglas = await nextConfig.headers!();
    const global = reglas.find((r) => r.source === "/:path*");
    expect(global?.headers).toEqual(expect.arrayContaining(CABECERAS_SEGURIDAD));
  });
});
