import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { agruparPorDia, descripcionReserva, encabezadoDia, horaPrincipalReserva, resumenReservas } from "../presentar";
import { TOPE_RESERVAS, TIPOS_RESERVA, type Reserva } from "../tipos";

const vueloIda: Reserva = { id: "v1", tipo: "vuelo", sentido: "ida", fecha_inicio: "2027-04-10", hora_inicio: "07:35", fecha_fin: "2027-04-10", hora_fin: "10:05", origen: "MAD", destino: "FCO" };

describe("horaPrincipalReserva (b2-ac1)", () => {
  it("el vuelo de ida del perfil «a medias» dice «Sale 07:35», no la llegada", () => {
    expect(horaPrincipalReserva(vueloIda)).toEqual({ hora: "07:35", texto: "Sale 07:35" });
  });
  it("el tren de vuelta que llega al día siguiente enseña su salida 23:50", () => {
    const tren: Reserva = { id: "t", tipo: "tren", sentido: "vuelta", fecha_inicio: "2027-04-12", hora_inicio: "23:50", fecha_fin: "2027-04-13", hora_fin: "01:10", origen: "Roma", destino: "Florencia" };
    expect(horaPrincipalReserva(tren)?.texto).toBe("Sale 23:50");
  });
  it("el hotel dice «Entrada 15:00», la entrada «A las 10:30» y sin hora no hay hora principal", () => {
    expect(horaPrincipalReserva({ id: "h", tipo: "hotel", nombre: "Sole", fecha_inicio: "2027-04-10", hora_inicio: "15:00" })?.texto).toBe("Entrada 15:00");
    expect(horaPrincipalReserva({ id: "e", tipo: "entrada", nombre: "Borghese", fecha_inicio: "2027-04-11", hora_inicio: "10:30" })?.texto).toBe("A las 10:30");
    expect(horaPrincipalReserva({ id: "h", tipo: "hotel", nombre: "Sole", fecha_inicio: "2027-04-10" })).toBeNull();
  });

  const hora = fc.constantFrom("00:00", "07:35", "12:00", "23:59");
  const texto = fc.constantFrom("Roma", "Zürich ✈️", "São Paulo", " ", "", "Ñandú  👨‍👩‍👧");
  it("invariante: para cualquier reserva la hora principal es la de salida o entrada, nunca la de llegada", () => {
    fc.assert(
      fc.property(fc.constantFrom(...TIPOS_RESERVA), fc.constantFrom("ida" as const, "vuelta" as const), hora, fc.option(hora, { nil: undefined }), texto, texto, (tipo, sentido, ini, fin, origen, destino) => {
        const r: Reserva = { id: "x", tipo, sentido, fecha_inicio: "2027-04-10", hora_inicio: ini, hora_fin: fin, fecha_fin: "2027-04-11", origen, destino, nombre: origen };
        const p = horaPrincipalReserva(r);
        expect(p?.hora).toBe(ini);
        if (fin && fin !== ini) expect(p?.texto).not.toContain(fin);
      }),
    );
  });
});

const reserva = (i: number): Reserva => ({ id: `r${i % 7}`, tipo: "entrada", nombre: `E${i}`, fecha_inicio: "2027-04-10", hora_inicio: "10:30" });

describe("resumenReservas (b2-ac2)", () => {
  it("5 reservas → «5 de 30 · te quedan 25» y 0 → «0 de 30 · te quedan 30»", () => {
    expect(resumenReservas(Array.from({ length: 5 }, (_, i) => reserva(i))).texto).toBe("5 de 30 · te quedan 25");
    expect(resumenReservas([]).texto).toBe("0 de 30 · te quedan 30");
  });
  it("con 30 dice «no te quedan», no «te quedan 0»", () => {
    expect(resumenReservas(Array.from({ length: 30 }, (_, i) => reserva(i))).texto).toBe("30 de 30 · no te quedan");
  });
  it("invariante: usadas + quedan = 30 y 0 ≤ quedan ≤ 30 para 0..30 reservas, con ids repetidos", () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: 0, max: 3 }), { maxLength: TOPE_RESERVAS }), (ids) => {
        const lista = ids.map((n, i) => ({ ...reserva(i), id: `r${n}` }));
        const r = resumenReservas(lista);
        expect(r.usadas).toBe(lista.length);
        expect(r.usadas + r.quedan).toBe(TOPE_RESERVAS);
        expect(r.quedan).toBeGreaterThanOrEqual(0);
        expect(r.quedan).toBeLessThanOrEqual(TOPE_RESERVAS);
        expect(r.texto.includes("te quedan 0")).toBe(false);
      }),
    );
  });
});

describe("agruparPorDia (b2-ac2)", () => {
  it("encabezado «Sáb 10 de abril» y orden cronológico con un único encabezado por día", () => {
    expect(encabezadoDia("2027-04-10")).toBe("Sáb 10 de abril");
    const g = agruparPorDia([
      { id: "b", tipo: "entrada", nombre: "B", fecha_inicio: "2027-04-10", hora_inicio: "18:00" },
      { id: "c", tipo: "entrada", nombre: "C", fecha_inicio: "2027-04-11", hora_inicio: "09:00" },
      { id: "a", tipo: "entrada", nombre: "A", fecha_inicio: "2027-04-10", hora_inicio: "09:00" },
    ]);
    expect(g.map((x) => x.encabezado)).toEqual(["Sáb 10 de abril", "Dom 11 de abril"]);
    expect(g[0].reservas.map((r) => r.id)).toEqual(["a", "b"]);
  });
  it("sin reservas no hay grupos", () => {
    expect(agruparPorDia([])).toEqual([]);
  });
});

describe("descripcionReserva", () => {
  it("nombra el tipo y la ruta o el nombre", () => {
    expect(descripcionReserva(vueloIda)).toBe("vuelo MAD → FCO");
    expect(descripcionReserva({ id: "h", tipo: "hotel", nombre: "Hotel Sole", fecha_inicio: "2027-04-10" })).toBe("hotel Hotel Sole");
  });
});
