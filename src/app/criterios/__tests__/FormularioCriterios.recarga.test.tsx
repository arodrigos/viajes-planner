// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FormularioCriterios } from "@/app/criterios/FormularioCriterios";
import { guardarAccesoPendiente } from "@/lib/auth/accesoPendiente";
import { CRITERIOS_PRUEBA } from "./criteriosPrueba";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

const fetchFalso = vi.fn();
beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  fetchFalso.mockReset();
  vi.stubGlobal("fetch", fetchFalso);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

// b3-ac7: el móvil descarta la pestaña al ir al correo y la página se recarga.
describe("FormularioCriterios: recarga con el acceso pendiente", () => {
  it("vuelve al paso del código con el correo enmascarado y sin pedir otro código", async () => {
    guardarAccesoPendiente({ criterios: CRITERIOS_PRUEBA, correo: "carmen.prueba@example.com", pedidoEn: Date.now() - 5_000 });
    render(<FormularioCriterios />);

    expect(await screen.findByRole("heading", { name: "Escribe tu código" })).toBeTruthy();
    expect(screen.getByText(/c•••••@example\.com/)).toBeTruthy();
    expect(fetchFalso).not.toHaveBeenCalled();
  });

  it("con el código caducado (61 min) vuelve a los criterios con el aviso y deja pedir otro", () => {
    guardarAccesoPendiente({ criterios: CRITERIOS_PRUEBA, correo: "carmen.prueba@example.com", pedidoEn: Date.now() - 61 * 60_000 });
    render(<FormularioCriterios />);

    expect(screen.getByRole("form", { name: "Criterios del viaje" })).toBeTruthy();
    expect(screen.getByText("El código ha caducado. Pide otro con tu correo y vuelve a intentarlo.")).toBeTruthy();
    expect(window.sessionStorage.getItem("viajes:acceso-pendiente")).toBeNull();
  });
});
