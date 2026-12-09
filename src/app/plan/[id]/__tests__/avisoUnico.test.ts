import { beforeEach, describe, expect, it, vi } from "vitest";
import { abrirAvisoUnico, liberarAvisoUnico, reiniciarAvisoUnico } from "../avisoUnico";

describe("aviso único (b5-ac2)", () => {
  beforeEach(() => reiniciarAvisoUnico());

  it("abrir un aviso de otro origen cierra el anterior", () => {
    const orden = vi.fn();
    const gasto = vi.fn();
    abrirAvisoUnico(orden);
    abrirAvisoUnico(gasto);
    expect(orden).toHaveBeenCalledTimes(1);
    expect(gasto).not.toHaveBeenCalled();
  });

  it("dos acciones seguidas cierran cada una a la anterior, una vez", () => {
    const a = vi.fn();
    const b = vi.fn();
    const c = vi.fn();
    abrirAvisoUnico(a);
    abrirAvisoUnico(b);
    abrirAvisoUnico(c);
    expect([a.mock.calls.length, b.mock.calls.length, c.mock.calls.length]).toEqual([1, 1, 0]);
  });

  it("el mismo origen reabriendo su aviso no se cierra a sí mismo", () => {
    const a = vi.fn();
    abrirAvisoUnico(a);
    abrirAvisoUnico(a);
    expect(a).not.toHaveBeenCalled();
  });

  it("el cierre del previo puede liberar sin dejar al nuevo sin vigente", () => {
    const nuevo = vi.fn();
    const previo = vi.fn(() => liberarAvisoUnico(previo));
    abrirAvisoUnico(previo);
    abrirAvisoUnico(nuevo);
    const otro = vi.fn();
    abrirAvisoUnico(otro);
    expect(nuevo).toHaveBeenCalledTimes(1);
  });

  it("liberar el vigente evita cerrarlo después", () => {
    const a = vi.fn();
    abrirAvisoUnico(a);
    liberarAvisoUnico(a);
    abrirAvisoUnico(vi.fn());
    expect(a).not.toHaveBeenCalled();
  });
});
