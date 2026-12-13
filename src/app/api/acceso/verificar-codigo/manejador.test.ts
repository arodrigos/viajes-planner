import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "./manejador";

// seg-ac1: las respuestas de error se deciden antes de hablar con Auth, así
// que no hace falta ningún doble.
const pet = (body: string) => new NextRequest("http://localhost/api/acceso/verificar-codigo", { method: "POST", body, headers: { "content-type": "application/json" } });
afterEach(() => vi.unstubAllEnvs());

describe("POST /api/acceso/verificar-codigo (seg-ac1)", () => {
  it.each([
    ["no JSON", "no-json{"],
    ["email numérico", JSON.stringify({ email: 5, codigo: "123456" })],
    ["sin código", JSON.stringify({ email: "a@b.co" })],
    ["código con formato inválido", JSON.stringify({ email: "a@b.co", codigo: "12" })],
    ["null", "null"],
  ])("%s: 400 peticion-invalida", async (_n, cuerpo) => {
    const r = await POST(pet(cuerpo));
    expect(r.status).toBe(400);
    expect(await r.json()).toEqual({ error: "peticion-invalida" });
  });

  it("sin variables de Supabase: 500 genérico sin nombrarlas", async () => {
    vi.stubEnv("SUPABASE_URL", "");
    vi.stubEnv("SUPABASE_ANON_KEY", "");
    const mal = vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await POST(pet(JSON.stringify({ email: "a@b.co", codigo: "123456" })));
    expect(r.status).toBe(500);
    expect(JSON.stringify(await r.json())).not.toMatch(/SUPABASE/);
    mal.mockRestore();
  });

  it("con la lista blanca vacía: 500 «No se puede pedir el código ahora» sin nombrar la variable", async () => {
    vi.stubEnv("SUPABASE_URL", "http://localhost:54321");
    vi.stubEnv("SUPABASE_ANON_KEY", "anon");
    vi.stubEnv("CORREOS_PERMITIDOS", "");
    const mal = vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await POST(pet(JSON.stringify({ email: "a@b.co", codigo: "123456" })));
    expect(r.status).toBe(500);
    const texto = JSON.stringify(await r.json());
    expect(texto).toContain("No se puede pedir el código ahora");
    expect(texto).not.toContain("CORREOS_PERMITIDOS");
    mal.mockRestore();
  });
});
