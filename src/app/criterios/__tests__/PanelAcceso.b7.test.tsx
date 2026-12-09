// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PanelAcceso } from "@/app/criterios/PanelAcceso";
import { CRITERIOS_PRUEBA } from "./criteriosPrueba";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.sessionStorage.clear();
});

// b7-ac5: ni el paso del correo ni el del código enseñan texto del cuerpo de
// una respuesta de error.
describe("PanelAcceso: el cuerpo de un error no llega a la pantalla (b7-ac5)", () => {
  const CUERPOS = [
    JSON.stringify({ message: "PGRST116 relation viajes_planner.perfiles does not exist" }),
    "<html><body>Bad gateway nginx/1.25</body></html>",
  ];

  it.each(CUERPOS.flatMap((c) => [500, 400, 429].map((e) => [c, e] as const)))("al pedir el código, %s con estado %i", async (cuerpo, estado) => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(cuerpo, { status: estado })));
    const usuario = userEvent.setup();
    render(<PanelAcceso criterios={CRITERIOS_PRUEBA} onVerificado={() => {}} />);
    await usuario.type(screen.getByLabelText("Tu correo"), "carmen.prueba@example.com");
    await usuario.click(screen.getByRole("button", { name: "Pedir código de acceso" }));
    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toMatch(/No se ha podido enviar el código|Espera|Prueba|límite|Vuelve/i);
    for (const trozo of ["PGRST116", "viajes_planner", "nginx", "Bad gateway"]) expect(document.body.textContent).not.toContain(trozo);
  });
});
