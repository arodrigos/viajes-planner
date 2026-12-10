import fc from "fast-check";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const marcarObsoleto = vi.fn();
const registrarObsoleto = vi.fn();
const exigirDuenyo = vi.fn();
const buscarFicha = vi.fn();

vi.mock("@/lib/auth/sesion", () => ({ requireSesion: async () => ({ usuarioId: "u-1" }) }));
vi.mock("@/lib/db/cliente", () => ({ clienteServicio: () => ({}) }));
vi.mock("@/lib/plan/propiedad", () => ({ exigirDuenyo: (...args: unknown[]) => exigirDuenyo(...args) }));
vi.mock("@/lib/google/cupo", () => ({ conCupo: vi.fn() }));
vi.mock("@/lib/google/ficha", () => ({
  buscarFicha: (...args: unknown[]) => buscarFicha(...args),
  marcarObsoleto: (...args: unknown[]) => marcarObsoleto(...args),
}));
vi.mock("@/lib/google/obsoleto", () => ({ registrarObsoleto: (...args: unknown[]) => registrarObsoleto(...args) }));

import { POST } from "../manejador";

const peticion = () =>
  new NextRequest("http://localhost/api/google/ficha", {
    method: "POST",
    body: JSON.stringify({ planId: "p", paradaId: "x", obsoleto: true }),
    headers: { "content-type": "application/json" },
  });

describe("POST /api/google/ficha con obsoleto=true (obs-ac5)", () => {
  beforeEach(() => {
    marcarObsoleto.mockReset();
    registrarObsoleto.mockReset();
    exigirDuenyo.mockReset().mockResolvedValue({ id: "trabajo-1" });
    buscarFicha.mockReset().mockResolvedValue({ tipo: "casado", clave: "osm:node/1", placeId: "ChIJ-x" });
  });

  // b10-ac1 (#240)
  it("un invitado (403 de exigirDuenyo) recibe el mismo 404 que un ajeno y no se marca nada", async () => {
    exigirDuenyo.mockResolvedValue(Response.json({ error: "solo el dueño" }, { status: 403 }));
    const r = await POST(peticion());
    expect(r.status).toBe(404);
    expect(await r.json()).toEqual({ error: "no encontrado" });
    expect(registrarObsoleto).not.toHaveBeenCalled();
    expect(marcarObsoleto).not.toHaveBeenCalled();
  });

  it("un ajeno (404 de exigirDuenyo) sigue en 404", async () => {
    exigirDuenyo.mockResolvedValue(Response.json({ error: "no encontrado" }, { status: 404 }));
    expect((await POST(peticion())).status).toBe(404);
    expect(marcarObsoleto).not.toHaveBeenCalled();
  });

  it("si el lugar ya está obsoleto responde 200 sin escribir ni gastar el límite del usuario", async () => {
    buscarFicha.mockResolvedValue({ tipo: "obsoleto" });
    const r = await POST(peticion());
    expect(r.status).toBe(200);
    expect(registrarObsoleto).not.toHaveBeenCalled();
    expect(marcarObsoleto).not.toHaveBeenCalled();
  });

  it("con 'ok' marca y responde 200", async () => {
    registrarObsoleto.mockResolvedValue("ok");
    const r = await POST(peticion());
    expect(r.status).toBe(200);
    expect(marcarObsoleto).toHaveBeenCalledTimes(1);
  });

  it.each(["repetido", "tope-usuario"] as const)("con '%s' responde 429 limite-obsoleto sin marcar", async (resultado) => {
    registrarObsoleto.mockResolvedValue(resultado);
    const r = await POST(peticion());
    expect(r.status).toBe(429);
    expect(await r.json()).toEqual({ motivo: "limite-obsoleto" });
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(marcarObsoleto).not.toHaveBeenCalled();
  });

  it("si la función falla responde 503 no-disponible sin marcar", async () => {
    registrarObsoleto.mockResolvedValue("error");
    const r = await POST(peticion());
    expect(r.status).toBe(503);
    expect(await r.json()).toEqual({ motivo: "no-disponible" });
    expect(marcarObsoleto).not.toHaveBeenCalled();
  });

  it("invariante: marcarObsoleto se llama solo cuando el resultado fue 'ok'", async () => {
    await fc.assert(
      fc.asyncProperty(fc.constantFrom("ok", "repetido", "tope-usuario", "error"), async (resultado) => {
        marcarObsoleto.mockReset();
        registrarObsoleto.mockResolvedValue(resultado);
        await POST(peticion());
        expect(marcarObsoleto).toHaveBeenCalledTimes(resultado === "ok" ? 1 : 0);
      }),
      { numRuns: 20 },
    );
  });
});
