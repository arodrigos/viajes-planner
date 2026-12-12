// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MapaDiferido } from "../MapaDiferido";

vi.mock("@/app/plan/[id]/MapaDia", () => ({ MapaDia: () => <div data-testid="mapa-falso" /> }));

type Callback = (entradas: Array<{ isIntersecting: boolean }>) => void;

function falsoObservador() {
  const instancias: { callback: Callback; disconnect: () => void }[] = [];
  class Falso {
    callback: Callback;
    disconnect = vi.fn();
    constructor(callback: Callback) {
      this.callback = callback;
      instancias.push(this);
    }
    observe() {}
    unobserve() {}
  }
  vi.stubGlobal("IntersectionObserver", Falso);
  return instancias;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const puntos = [{ id: "a", lat: 40.4, lon: -3.7, nombre: "A", orden: 1 }];

describe("MapaDiferido (b9-ac2)", () => {
  it("fuera de pantalla deja el hueco con la altura del mapa y no monta el mapa", () => {
    falsoObservador();
    const { container } = render(<MapaDiferido puntos={puntos as never} alto={200} onSeleccionarParada={() => {}} />);
    expect(screen.getByTestId("mapa-hueco")).toBeTruthy();
    expect(screen.queryByTestId("mapa-falso")).toBeNull();
    expect((container.querySelector("[data-testid=mapa-hueco] > div") as HTMLElement).style.height).toBe("200px");
  });

  it("al entrar en pantalla monta el mapa y suelta el observador", async () => {
    const instancias = falsoObservador();
    render(<MapaDiferido puntos={puntos as never} alto={200} onSeleccionarParada={() => {}} />);
    await act(async () => instancias[0].callback([{ isIntersecting: false }]));
    expect(screen.queryByTestId("mapa-falso")).toBeNull();
    await act(async () => instancias[0].callback([{ isIntersecting: true }]));
    expect(await screen.findByTestId("mapa-falso")).toBeTruthy();
    expect(screen.queryByTestId("mapa-hueco")).toBeNull();
    expect(instancias[0].disconnect).toHaveBeenCalled();
  });

  it("sin IntersectionObserver monta el mapa al instante", async () => {
    vi.stubGlobal("IntersectionObserver", undefined);
    render(<MapaDiferido puntos={puntos as never} alto={200} onSeleccionarParada={() => {}} />);
    expect(await screen.findByTestId("mapa-falso")).toBeTruthy();
  });

  it("sin hacer scroll no monta el mapa por mucho que pase el tiempo (b9-ac2)", async () => {
    vi.useFakeTimers();
    try {
      falsoObservador();
      render(<MapaDiferido puntos={puntos as never} alto={200} onSeleccionarParada={() => {}} />);
      await act(async () => vi.advanceTimersByTime(60_000));
      expect(screen.queryByTestId("mapa-falso")).toBeNull();
      expect(screen.getByTestId("mapa-hueco")).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  it("ya visible, reserva el alto del mapa mientras el chunk carga (b9-ac4, cambio de día)", () => {
    vi.stubGlobal("IntersectionObserver", undefined);
    render(<MapaDiferido puntos={puntos as never} alto={420} onSeleccionarParada={() => {}} />);
    expect(screen.getByTestId("mapa-reserva").style.minHeight).toBe("422px");
  });
});
