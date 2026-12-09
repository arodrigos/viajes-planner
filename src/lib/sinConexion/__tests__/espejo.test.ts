import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { MarcaLocal } from "@/lib/preparativos/vista";
import type { OperacionCola } from "../colaSalida";
import { leerEspejoConPendientes } from "../espejo";

const PREFIJO = "marca:plan-1:";
const ESTADOS = ["pendiente", "hecho", "no_hace_falta"] as const;
const sello = (n: number) => new Date(Date.UTC(2027, 0, 1) + n * 1000).toISOString();

const op = (elemento: string, estado: MarcaLocal["estado"], n: number, rev: number): OperacionCola => ({
  clave: PREFIJO + elemento, ambito: "plan-1", tipo: "guardar", url: "", cuerpo: { estado, actualizado_cliente: sello(n) }, creada: "", intentos: 0, estado: "pendiente", rev,
});
const marca = (elemento: string, estado: MarcaLocal["estado"], n: number): MarcaLocal => ({ elemento, estado, actualizado_cliente: sello(n) });

describe("leerEspejoConPendientes", () => {
  it("un pendiente más nuevo que el espejo gana", () => {
    expect(leerEspejoConPendientes([marca("silla", "pendiente", 1)], [op("silla", "hecho", 2, 1)], PREFIJO)).toEqual([marca("silla", "hecho", 2)]);
  });
  it("un pendiente más viejo que el espejo pierde", () => {
    expect(leerEspejoConPendientes([marca("silla", "hecho", 5)], [op("silla", "pendiente", 2, 1)], PREFIJO)).toEqual([marca("silla", "hecho", 5)]);
  });
  it("sin espejo, el pendiente se ve", () => {
    expect(leerEspejoConPendientes([], [op("silla", "hecho", 1, 1)], PREFIJO)).toEqual([marca("silla", "hecho", 1)]);
  });
  it("ignora rechazadas y claves de otro plan", () => {
    const rechazada = { ...op("silla", "hecho", 9, 2), estado: "rechazada" as const };
    const ajena = { ...op("gorra", "hecho", 9, 3), clave: "marca:otro:gorra" };
    expect(leerEspejoConPendientes([marca("silla", "pendiente", 1)], [rechazada, ajena], PREFIJO)).toEqual([marca("silla", "pendiente", 1)]);
  });

  // Invariante del diseño: para cualquier combinación, cada elemento acaba con la
  // marca de sello más alto entre espejo y pendientes (el pendiente, en empate).
  it("propiedad: gana siempre el sello más nuevo, con duplicados, vacío y hasta 100 elementos", () => {
    const elemento = fc.constantFrom("silla", "pasaporte", "ñandú 🧳", "a b", "x");
    const estado = fc.constantFrom(...ESTADOS);
    const lista = fc.array(fc.record({ elemento, estado, n: fc.integer({ min: 0, max: 50 }) }), { maxLength: 100 });
    fc.assert(
      fc.property(lista, lista, (e, p) => {
        const unicosEspejo = [...new Map(e.map((x) => [x.elemento, x])).values()];
        const esperado = new Map<string, number>(unicosEspejo.map((x) => [x.elemento, x.n]));
        // Los pendientes se aplican en orden de rev (el índice): el más nuevo gana o empata.
        p.forEach((x) => {
          const previo = esperado.get(x.elemento);
          if (previo === undefined || previo <= x.n) esperado.set(x.elemento, x.n);
        });
        const salida = leerEspejoConPendientes(unicosEspejo.map((x) => marca(x.elemento, x.estado, x.n)), p.map((x, i) => op(x.elemento, x.estado, x.n, i)), PREFIJO);
        expect(new Set(salida.map((m) => m.elemento)).size).toBe(salida.length);
        expect(salida.length).toBe(esperado.size);
        for (const m of salida) expect(m.actualizado_cliente).toBe(sello(esperado.get(m.elemento)!));
      }),
    );
  });
});
