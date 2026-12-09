// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Reserva } from "@/lib/reservas/tipos";
import { SeccionReservas } from "../SeccionReservas";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const FECHAS = ["2027-03-05", "2027-03-06", "2027-03-07"];
const json = (status: number, cuerpo: unknown) => new Response(status === 204 ? null : JSON.stringify(cuerpo), { status });

function api(inicial: Reserva[] = [], rechazo?: { estado: number; cuerpo: unknown }) {
  const lista = [...inicial];
  const llamadas: { url: string; metodo: string; cuerpo?: Record<string, unknown> }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const metodo = init?.method ?? "GET";
      llamadas.push({ url, metodo, cuerpo: init?.body ? JSON.parse(String(init.body)) : undefined });
      if (metodo === "GET") return json(200, lista);
      if (metodo === "POST") {
        if (rechazo) return json(rechazo.estado, rechazo.cuerpo);
        const nueva = { id: "r1", ...JSON.parse(String(init!.body)) } as Reserva;
        lista.push(nueva);
        return json(201, nueva);
      }
      lista.splice(0, lista.length);
      return json(204, null);
    }),
  );
  return { llamadas };
}

async function abrir() {
  const usuario = userEvent.setup();
  render(<SeccionReservas planId="plan-1" fechas={FECHAS} />);
  await usuario.click(screen.getByText("Reservas"));
  return usuario;
}

