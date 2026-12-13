// @vitest-environment node
import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { analizarListaSitios, contarPendientes, lineasQueQuedan, MAX_PENDIENTES } from "../importar";

const ctx = (existentes: string[] = [], pendientes = 0) => ({ existentes, pendientes });

describe("analizarListaSitios (sit-ac2)", () => {
  it("sit-ac2-c1: clasifica cada línea según el caso del diseño", () => {
    const r = analizarListaSitios("Oceanário\n\nA\nBelém\nAlfama\nChiado", ctx(["Oceanário"], 18));
    expect(r.lineas.map((l) => [l.original, l.estado])).toEqual([
      ["Oceanário", "repetido"],
      ["A", "muy-corto"],
      ["Belém", "se-anade"],
      ["Alfama", "se-anade"],
      ["Chiado", "no-cabe"],
    ]);
  });

  it("texto vacío o solo espacios: sin entradas", () => {
    expect(analizarListaSitios("", ctx()).lineas).toEqual([]);
    expect(analizarListaSitios("  \r\n \n", ctx()).lineas).toEqual([]);
  });

  it("\\r\\n da lo mismo que \\n y colapsa espacios", () => {
    const a = analizarListaSitios("Castelo  de   São Jorge\r\nPastéis de Belém", ctx());
    expect(a.lineas.map((l) => l.nombre)).toEqual(["Castelo de São Jorge", "Pastéis de Belém"]);
  });

  it("sit-ac1: repetidos sin distinguir mayúsculas ni forma Unicode, también contra existentes", () => {
    const nfd = "São Jorge";
    const r = analizarListaSitios(`Castelo de São Jorge\ncastelo de são jorge\n${nfd}`, ctx(["São Jorge"]));
    expect(r.lineas.map((l) => l.estado)).toEqual(["se-anade", "repetido", "repetido"]);
  });

  it("límites de longitud en puntos de código", () => {
    const de80 = "😀".repeat(80);
    const r = analizarListaSitios(`${de80}\n${"x".repeat(81)}\nab`, ctx());
    expect(r.lineas.map((l) => l.estado)).toEqual(["se-anade", "muy-largo", "se-anade"]);
  });

  it("invariantes (property): una entrada por línea no vacía y nº de se-anade = min(válidas distintas, hueco)", () => {
    const linea = fc.oneof(
      fc.constantFrom("", " ", "A", "São Paulo", "SÃO PAULO", "São Paulo", "😀😀", "x".repeat(81), "Museu", "museu"),
      fc.string({ maxLength: 90 }).map((s) => s.replace(/[\r\n]/g, " ")),
    );
    fc.assert(
      fc.property(fc.array(linea, { maxLength: 60 }), fc.integer({ min: 0, max: MAX_PENDIENTES }), fc.constantFrom("\n", "\r\n"), (lineas, pendientes, sep) => {
        const { lineas: r } = analizarListaSitios(lineas.join(sep), ctx([], pendientes));
        const noVacias = lineas.filter((l) => l.replace(/\s+/g, " ").trim() !== "");
        expect(r).toHaveLength(noVacias.length);
        const anadidos = r.filter((l) => l.estado === "se-anade");
        const claves = anadidos.map((l) => l.nombre!.normalize("NFC").toLowerCase());
        expect(new Set(claves).size).toBe(claves.length);
        for (const l of anadidos) {
          const n = Array.from(l.nombre!).length;
          expect(n).toBeGreaterThanOrEqual(2);
          expect(n).toBeLessThanOrEqual(80);
          expect(l.nombre).not.toMatch(/[\r\n]/);
        }
        const validasDistintas = r.filter((l) => l.estado === "se-anade" || l.estado === "no-cabe").length;
        expect(anadidos.length).toBe(Math.min(validasDistintas, MAX_PENDIENTES - pendientes));
      }),
    );
  });
});

describe("lineasQueQuedan (sit-ac10)", () => {
  it("devuelve las que no son se-anade ni repetido, en su posición original", () => {
    // Con 18 pendientes caben 2: Belém y Chiado; Alfama no cabe, «A» es corta.
    const r = analizarListaSitios("Belém\nOceanário\nA\nChiado\nAlfama", ctx(["Oceanário"], 18));
    expect(lineasQueQuedan(r.lineas)).toEqual(["A", "Alfama"]);
  });

  it("property: exactamente las líneas cuyo estado no es se-anade ni repetido, en orden", () => {
    fc.assert(
      fc.property(fc.array(fc.constantFrom("A", "Belém", "belém", "x".repeat(81), "Alfama", "😀"), { maxLength: 40 }), fc.integer({ min: 0, max: 20 }), (ls, p) => {
        const { lineas } = analizarListaSitios(ls.join("\n"), ctx([], p));
        const esperado = lineas.filter((l) => l.estado !== "se-anade" && l.estado !== "repetido").map((l) => l.original);
        expect(lineasQueQuedan(lineas)).toEqual(esperado);
      }),
    );
  });
});

describe("analizarListaSitios con enlaces (enl-ac1)", () => {
  it("el nombre de un enlace se añade marcado y el enlace corto se rechaza sin nombre", () => {
    const r = analizarListaSitios(
      "https://www.google.com/maps/search/?api=1&query=Miradouro+da+Senhora+do+Monte\nhttps://maps.app.goo.gl/x7Q2\njavascript:alert(1)",
      ctx(),
    );
    expect(r.lineas).toEqual([
      { original: "https://www.google.com/maps/search/?api=1&query=Miradouro+da+Senhora+do+Monte", nombre: "Miradouro da Senhora do Monte", delEnlace: true, estado: "se-anade" },
      { original: "https://maps.app.goo.gl/x7Q2", estado: "enlace-corto" },
      { original: "javascript:alert(1)", estado: "enlace-sin-nombre" },
    ]);
    expect(lineasQueQuedan(r.lineas)).toEqual(["https://maps.app.goo.gl/x7Q2", "javascript:alert(1)"]);
  });

  it("un enlace cuyo nombre ya existe es repetido", () => {
    const r = analizarListaSitios("https://www.google.com/maps/place/Torre+de+Bel%C3%A9m/@38.69,-9.21,17z", ctx(["torre de belém"]));
    expect(r.lineas[0].estado).toBe("repetido");
  });
});

describe("contarPendientes (sit-ac1: contador «N de 20 pendientes»)", () => {
  const propia = (id: string, estadoSitio?: "buscando" | "resuelto" | "no-encontrado" | "error") => ({ id, estadoSitio });

  it("cuenta solo los que se están buscando, más los provisionales aún sin confirmar", () => {
    const propias = [propia("a", "buscando"), propia("b", "resuelto"), propia("c", "no-encontrado"), propia("d", "buscando")];
    expect(contarPendientes(propias, new Set(), {}, 0)).toBe(2);
    expect(contarPendientes(propias, new Set(), {}, 2)).toBe(4);
  });

  it("al quitar un sitio baja, y al corregir uno ya resuelto vuelve a contar", () => {
    const propias = [propia("a", "buscando"), propia("b", "resuelto")];
    expect(contarPendientes(propias, new Set(["a"]), {}, 0)).toBe(0);
    expect(contarPendientes(propias, new Set(), { b: "Otro nombre" }, 0)).toBe(2);
  });

  it("un sitio quitado y corregido a la vez no cuenta", () => {
    expect(contarPendientes([propia("a", "resuelto")], new Set(["a"]), { a: "X" }, 0)).toBe(0);
  });
});
