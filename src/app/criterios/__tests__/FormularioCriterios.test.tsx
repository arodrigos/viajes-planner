// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import fc from "fast-check";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FormularioCriterios } from "@/app/criterios/FormularioCriterios";
import { leerBorrador } from "@/lib/criterios/borrador";
import { validarCriterios } from "@/lib/criterios/validar";

// acceso-ac6: al confirmar el envío, enviarPlan navega con useRouter(); este
// componente no vive bajo un App Router real en el test, así que hace falta
// el doble de next/navigation que usan las convenciones de Next.js para
// pruebas unitarias de componentes cliente.
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

beforeEach(() => {
  window.localStorage.clear();
  // acceso-ac6: "Continuar" ya dispara POST /api/plan de verdad; este
  // archivo comprueba validación y persistencia del borrador, no la red, así
  // que se dobla con la respuesta real de un visitante sin sesión (401) en
  // vez de dejar que jsdom intente una petición de red que nunca resolverá.
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify({ error: "no autenticado" }), { status: 401 })),
  );
});

describe("FormularioCriterios (acceso-ac2)", () => {
  it("valida sin tocar el alojamiento y restaura el estado tras recargar", async () => {
    const usuario = userEvent.setup();
    render(<FormularioCriterios />);

    await usuario.type(screen.getByLabelText("Destino o tipo de viaje"), "Sevilla");
    await usuario.type(screen.getByLabelText("Época del año"), "primavera");
    await usuario.click(screen.getByRole("button", { name: "Continuar" }));

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    const borrador = leerBorrador();
    expect(borrador).not.toBeNull();
    expect(borrador?.alojamiento).toBeUndefined();
    expect(validarCriterios(borrador).valido).toBe(true);

    cleanup();
    render(<FormularioCriterios />);
    expect(await screen.findByDisplayValue("Sevilla")).toBeInTheDocument();
  });

  it("también valida cuando se aporta alojamiento", async () => {
    const usuario = userEvent.setup();
    render(<FormularioCriterios />);

    await usuario.type(screen.getByLabelText("Destino o tipo de viaje"), "Estocolmo");
    await usuario.type(screen.getByLabelText("Época del año"), "verano");
    await usuario.click(screen.getByLabelText("Ya tengo alojamiento reservado"));
    await usuario.type(screen.getByLabelText("Dirección del alojamiento"), "Calle falsa 123");
    await usuario.click(screen.getByRole("button", { name: "Continuar" }));

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    const borrador = leerBorrador();
    expect(borrador?.alojamiento).toEqual({ direccion: "Calle falsa 123" });
    expect(validarCriterios(borrador).valido).toBe(true);
  });
});

