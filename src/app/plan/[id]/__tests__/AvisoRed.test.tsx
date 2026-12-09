// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cuandoCopia } from "@/lib/sinConexion/estadoRed";
import { AvisoRed } from "../AvisoRed";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
const enLinea = (valor: boolean) => vi.spyOn(navigator, "onLine", "get").mockReturnValue(valor);

describe("AvisoRed", () => {
  it("con red y sin pendientes no pinta nada", () => {
    enLinea(true);
    const { container } = render(<AvisoRed copiaDe={new Date()} pendientes={0} alSubirAhora={async () => undefined} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("sin red dice la hora de la copia y nunca «offline»", async () => {
    enLinea(false);
    render(<AvisoRed copiaDe={new Date(2027, 0, 5, 9, 41)} pendientes={0} alSubirAhora={async () => undefined} />);
    const franja = await screen.findByRole("status");
    expect(franja.textContent).toMatch(/^Sin conexión\. Estás viendo la copia guardada el .+ a las 09:41\./);
    expect(franja.textContent).not.toMatch(/offline/i);
  });

  it("con pendientes y red muestra el contador y «Subir ahora» sube una vez", async () => {
    enLinea(true);
    const subir = vi.fn(async () => undefined);
    render(<AvisoRed copiaDe={null} pendientes={3} alSubirAhora={subir} />);
    expect(screen.getByText("3 cambios sin subir")).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: "Subir ahora" }));
    expect(subir).toHaveBeenCalledTimes(1);
  });

  it("sin red, «Subir ahora» no sube y avisa de que se subirá solo", async () => {
    enLinea(false);
    const subir = vi.fn(async () => undefined);
    render(<AvisoRed copiaDe={new Date()} pendientes={1} alSubirAhora={subir} />);
    expect(screen.getByText("1 cambio sin subir")).toBeInTheDocument();
    await act(async () => userEvent.setup().click(screen.getByRole("button", { name: "Subir ahora" })));
    expect(subir).not.toHaveBeenCalled();
    expect(screen.getByText("Aún sin conexión: lo subiremos solo.")).toBeInTheDocument();
  });
});

describe("cuandoCopia", () => {
  it("dice «hoy» si es del mismo día y el día si no", () => {
    const ahora = new Date(2027, 0, 5, 20, 0);
    expect(cuandoCopia(new Date(2027, 0, 5, 9, 41), ahora)).toBe("hoy a las 09:41");
    expect(cuandoCopia(new Date(2027, 0, 4, 23, 59), ahora)).toMatch(/^el .+ a las 23:59$/);
  });
});
