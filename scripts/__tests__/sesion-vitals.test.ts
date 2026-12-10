import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { sinSesionDeApp } from "../lib/sesion-vitals";

const cookie = (name: string) => ({ name, value: "x", domain: "x.vercel.app", path: "/", expires: -1, httpOnly: true, secure: true, sameSite: "Lax" as const });

describe("sinSesionDeApp (b9-ac4: /criterios se mide sin sesión de la app pero detrás de la protección de Vercel)", () => {
  it("conserva la cookie de Vercel y quita la sesión de Supabase y el almacenamiento local", () => {
    const estado = {
      cookies: [cookie("_vercel_jwt"), cookie("sb-abcdefgh-auth-token"), cookie("sb-abcdefgh-auth-token.0")],
      origins: [{ origin: "https://x.vercel.app", localStorage: [{ name: "a", value: "b" }] }],
    };
    const r = sinSesionDeApp(estado);
    expect(r.cookies.map((c) => c.name)).toEqual(["_vercel_jwt"]);
    expect(r.origins).toEqual([]);
  });
  it("sin cookie de Vercel (preview abierta) devuelve un estado vacío, no la sesión entera", () => {
    expect(sinSesionDeApp({ cookies: [cookie("sb-abc-auth-token")], origins: [] })).toEqual({ cookies: [], origins: [] });
  });
  it("invariante: con cualquier nombre de cookie, solo sobreviven las _vercel* y ninguna sb-*-auth-token", () => {
    const nombre = fc.oneof(fc.string(), fc.constantFrom("_vercel_jwt", "SB-x-AUTH-TOKEN", "sb-é😀-auth-token.1", "", "auth-token", "_vercel_sso_nonce"));
    fc.assert(
      fc.property(fc.array(nombre, { maxLength: 8 }), (nombres) => {
        const r = sinSesionDeApp({ cookies: nombres.map(cookie), origins: [] });
        for (const c of r.cookies) {
          expect(c.name.startsWith("_vercel")).toBe(true);
          expect(/^sb-.*-auth-token/i.test(c.name)).toBe(false);
        }
        expect(r.cookies.length).toBe(nombres.filter((n) => n.startsWith("_vercel")).length);
      }),
    );
  });
});
