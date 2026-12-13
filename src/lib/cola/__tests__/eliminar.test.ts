// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

vi.mock("server-only", () => ({}));
const borrarReservas = vi.fn();
vi.mock("@/lib/reservas/repositorio", () => ({ borrarReservasDelPlan: (...a: unknown[]) => borrarReservas(...a) }));
vi.mock("@/lib/gastos/repositorio", () => ({ borrarGastosDelPlan: vi.fn() }));
vi.mock("@/lib/preparativos/repositorio", () => ({ borrarMarcasDelPlan: vi.fn() }));

import { eliminarViaje } from "../eliminar";

// dat-ac3 (B9): un borrado que falla no deja el viaje marcado como eliminado.
function clienteFalso(fila: { id: string; plan_id: string | null } | null) {
  const actualizaciones: Record<string, unknown>[] = [];
  const cadena = (valores: Record<string, unknown>) => {
    actualizaciones.push(valores);
    const c: Record<string, unknown> = {};
    for (const m of ["eq", "is", "select"]) c[m] = () => c;
    c.maybeSingle = async () => ({ data: fila, error: null });
    c.then = (r: (v: unknown) => void) => r({ error: null });
    return c;
  };
  const cliente = { from: () => ({ update: cadena }) } as unknown as SupabaseClient;
  return { cliente, actualizaciones };
}

describe("eliminarViaje", () => {
  it("marca y borra los datos; devuelve true", async () => {
    borrarReservas.mockResolvedValueOnce(undefined);
    const { cliente, actualizaciones } = clienteFalso({ id: "t1", plan_id: "p1" });
    expect(await eliminarViaje(cliente, "t1", "u1")).toBe(true);
    expect(actualizaciones).toHaveLength(1);
    expect(borrarReservas).toHaveBeenCalledWith(cliente, "p1");
  });

  it("si el borrado falla, desmarca el viaje y propaga el error", async () => {
    borrarReservas.mockRejectedValueOnce(new Error("fallo de red"));
    const { cliente, actualizaciones } = clienteFalso({ id: "t1", plan_id: "p1" });
    await expect(eliminarViaje(cliente, "t1", "u1")).rejects.toThrow("fallo de red");
    expect(actualizaciones[1]).toEqual({ eliminado_en: null });
  });

  it("un viaje ajeno o ya eliminado devuelve false sin borrar nada", async () => {
    borrarReservas.mockClear();
    const { cliente } = clienteFalso(null);
    expect(await eliminarViaje(cliente, "t1", "u2")).toBe(false);
    expect(borrarReservas).not.toHaveBeenCalled();
  });
});
