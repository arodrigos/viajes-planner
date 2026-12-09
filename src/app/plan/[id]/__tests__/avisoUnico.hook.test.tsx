// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { useEffect, useState } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { reiniciarAvisoUnico, useAvisoUnico } from "../avisoUnico";

// Un origen mínimo, igual que gastos o preparativos: estado propio y cierre registrado.
function useOrigen() {
  const [abierto, setAbierto] = useState(false);
  const { abrir, soltar, registrar } = useAvisoUnico();
  useEffect(() => registrar(() => setAbierto(false)));
  return {
    abierto,
    abrirAviso: () => {
      abrir();
      setAbierto(true);
    },
    cerrarAviso: () => {
      soltar();
      setAbierto(false);
    },
  };
}

describe("useAvisoUnico entre dos orígenes", () => {
  beforeEach(() => reiniciarAvisoUnico());
  afterEach(cleanup);

  it("el aviso del segundo origen cierra el del primero y no al revés", () => {
    const orden = renderHook(() => useOrigen());
    const gasto = renderHook(() => useOrigen());
    act(() => orden.result.current.abrirAviso());
    expect(orden.result.current.abierto).toBe(true);
    act(() => gasto.result.current.abrirAviso());
    expect(orden.result.current.abierto).toBe(false);
    expect(gasto.result.current.abierto).toBe(true);
    act(() => orden.result.current.abrirAviso());
    expect(gasto.result.current.abierto).toBe(false);
  });

  it("el mismo origen abriendo dos veces seguidas conserva su aviso", () => {
    const o = renderHook(() => useOrigen());
    act(() => {
      o.result.current.abrirAviso();
      o.result.current.abrirAviso();
    });
    expect(o.result.current.abierto).toBe(true);
  });
});
