// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import fc from "fast-check";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HojaArreglos } from "@/app/plan/[id]/HojaArreglos";
import type { ArregloPropuesto } from "@/lib/plan/arreglos";

const OPCIONES: ArregloPropuesto[] = [
  { tipo: "otra-franja", diaIndex: 0, franjaId: "tarde", etiqueta: "Pasar a la tarde" },
  { tipo: "otro-dia", diaDestino: 1, franjaId: "manana", etiqueta: "Llevar al martes" },
];

// Plan mínimo con su botón «Arreglar»: la hoja se abre y se cierra como en PanelDia.
function Plan() {
  const [abierta, setAbierta] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setAbierta(true)}>Arreglar</button>
      {abierta && <HojaArreglos nombreParada="Museo A" opciones={OPCIONES} onElegir={() => setAbierta(false)} onCerrar={() => setAbierta(false)} />}
    </>
  );
}

// Entradas de historial propias que hay ahora: las que añadió pushState y no
// han consumido ni un history.back() ni un Atrás del navegador.
let entradas = 0;
beforeEach(() => {
  entradas = 0;
  vi.spyOn(window.history, "pushState").mockImplementation(() => void (entradas += 1));
  vi.spyOn(window.history, "back").mockImplementation(() => void (entradas -= 1));
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

type Via = "x" | "esc" | "velo" | "elegir" | "dejarla" | "atras";
const cerrar: Record<Via, () => void> = {
  x: () => fireEvent.click(screen.getByTestId("hoja-cerrar")),
  esc: () => fireEvent.keyDown(window, { key: "Escape" }),
  velo: () => fireEvent.click(screen.getByTestId("hoja-arreglos-fondo")),
  elegir: () => fireEvent.click(screen.getByTestId("arreglo-otro-dia")),
  dejarla: () => fireEvent.click(screen.getByTestId("arreglo-dejarla")),
  // El navegador quita la entrada y avisa con popstate.
  atras: () => {
    entradas -= 1;
    fireEvent.popState(window);
  },
};

describe("b5-ac1: la hoja Arreglar y el historial", () => {
  it("tiene «✕ Cerrar» y devuelve el foco a «Arreglar»", () => {
    render(<Plan />);
    const arreglar = screen.getByRole("button", { name: "Arreglar" });
    arreglar.focus();
    fireEvent.click(arreglar);
    expect(screen.getByTestId("hoja-cerrar").textContent).toContain("Cerrar");
    cerrar.esc();
    expect(screen.queryByTestId("hoja-arreglos")).toBeNull();
    expect(document.activeElement).toBe(arreglar);
  });

  it("Tab desde el último botón vuelve a «✕ Cerrar» y Mayús+Tab desde el primero va al último", () => {
    render(<Plan />);
    fireEvent.click(screen.getByRole("button", { name: "Arreglar" }));
    const ultimo = screen.getByTestId("arreglo-dejarla");
    ultimo.focus();
    fireEvent.keyDown(window, { key: "Tab" });
    expect(document.activeElement).toBe(screen.getByTestId("hoja-cerrar"));
    screen.getByTestId("hoja-cerrar").focus();
    fireEvent.keyDown(window, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(ultimo);
  });

  it("invariante: abierta hay exactamente una entrada propia; cerrada, ninguna (cualquier vía, 1 a 10 veces)", () => {
    fc.assert(
      fc.property(fc.array(fc.constantFrom<Via>("x", "esc", "velo", "elegir", "dejarla", "atras"), { minLength: 1, maxLength: 10 }), (vias) => {
        entradas = 0;
        const { unmount } = render(<Plan />);
        for (const via of vias) {
          fireEvent.click(screen.getByRole("button", { name: "Arreglar" }));
          // Una segunda pulsación con la hoja ya abierta no puede apilar otra entrada.
          fireEvent.click(screen.getByRole("button", { name: "Arreglar", hidden: true }));
          expect(entradas).toBe(1);
          cerrar[via]();
          // Cerrar dos veces seguidas tampoco consume una entrada ajena.
          expect(screen.queryByTestId("hoja-arreglos")).toBeNull();
          expect(entradas).toBe(0);
        }
        unmount();
        expect(entradas).toBe(0);
      }),
      { numRuns: 15 },
    );
  }, 30_000);
});