// cam-ac2: el servidor se cae o no responde: el viajero no tiene nada que
// corregir, y sus datos tienen que seguir en el formulario.
describe("FormularioCriterios: errores de envío (cam-ac2)", () => {
  const FALLO = /fallo nuestro/;

  async function enviarConRespuesta(respuesta: () => Promise<Response>) {
    vi.stubGlobal("fetch", vi.fn(respuesta));
    const usuario = userEvent.setup();
    render(<FormularioCriterios />);
    await usuario.type(screen.getByLabelText("Destino o tipo de viaje"), "Sevilla");
    await usuario.type(screen.getByLabelText("Época del año"), "primavera");
    await usuario.click(screen.getByRole("button", { name: "Continuar" }));
  }

  it.each([500, 503])("un %i enseña el fallo nuestro y conserva el destino", async (estado) => {
    await enviarConRespuesta(async () => new Response("{}", { status: estado }));
    expect(await screen.findByText(FALLO)).toBeTruthy();
    expect(screen.queryByText(/no son válidos|no válidos/i)).toBeNull();
    expect((screen.getByLabelText("Destino o tipo de viaje") as HTMLInputElement).value).toBe("Sevilla");
  });

  it("un fallo de red pide comprobar la conexión y conserva lo escrito (b7-ac3)", async () => {
    await enviarConRespuesta(async () => {
      throw new TypeError("fetch failed");
    });
    expect(await screen.findByText("No hemos podido enviar tus criterios. Comprueba la conexión y vuelve a pulsar Continuar.")).toBeTruthy();
    expect(screen.queryByText(/no son válidos|no válidos/i)).toBeNull();
    expect((screen.getByLabelText("Destino o tipo de viaje") as HTMLInputElement).value).toBe("Sevilla");
  });

  it("un 400 dice que los criterios no son válidos con un mensaje nuestro, no el del servidor (b7-ac5)", async () => {
    await enviarConRespuesta(
      async () =>
        new Response(JSON.stringify({ error: "criterios inválidos", detalle: ["/dias debe ser >= 1"] }), { status: 400 }),
    );
    expect(await screen.findByText(/Los criterios no son válidos/)).toBeTruthy();
    expect(screen.queryByText(/dias debe ser/)).toBeNull();
    expect(screen.queryByText(FALLO)).toBeNull();
  });

  it("un 429 dice cuándo volver a pedir, sin el número 429", async () => {
    await enviarConRespuesta(async () => new Response("{}", { status: 429 }));
    const aviso = await screen.findByText(/límite de viajes por hora/);
    expect(aviso.textContent).toMatch(/dentro de una hora/);
    expect(aviso.textContent).not.toMatch(/429/);
  });

  // b7-ac5: lo que trae el cuerpo de un error no llega a la pantalla.
  it.each([
    ["PGRST116 relation viajes_planner.planes does not exist", 500],
    ["<html><body>Bad gateway nginx/1.25</body></html>", 502],
    [JSON.stringify({ message: "duplicate key value violates unique constraint", code: "23505" }), 409],
  ])("el cuerpo %s de un %i no aparece en el DOM", async (cuerpo, estado) => {
    await enviarConRespuesta(async () => new Response(cuerpo, { status: estado }));
    await screen.findByRole("alert");
    const visible = document.body.textContent ?? "";
    for (const trozo of ["PGRST116", "viajes_planner", "nginx", "duplicate key", "23505"]) expect(visible).not.toContain(trozo);
  });
});

// cam-ac2, invariante: ningún 5xx ni fallo de red muestra «criterios no válidos».
describe("FormularioCriterios: invariante de errores del servidor (cam-ac2)", () => {
  it("para cualquier estado ≥ 500 o fallo de red no aparece «no válidos»", async () => {
    await fc.assert(
      fc.asyncProperty(fc.option(fc.integer({ min: 500, max: 599 }), { nil: null }), async (estado) => {
        cleanup();
        window.localStorage.clear();
        vi.stubGlobal(
          "fetch",
          vi.fn(async () => {
            if (estado === null) throw new TypeError("fetch failed");
            return new Response("{}", { status: estado });
          }),
        );
        const usuario = userEvent.setup();
        render(<FormularioCriterios />);
        await usuario.type(screen.getByLabelText("Destino o tipo de viaje"), "Sevilla");
        await usuario.type(screen.getByLabelText("Época del año"), "primavera");
        await usuario.click(screen.getByRole("button", { name: "Continuar" }));
        expect(await screen.findByText(estado === null ? /Comprueba la conexión/ : /fallo nuestro/)).toBeInTheDocument();
        expect(screen.queryByText(/no válidos|no son válidos/i)).toBeNull();
      }),
      { numRuns: 8 },
    );
    // Presupuesto explícito: con la máquina cargada el límite por defecto de
    // Vitest (5 s) no alcanza para 8 renderizados con userEvent.
  }, 30_000);
});