describe("SeccionReservas (reservas-datos)", () => {
  it("res-ac1 / uat-07: sin reservas enseña el estado vacío y el botón «Añadir reserva»", async () => {
    api();
    await abrir();
    expect(await screen.findByText(/Vuelos, trenes, hotel y entradas con hora; salen fijas en su día/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Añadir reserva" })).toBeTruthy();
  });

  it("res-ac2 / uat-08: falta la hora de llegada → error en su campo y lo escrito no se pierde", async () => {
    const { llamadas } = api();
    const u = await abrir();
    await u.click(await screen.findByRole("button", { name: "Añadir reserva" }));
    await u.type(screen.getByLabelText("Origen"), "MAD");
    await u.type(screen.getByLabelText("Destino"), "FCO");
    await u.type(screen.getByLabelText("Día de salida"), "2027-03-05");
    await u.type(screen.getByLabelText("Hora de salida"), "08:00");
    await u.type(screen.getByLabelText("Día de llegada"), "2027-03-05");
    await u.click(screen.getByRole("button", { name: "Guardar" }));
    const alerta = await screen.findByText(/Falta la hora de llegada: está en tu tarjeta de embarque/);
    expect(alerta.closest("div")?.querySelector("#reserva-hora_fin")).not.toBeNull();
    expect((screen.getByLabelText("Origen") as HTMLInputElement).value).toBe("MAD");
    expect(llamadas.filter((l) => l.metodo === "POST")).toHaveLength(0);
  });

  it("res-ac1 / uat-09: al completar y guardar sale en la lista «Vuelo de ida · MAD → FCO · llega 13:00 · ABC123»", async () => {
    const { llamadas } = api();
    const u = await abrir();
    await u.click(await screen.findByRole("button", { name: "Añadir reserva" }));
    await u.type(screen.getByLabelText("Origen"), "MAD");
    await u.type(screen.getByLabelText("Destino"), "FCO");
    await u.type(screen.getByLabelText("Día de salida"), "2027-03-05");
    await u.type(screen.getByLabelText("Hora de salida"), "08:00");
    await u.type(screen.getByLabelText("Día de llegada"), "2027-03-05");
    await u.type(screen.getByLabelText("Hora de llegada"), "13:00");
    await u.type(screen.getByLabelText("Localizador (opcional)"), "ABC123");
    await u.click(screen.getByRole("button", { name: "Guardar" }));
    expect(await screen.findByText("Vuelo de ida · MAD → FCO · llega 13:00 · ABC123")).toBeTruthy();
    expect(screen.queryByTestId("reservas-vacio")).toBeNull();
    expect(llamadas.find((l) => l.metodo === "POST")?.url).toBe("/api/plan/plan-1/reservas");
    // Nada de /api/plan/<id>/orden ni de versión: guardar una reserva no toca el plan.
    expect(llamadas.every((l) => l.url.startsWith("/api/plan/plan-1/reservas"))).toBe(true);
  });

  it("«Entrada con hora» enseña solo nombre, día, hora y notas, sin origen ni sentido", async () => {
    api();
    const u = await abrir();
    await u.click(await screen.findByRole("button", { name: "Añadir reserva" }));
    await u.selectOptions(screen.getByLabelText("Tipo de reserva"), "entrada");
    expect(screen.getByLabelText("Nombre de la entrada o visita")).toBeTruthy();
    expect(screen.queryByLabelText("Origen")).toBeNull();
    expect(screen.queryByLabelText("Trayecto")).toBeNull();
  });

  it("si el servidor rechaza, el mensaje sale y el formulario conserva lo escrito", async () => {
    api([], { estado: 409, cuerpo: { error: "Has llegado al máximo de 30 reservas en este viaje" } });
    const u = await abrir();
    await u.click(await screen.findByRole("button", { name: "Añadir reserva" }));
    await u.selectOptions(screen.getByLabelText("Tipo de reserva"), "entrada");
    await u.type(screen.getByLabelText("Nombre de la entrada o visita"), "Borghese");
    await u.type(screen.getByLabelText("Día"), "2027-03-06");
    await u.type(screen.getByLabelText("Hora"), "10:30");
    await u.click(screen.getByRole("button", { name: "Guardar" }));
    expect(await screen.findByText("Has llegado al máximo de 30 reservas en este viaje")).toBeTruthy();
    expect((screen.getByLabelText("Nombre de la entrada o visita") as HTMLInputElement).value).toBe("Borghese");
  });

  it("res-ac7: unas notas con HTML se pintan como texto, sin ningún <img>", async () => {
    api([{ id: "r1", tipo: "entrada", nombre: "<img src=x onerror=alert(1)>", fecha_inicio: "2027-03-06", hora_inicio: "10:30" }]);
    await abrir();
    expect(await screen.findByText(/<img src=x onerror=alert\(1\)>/)).toBeTruthy();
    expect(document.querySelector("img")).toBeNull();
  });

  const hotel: Reserva = { id: "r1", tipo: "hotel", nombre: "Hotel Sole", fecha_inicio: "2027-03-05", fecha_fin: "2027-03-07" };
  const borrados = (l: { metodo: string; url: string }[]) => l.filter((x) => x.metodo === "DELETE");

  it("b2-ac6: borrar quita la reserva al momento con «Has borrado …» y no envía nada; Deshacer la devuelve sin DELETE", async () => {
    const { llamadas } = api([hotel]);
    const u = await abrir();
    await u.click(await screen.findByRole("button", { name: "Borrar" }));
    expect(screen.queryByTestId("reserva")).toBeNull();
    expect(screen.getByTestId("aviso-deshacer").textContent).toContain("Has borrado hotel Hotel Sole");
    expect(screen.getByTestId("reservas-resumen").textContent).toBe("0 de 30 · te quedan 30");
    await u.click(screen.getByRole("button", { name: "Deshacer" }));
    expect(screen.getByTestId("reserva")).toBeTruthy();
    expect(screen.getByTestId("reservas-resumen").textContent).toBe("1 de 30 · te quedan 29");
    expect(screen.queryByTestId("aviso-deshacer")).toBeNull();
    expect(borrados(llamadas)).toHaveLength(0);
  });

  it("b2-ac6: cerrar el aviso con ✕ envía exactamente un DELETE con keepalive", async () => {
    const { llamadas } = api([hotel]);
    const u = await abrir();
    await u.click(await screen.findByRole("button", { name: "Borrar" }));
    await u.click(screen.getByRole("button", { name: "Cerrar aviso" }));
    await waitFor(() => expect(borrados(llamadas)).toHaveLength(1));
    expect(borrados(llamadas)[0].url).toBe("/api/plan/plan-1/reservas/r1");
    expect((vi.mocked(fetch).mock.calls.find((c) => (c[1] as RequestInit | undefined)?.method === "DELETE")?.[1] as RequestInit).keepalive).toBe(true);
  });

  it("b2-ac6: ocultar la página con un borrado pendiente envía un DELETE, y una segunda vez no repite", async () => {
    const { llamadas } = api([hotel]);
    const u = await abrir();
    await u.click(await screen.findByRole("button", { name: "Borrar" }));
    window.dispatchEvent(new Event("pagehide"));
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    await waitFor(() => expect(borrados(llamadas)).toHaveLength(1));
    expect(borrados(llamadas)).toHaveLength(1);
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
  });

  it("b2-ac6: si el servidor falla al borrar, la reserva vuelve a la lista y lo dice", async () => {
    const lista = [hotel];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) => ((init?.method ?? "GET") === "GET" ? json(200, lista) : json(500, { error: "boom" }))),
    );
    const u = await abrir();
    await u.click(await screen.findByRole("button", { name: "Borrar" }));
    await u.click(screen.getByRole("button", { name: "Cerrar aviso" }));
    expect(await screen.findByText(/No se ha podido borrar la reserva/)).toBeTruthy();
    expect(screen.getByTestId("reserva")).toBeTruthy();
  });

  it("b2-ac2: el resumen, las acciones arriba y la lista agrupada por día con su icono y su hora principal", async () => {
    api([
      { id: "v", tipo: "vuelo", sentido: "ida", fecha_inicio: "2027-03-05", hora_inicio: "07:35", fecha_fin: "2027-03-05", hora_fin: "10:05", origen: "MAD", destino: "FCO" },
      hotel,
    ]);
    await abrir();
    expect((await screen.findByTestId("reservas-resumen")).textContent).toBe("2 de 30 · te quedan 28");
    expect(screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual(["Vie 5 de marzo"]);
    const vuelo = screen.getAllByTestId("reserva").find((e) => e.getAttribute("data-tipo") === "vuelo")!;
    expect(vuelo.textContent).toContain("Sale 07:35");
    expect(vuelo.textContent).toContain("Vuelo de ida · MAD → FCO · llega 10:05");
    expect(vuelo.querySelector("svg.lucide-plane")?.getAttribute("aria-hidden")).toBe("true");
    expect(screen.getAllByTestId("reserva").find((e) => e.getAttribute("data-tipo") === "hotel")?.querySelector("svg.lucide-bed-double")).not.toBeNull();
    const anadir = screen.getByRole("button", { name: "Añadir reserva" });
    const primera = screen.getAllByTestId("reserva")[0];
    expect(anadir.compareDocumentPosition(primera) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("b2-ac3: con 30 reservas no hay botones y sí el aviso, y al borrar una vuelven", async () => {
    const treinta = Array.from({ length: 30 }, (_, i) => ({ id: `e${i}`, tipo: "entrada", nombre: `E${i}`, fecha_inicio: "2027-03-05", hora_inicio: "10:30" }) as Reserva);
    api(treinta);
    const u = await abrir();
    expect((await screen.findByTestId("reservas-tope")).textContent).toBe("Has llegado a 30 reservas. Es el máximo por viaje. Borra una que ya no necesites para añadir otra.");
    expect(screen.getByTestId("reservas-resumen").textContent).toBe("30 de 30 · no te quedan");
    expect(screen.queryByRole("button", { name: "Añadir reserva" })).toBeNull();
    await u.click(screen.getAllByRole("button", { name: "Borrar" })[0]);
    expect(screen.getByRole("button", { name: "Añadir reserva" })).toBeTruthy();
  });
});
