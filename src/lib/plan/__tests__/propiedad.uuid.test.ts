import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

vi.mock("server-only", () => ({}));
import { esMiembroDelTrabajo, exigirDuenyo } from "../propiedad";

// seg-ac3: un id de trabajo que no es UUID nunca llega a la base (PostgREST
// contestaría con su error de sintaxis de uuid, que acabaría en un 500).
const sesion = { usuarioId: "u", email: "a@b.c" };
const sinConsultas = () => ({ from: vi.fn(() => { throw new Error("no debía consultar"); }) }) as unknown as SupabaseClient;

describe("id que no es UUID", () => {
  // Los ids de plan son base64url (generarIdPlan), no UUID: deben llegar a la consulta.
  it("exigirDuenyo con un id de plan base64url sí consulta", async () => {
    const cliente = sinConsultas();
    await expect(exigirDuenyo(cliente, "Ab-_9xYz0123456789abcd", sesion)).rejects.toThrow("no debía consultar");
  });
  it("esMiembroDelTrabajo es false sin consultar", async () => {
    expect(await esMiembroDelTrabajo(sinConsultas(), "xyz", sesion)).toBe(false);
  });
});
