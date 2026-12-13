import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

vi.mock("server-only", () => ({}));
import { esMiembroDelTrabajo, exigirDuenyo } from "../propiedad";

// seg-ac3: un id que no es UUID nunca llega a la base (PostgREST contestaría
// con su error de sintaxis de uuid, que acabaría en un 500).
const sesion = { usuarioId: "u", email: "a@b.c" };
const sinConsultas = () => ({ from: vi.fn(() => { throw new Error("no debía consultar"); }) }) as unknown as SupabaseClient;

describe("id que no es UUID", () => {
  it.each(["xyz", "", "1234", "../etc", "00000000-0000-0000-0000-00000000000Z"])("exigirDuenyo(%j) responde 404 sin consultar", async (id) => {
    const r = await exigirDuenyo(sinConsultas(), id, sesion);
    expect(r).toBeInstanceOf(Response);
    expect((r as Response).status).toBe(404);
  });
  it("esMiembroDelTrabajo es false sin consultar", async () => {
    expect(await esMiembroDelTrabajo(sinConsultas(), "xyz", sesion)).toBe(false);
  });
});
