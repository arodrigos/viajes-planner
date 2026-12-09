// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PanelViajes } from "@/app/viajes/PanelViajes";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const viaje = (estado: string) => ({ id: "t-oporto", destino: "Oporto", fecha: "otoño", estado, plan_id: null });
const responder = (viajes: unknown[]) => vi.fn(async () => new Response(JSON.stringify({ correo: "a@ej.com", viajes }), { status: 200 }));

// b6-ac6: un viaje que se prepara nunca cae en el estado vacío.
describe("PanelViajes: viajes que se preparan o fallan (b6-ac6)", () => {
  it.each(["encolado", "en-curso", "pausado"])("«%s»: tarjeta «Preparando tu viaje a Oporto · paso N de 4» con «Ver progreso»", async (estado) => {
    vi.stubGlobal("fetch", responder([viaje(estado)]));
    render(<PanelViajes />);
    await waitFor(() => expect(screen.getByTestId("tarjeta-preparando").textContent).toMatch(/^Preparando tu viaje a Oporto · paso [12] de 4$/));
    expect(screen.queryByText("Aún no tienes viajes")).toBeNull();
    expect(screen.getByRole("link", { name: "Ver progreso" })).toHaveAttribute("href", "/trabajos/t-oporto");
  });

  it.each(["fallido", "caducado"])("«%s»: dice que no se pudo y ofrece volver a intentarlo", async (estado) => {
    vi.stubGlobal("fetch", responder([viaje(estado)]));
    render(<PanelViajes />);
    await waitFor(() => expect(screen.getByText("No hemos podido preparar el plan. Vuelve a intentarlo.")).toBeInTheDocument());
    expect(screen.getByRole("link", { name: "Ver qué pasó y volver a intentarlo" })).toHaveAttribute("href", "/trabajos/t-oporto");
  });

  it("sin viajes: estado vacío con «Planificar un viaje»", async () => {
    vi.stubGlobal("fetch", responder([]));
    render(<PanelViajes />);
    await waitFor(() => expect(screen.getByTestId("viajes-vacio")).toBeInTheDocument());
    expect(screen.getByRole("link", { name: "Planificar un viaje" })).toHaveAttribute("href", "/criterios");
  });
});

// b6-ac5: el error de carga trae su botón y al responder bien pinta la lista.
describe("PanelViajes: error de carga con Reintentar (b6-ac5)", () => {
  it("un 500 y luego un 200: un clic en Reintentar pinta la lista", async () => {
    const fetchSimulado = vi
      .fn()
      .mockResolvedValueOnce(new Response("{}", { status: 500 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ correo: "a@ej.com", viajes: [{ ...viaje("completado"), plan_id: "p1" }] }), { status: 200 }));
    vi.stubGlobal("fetch", fetchSimulado);
    render(<PanelViajes />);
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("No hemos podido cargar tus viajes. Comprueba la conexión y toca Reintentar."));
    await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(screen.getByText("Oporto")).toBeInTheDocument());
    expect(fetchSimulado).toHaveBeenCalledTimes(2);
  });
});