describe("FormularioCriterios: transporte (tra-ac1, tra-ac2)", () => {
  it("cada casilla tiene su etiqueta, la ayuda está junto a ellas y sin marcar no hay clave", async () => {
    const usuario = userEvent.setup();
    render(<FormularioCriterios />);

    for (const nombre of ["Coche", "Avión", "Tren", "Autobús"]) {
      expect(screen.getByRole("checkbox", { name: nombre })).not.toBeChecked();
    }
    expect(screen.getByRole("group", { name: "¿Cómo te moverías entre ciudades?" })).toHaveAccessibleDescription(
      /Solo cuenta si el destino es un país, una región o varios países[\s\S]*vale cualquiera/,
    );

    await usuario.type(screen.getByLabelText("Destino o tipo de viaje"), "Portugal");
    await usuario.type(screen.getByLabelText("Época del año"), "verano");
    await usuario.click(screen.getByRole("checkbox", { name: "Tren" }));
    await usuario.click(screen.getByRole("checkbox", { name: "Tren" }));
    await usuario.click(screen.getByRole("button", { name: "Continuar" }));
    expect(leerBorrador()).not.toHaveProperty("transporte");
  });

  it("marcar en cualquier orden guarda los medios en orden fijo y sin repetir", async () => {
    const usuario = userEvent.setup();
    render(<FormularioCriterios />);
    await usuario.type(screen.getByLabelText("Destino o tipo de viaje"), "Portugal");
    await usuario.type(screen.getByLabelText("Época del año"), "verano");
    await usuario.click(screen.getByRole("checkbox", { name: "Autobús" }));
    await usuario.click(screen.getByRole("checkbox", { name: "Tren" }));
    await usuario.click(screen.getByRole("button", { name: "Continuar" }));
    expect(leerBorrador()?.transporte).toEqual(["tren", "autobus"]);
  });
});

// b7-ac4 / b7-u1: el error de un campo sale al salir de él o al enviar, nunca al teclear.
describe("FormularioCriterios: validación al salir del campo (b7-ac4)", () => {
  it("teclear una fecha incompleta no enseña error; al salir, sí, ligado al campo", async () => {
    const usuario = userEvent.setup();
    render(<FormularioCriterios />);
    await usuario.click(screen.getByLabelText("Usar fechas concretas"));
    const inicio = screen.getByLabelText("Fecha de inicio");
    await usuario.type(inicio, "2026-05");
    expect(screen.queryByText(/fecha de ida y la de vuelta/)).toBeNull();
    expect(inicio).not.toHaveAttribute("aria-invalid");
    await usuario.tab();
    await usuario.tab();
    await usuario.tab();
    const mensaje = await screen.findByText(/Elige la fecha de ida y la de vuelta/);
    expect(inicio).toHaveAttribute("aria-invalid", "true");
    expect(inicio.getAttribute("aria-describedby")).toBe(mensaje.id);
  });

  it("b7-u1: vuelta anterior a la ida se explica junto a las fechas, sin enviar, y al corregir se envía con lo mismo", async () => {
    const enviar = vi.fn(async () => new Response(JSON.stringify({ id: "t1" }), { status: 202 }));
    vi.stubGlobal("fetch", enviar);
    const usuario = userEvent.setup();
    render(<FormularioCriterios />);
    await usuario.type(screen.getByLabelText("Destino o tipo de viaje"), "Sevilla");
    await usuario.click(screen.getByLabelText("Usar fechas concretas"));
    await usuario.type(screen.getByLabelText("Fecha de inicio"), "2026-05-10");
    await usuario.type(screen.getByLabelText("Fecha de fin"), "2026-05-03");
    await usuario.click(screen.getByRole("button", { name: "Continuar" }));
    expect(await screen.findByText(/La fecha de vuelta tiene que ser posterior a la de ida/)).toBeTruthy();
    expect(enviar).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Fecha de inicio")).toHaveFocus();
    expect((screen.getByLabelText("Destino o tipo de viaje") as HTMLInputElement).value).toBe("Sevilla");

    await usuario.clear(screen.getByLabelText("Fecha de fin"));
    await usuario.type(screen.getByLabelText("Fecha de fin"), "2026-05-12");
    await usuario.click(screen.getByRole("button", { name: "Continuar" }));
    await waitFor(() => expect(enviar).toHaveBeenCalledTimes(1));
    const cuerpo = JSON.parse((enviar.mock.calls[0] as unknown as [string, { body: string }])[1].body);
    expect(cuerpo.destino_o_tipo).toBe("Sevilla");
    expect(cuerpo.fechas).toEqual({ modo: "fechas", inicio: "2026-05-10", fin: "2026-05-12" });
  });
});
