// @vitest-environment jsdom
import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PanelAcceso } from "@/app/criterios/PanelAcceso";
import { leerAccesoPendiente } from "@/lib/auth/accesoPendiente";
import { CRITERIOS_PRUEBA } from "./criteriosPrueba";

const CORREO = "carmen.prueba@example.com";

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  window.sessionStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function falsoFetch() {
  const f = vi.fn(async (url: string, ...[]: [RequestInit?]) =>
    url.includes("solicitar") ? new Response(JSON.stringify({ mensaje: "ok" }), { status: 200 }) : new Response(null, { status: 200 }),
  );
  vi.stubGlobal("fetch", f);
  return f;
}
const verificaciones = (f: ReturnType<typeof falsoFetch>) => f.mock.calls.filter(([u]) => String(u).includes("verificar"));

async function alPasoDelCodigo(onVerificado = () => {}) {
  const f = falsoFetch();
  const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  render(<PanelAcceso criterios={CRITERIOS_PRUEBA} onVerificado={onVerificado} />);
  await usuario.type(screen.getByLabelText("Tu correo"), CORREO);
  await usuario.click(screen.getByRole("button", { name: "Pedir código de acceso" }));
  await screen.findByRole("form", { name: "Introducir código" });
  return { f, usuario };
}

describe("PanelAcceso (b3)", () => {
  it("b3-ac2: el botón nunca está desactivado; vacío muestra el error junto al campo, con foco y sin petición", async () => {
    const { f, usuario } = await alPasoDelCodigo();
    const boton = screen.getByRole("button", { name: "Entrar y pedir el plan" });
    expect(boton).not.toHaveAttribute("disabled");

    await usuario.click(boton);
    const campo = screen.getByLabelText("Código de acceso");
    const alerta = screen.getByRole("alert");
    expect(alerta).toHaveTextContent("El código está incompleto: revísalo en el correo y vuelve a escribirlo");
    expect(campo).toHaveAttribute("aria-invalid", "true");
    expect(campo).toHaveFocus();
    expect(campo.getAttribute("aria-describedby")).toContain(alerta.id);
    expect(verificaciones(f)).toHaveLength(0);
  });

  it("b3-ac2: pegar «48 21 39» deja 482139 y se envía un único POST; «482-139\\n» también", async () => {
    const { f, usuario } = await alPasoDelCodigo();
    const campo = screen.getByLabelText("Código de acceso");
    await usuario.click(campo);
    await usuario.paste("48 21 39");
    expect(campo).toHaveValue("482139");
    await usuario.clear(campo);
    await usuario.paste("482-139\n");
    expect(campo).toHaveValue("482139");

    await usuario.click(screen.getByRole("button", { name: "Entrar y pedir el plan" }));
    expect(verificaciones(f)).toHaveLength(1);
    expect(JSON.parse(String(verificaciones(f)[0][1]?.body))).toEqual({ email: CORREO, codigo: "482139" });
  });

  it("b3-ac8: Intro envía; el campo está en un form con enterkeyhint=go, numérico y one-time-code", async () => {
    const { f, usuario } = await alPasoDelCodigo();
    const campo = screen.getByLabelText("Código de acceso");
    expect(campo.closest("form")).not.toBeNull();
    expect(campo).toHaveAttribute("enterkeyhint", "go");
    expect(campo).toHaveAttribute("inputmode", "numeric");
    expect(campo).toHaveAttribute("autocomplete", "one-time-code");

    await usuario.type(campo, "{Enter}");
    expect(verificaciones(f)).toHaveLength(0);
    expect(screen.getByRole("alert")).toBeTruthy();

    await usuario.type(campo, "482139{Enter}");
    expect(verificaciones(f)).toHaveLength(1);
  });

  it("b3-ac1: «Usar otro correo» vuelve al correo precargado y el nuevo código se pide con el correo corregido", async () => {
    const { f, usuario } = await alPasoDelCodigo();
    await usuario.click(screen.getByRole("button", { name: "Usar otro correo" }));

    const campoCorreo = screen.getByLabelText("Tu correo");
    expect(campoCorreo).toHaveValue(CORREO);
    expect(leerAccesoPendiente(Date.now())).toBeNull();
    await usuario.clear(campoCorreo);
    await usuario.type(campoCorreo, "otro@example.com");
    await usuario.click(screen.getByRole("button", { name: "Pedir código de acceso" }));

    await screen.findByRole("form", { name: "Introducir código" });
    const solicitudes = f.mock.calls.filter(([u]) => String(u).includes("solicitar"));
    expect(solicitudes.map(([, init]) => JSON.parse(String(init?.body)).email)).toEqual([CORREO, "otro@example.com"]);
    expect(screen.getByRole("button", { name: /Pedir otro código \(60 s\)/ })).toBeDisabled();
  });

  it("b3-ac7: al pedir el código guarda lo pendiente en sessionStorage (no en localStorage) y al entrar lo borra", async () => {
    const onVerificado = vi.fn();
    const { usuario } = await alPasoDelCodigo(onVerificado);
    expect(leerAccesoPendiente(Date.now())).toMatchObject({ correo: CORREO, criterios: CRITERIOS_PRUEBA });
    expect(window.localStorage.getItem("viajes:acceso-pendiente")).toBeNull();

    await usuario.type(screen.getByLabelText("Código de acceso"), "482139{Enter}");
    await vi.waitFor(() => expect(onVerificado).toHaveBeenCalledTimes(1));
    expect(window.sessionStorage.getItem("viajes:acceso-pendiente")).toBeNull();
  });

  it("b3-ac7: recuperado arranca en el código, con el correo enmascarado, la cuenta atrás que queda y sin pedir nada", () => {
    const f = falsoFetch();
    render(<PanelAcceso criterios={CRITERIOS_PRUEBA} onVerificado={() => {}} recuperado={{ correo: CORREO, pedidoEn: Date.now() - 18_000 }} />);
    expect(screen.getByRole("heading", { name: "Escribe tu código" })).toBeTruthy();
    expect(screen.getByText(/c•••••@example\.com/)).toBeTruthy();
    expect(screen.queryByText(CORREO)).toBeNull();
    expect(screen.getByRole("button", { name: /Pedir otro código \((41|42) s\)/ })).toBeTruthy();
    expect(f).not.toHaveBeenCalled();
  });

  it("b3-ac6: en 60 s la región viva cambia una sola vez, al llegar a 0", async () => {
    await alPasoDelCodigo();
    const region = document.querySelector("[aria-live=polite]") as HTMLElement;
    const cambios: string[] = [region.textContent ?? ""];
    new MutationObserver(() => cambios.push(region.textContent ?? "")).observe(region, { childList: true, characterData: true, subtree: true });

    for (let i = 0; i < 60; i++) await act(async () => { vi.advanceTimersByTime(1000); });
    await act(async () => {});
    expect(cambios.slice(1)).toEqual(["Ya puedes pedir otro código"]);
    expect(screen.getByRole("button", { name: "Pedir otro código" })).toBeEnabled();
  });

  it("b3-ac3: ninguna ayuda dice «dueño» y la larga va dentro de «¿No te llega el código?»", async () => {
    await alPasoDelCodigo();
    const form = screen.getByRole("form", { name: "Introducir código" });
    expect(form.textContent).not.toMatch(/dueño/i);
    const detalles = within(form).getByText("¿No te llega el código?").closest("details")!;
    expect(detalles.textContent).toMatch(/Tu código de acceso/);
    expect(screen.getByText("Puedes pegar el código o dejar que el móvil lo rellene. Caduca en una hora y es de un solo uso.")).toBeTruthy();
  });
});
