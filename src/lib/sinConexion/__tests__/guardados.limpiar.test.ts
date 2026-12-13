// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { colaDeSalida } from "@/lib/gastos/cola";
import { colaPreparativos } from "@/lib/preparativos/cola";
import { CLAVE_USUARIO_COPIAS, limpiarDatosDeOtroUsuario } from "../guardados";
import { falsaCacheStorage } from "./cacheFalsa";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";

async function dejarDatosDeA() {
  await colaDeSalida().encolar({ clave: "gasto:1", ambito: "plan-a", tipo: "guardar", url: "/api/plan/plan-a/gastos/1", cuerpo: {} });
  await colaPreparativos().encolar({ clave: "prep:1", ambito: "plan-a", tipo: "guardar", url: "/api/plan/plan-a/preparativos/1", cuerpo: {} });
  vi.stubGlobal("caches", falsaCacheStorage({ "viajes-datos": { "http://localhost/api/plan/plan-a": "{}" } }));
}

describe("limpiarDatosDeOtroUsuario (seg-ac6)", () => {
  beforeEach(async () => {
    localStorage.clear();
    vi.unstubAllGlobals();
    await colaDeSalida().vaciarTodo();
    await colaPreparativos().vaciarTodo();
  });

  it("si entra B tras A, no queda ninguna copia ni operación de A", async () => {
    await dejarDatosDeA();
    await limpiarDatosDeOtroUsuario(A);
    await dejarDatosDeA();
    await limpiarDatosDeOtroUsuario(B);

    expect(await colaDeSalida().pendientes("plan-a")).toEqual([]);
    expect(await colaPreparativos().pendientes("plan-a")).toEqual([]);
    expect(await caches.has("viajes-datos")).toBe(false);
    expect(localStorage.getItem(CLAVE_USUARIO_COPIAS)).toBe(B);
  });

  it("si vuelve el mismo usuario conserva sus gastos pendientes", async () => {
    await dejarDatosDeA();
    await limpiarDatosDeOtroUsuario(A);
    await dejarDatosDeA();
    await limpiarDatosDeOtroUsuario(A);

    expect(await colaDeSalida().pendientes("plan-a")).toHaveLength(1);
    expect(await colaPreparativos().pendientes("plan-a")).toEqual([]);
  });

  it("con copias sin dueño conocido (anteriores a la marca) borra también los gastos", async () => {
    await dejarDatosDeA();
    await limpiarDatosDeOtroUsuario(A);
    expect(await colaDeSalida().pendientes("plan-a")).toEqual([]);
  });

  it("sin id de usuario borra todo y no guarda marca", async () => {
    await dejarDatosDeA();
    await limpiarDatosDeOtroUsuario("");
    expect(await colaDeSalida().pendientes("plan-a")).toEqual([]);
    expect(localStorage.getItem(CLAVE_USUARIO_COPIAS)).toBeNull();
  });
});
