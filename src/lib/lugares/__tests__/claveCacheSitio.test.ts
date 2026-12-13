// @vitest-environment node
import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { cacheSitiosMemoria, claveCacheSitio, claveEventos, claveGuia, normalizarClaveNombre } from "../cacheSitios";

describe("claveCacheSitio (dat-ac2)", () => {
  it("nombres no latinos dan claves distintas y no vacías", () => {
    const claves = ["Москва", "北京", "Αθήνα"].map((n) => claveCacheSitio(n));
    expect(new Set(claves).size).toBe(3);
    for (const c of claves) expect(c).not.toBe("");
  });

  it("una búsqueda de «北京» no recibe lo cacheado de «Москва»", async () => {
    const cache = cacheSitiosMemoria();
    await cache.guardar(`libre:${normalizarClaveNombre("Москва")}`, ["moscú"]);
    await cache.guardar(`libre:${normalizarClaveNombre("北京")}`, ["pekín"]);
    expect(await cache.obtener(`libre:${normalizarClaveNombre("北京")}`)).toEqual(["pekín"]);
  });

  it("mayúsculas, espacios repetidos y compatibilidad NFKC dan la misma clave", () => {
    expect(claveCacheSitio("  Castelo   de São Jorge ")).toBe(claveCacheSitio("castelo de são jorge"));
    expect(claveCacheSitio("ＬＩＳＢＯＡ")).toBe(claveCacheSitio("lisboa"));
    expect(claveCacheSitio("São Jorge")).toBe(claveCacheSitio("São Jorge"));
  });

  it("la ciudad forma parte de la clave", () => {
    expect(claveCacheSitio("Museo", "Lisboa")).not.toBe(claveCacheSitio("Museo", "Oporto"));
  });

  it("las claves de guía y eventos tampoco colapsan a vacío", () => {
    expect(claveGuia("es", "北京")).not.toBe(claveGuia("es", "Москва"));
    expect(claveEventos("wd", "北京")).not.toBe(claveEventos("wd", "Москва"));
  });

  it("invariante (property): nunca vacía con un carácter visible; igual si y solo si iguales tras NFKC, minúsculas y espacios", () => {
    const base = fc.constantFrom("Москва", "北京", "Αθήνα", "القاهرة", "東京", "São", "SÃO", "😀", "a", " ", " ", "　", "ﬁ", "ｆｉ");
    const texto = fc.array(base, { maxLength: 6 }).map((p) => p.join(""));
    const canon = (s: string) => s.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
    fc.assert(
      fc.property(texto, texto, (a, b) => {
        if (canon(a) !== "") expect(claveCacheSitio(a)).not.toBe("");
        expect(claveCacheSitio(a) === claveCacheSitio(b)).toBe(canon(a) === canon(b));
      }),
    );
  });
});
