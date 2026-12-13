// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HojaPegarLista } from "../HojaPegarLista";

const base = { planId: "p1", indiceDia: 0, version: 4, existentes: ["Oceanário"], pendientes: 3 };

function montar(extra: Partial<Parameters<typeof HojaPegarLista>[0]> = {}) {
  const onCerrar = vi.fn();
  const onImportado = vi.fn();
  render(<HojaPegarLista {...base} onCerrar={onCerrar} onImportado={onImportado} {...extra} />);
  return { onCerrar, onImportado, campo: screen.getByLabelText("Sitios, uno por línea") as HTMLTextAreaElement };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("HojaPegarLista (sit-ac1, sit-ac6, sit-ac9, sit-ac10, sit-ac12)", () => {
  it("es un diálogo con el foco en el campo y el botón deshabilitado con el campo vacío", () => {
    const { campo } = montar();
    expect(screen.getByRole("dialog").getAttribute("aria-modal")).toBe("true");
    expect(document.activeElement).toBe(campo);
    expect((screen.getByRole("button", { name: "Añadir 0 sitios" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("sit-ac1: resumen y botón cuentan lo que se añade, con \\r\\n y NFD repetidos", () => {
    const { campo } = montar();
    fireEvent.change(campo, { target: { value: "Castelo de São Jorge\r\nPastéis de Belém\r\ncastelo de são jorge" } });
    expect(screen.getByTestId("resumen-pegar").textContent).toBe("2 se añaden · 1 no");
    expect(screen.getByRole("button", { name: "Añadir 2 sitios" })).toBeTruthy();
    expect(screen.getByRole("list", { name: "Resultado por línea" }).querySelectorAll("li")).toHaveLength(3);
  });

  it("sit-ac6: si ninguna línea vale lo dice con el motivo", () => {
    const { campo } = montar();
    fireEvent.change(campo, { target: { value: "A\nOceanário" } });
    expect(screen.getByText("Ninguna línea se puede añadir")).toBeTruthy();
    expect(screen.getByText(/muy corto \(mínimo 2 letras\)/)).toBeTruthy();
  });

  it("sit-ac12: con texto, Esc pide confirmar; «Seguir editando» conserva el texto y «Descartar» cierra", () => {
    const { campo, onCerrar } = montar();
    fireEvent.change(campo, { target: { value: "Alfama" } });
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(screen.getByText("¿Descartar la lista pegada?")).toBeTruthy();
    expect(onCerrar).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Seguir editando" }));
    expect(campo.value).toBe("Alfama");
    fireEvent.click(screen.getByTestId("hoja-pegar-fondo"));
    expect(onCerrar).not.toHaveBeenCalled();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "Descartar" }));
    expect(onCerrar).toHaveBeenCalledTimes(1);
  });

  it("sit-ac12: con el campo vacío Esc cierra sin preguntar", () => {
    const { onCerrar } = montar();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onCerrar).toHaveBeenCalledTimes(1);
  });

  it("sit-ac10: tras añadir deja solo las líneas que no valían, con el aviso y «Copiar estas líneas»", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ anadidos: ["Belém", "Chiado"], rechazados: [], version: 5 }), { status: 201 })));
    const escribir = vi.fn(async () => {});
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText: escribir } });
    const { campo, onCerrar, onImportado } = montar({ pendientes: 18 });
    fireEvent.change(campo, { target: { value: "Belém\nOceanário\nA\nChiado\nAlfama" } });
    fireEvent.click(screen.getByRole("button", { name: "Añadir 2 sitios" }));
    await waitFor(() => expect(campo.value).toBe("A\nAlfama"));
    expect(onImportado).toHaveBeenCalled();
    expect(onCerrar).not.toHaveBeenCalled();
    expect(screen.getByTestId("aviso-pegar").textContent).toContain("Se han añadido 2");
    fireEvent.click(screen.getByRole("button", { name: "Copiar estas líneas" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Líneas copiadas" })).toBeTruthy());
    expect(escribir).toHaveBeenCalledWith("A\nAlfama");
  });

  it("sit-ac10: si todas se añadieron, la hoja se cierra", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ anadidos: ["Belém"], rechazados: [], version: 5 }), { status: 201 })));
    const { campo, onCerrar } = montar();
    fireEvent.change(campo, { target: { value: "Belém\nOceanário" } });
    fireEvent.click(screen.getByRole("button", { name: "Añadir 1 sitio" }));
    await waitFor(() => expect(onCerrar).toHaveBeenCalled());
  });

  it("sit-ac5: un 409 recalcula la vista previa, conserva el texto y el botón pasa a «Actualizar y añadir»", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ version: 5, existentes: ["Oceanário", "Alfama"], pendientes: 4 }), { status: 409 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ anadidos: ["Chiado"], rechazados: [], version: 6 }), { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);
    const { campo, onCerrar } = montar();
    fireEvent.change(campo, { target: { value: "Alfama\nChiado" } });
    fireEvent.click(screen.getByRole("button", { name: "Añadir 2 sitios" }));
    await screen.findByRole("button", { name: "Actualizar y añadir 1 sitio" });
    expect(campo.value).toBe("Alfama\nChiado");
    expect(screen.getByTestId("aviso-pegar").textContent).toContain("El plan ha cambiado mientras pegabas la lista");
    fireEvent.click(screen.getByRole("button", { name: "Actualizar y añadir 1 sitio" }));
    await waitFor(() => expect(onCerrar).toHaveBeenCalled());
    expect(JSON.parse((fetchMock.mock.calls[1][1] as RequestInit).body as string)).toMatchObject({ version_base: 5, texto: "Alfama\nChiado" });
  });

  it("sit-ac6: sin red conserva el texto y avisa", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    const { campo } = montar();
    fireEvent.change(campo, { target: { value: "Alfama" } });
    fireEvent.click(screen.getByRole("button", { name: "Añadir 1 sitio" }));
    expect((await screen.findByTestId("error-pegar")).textContent).toBe("No se ha podido añadir: comprueba la conexión y vuelve a intentarlo");
    expect(campo.value).toBe("Alfama");
  });
});
