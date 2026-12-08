import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { IDS_PREPARATIVOS } from "@/lib/preparativos/catalogo";
import { validarMarca } from "@/lib/preparativos/validar";
import { validarGasto } from "@/lib/gastos/validar";
import { validarReserva } from "@/lib/reservas/validar";
import { TOPE_RESERVAS } from "@/lib/reservas/tipos";
import { contenidoPerfil, PERFILES, PREFIJO_PERFIL } from "../perfiles-prueba";

const INICIO = "2027-03-06"; // sábado

describe("contenido de los perfiles sembrados (contrato «Perfiles de prueba»)", () => {
  it("vacío: Lisboa, 2 días, sin reservas, gastos ni marcas", () => {
    const p = contenidoPerfil("vacio", INICIO);
    expect([p.destino, p.dias, p.reservas.length, p.gastos.length, p.marcas.length]).toEqual(["Lisboa", 2, 0, 0, 0]);
  });
  it("a medias: Roma, 4 días, 5 reservas, 4 gastos y 6 marcas, con el vuelo MAD→FCO del sábado 07:35→10:05", () => {
    const p = contenidoPerfil("a-medias", INICIO);
    expect([p.destino, p.dias, p.reservas.length, p.gastos.length, p.marcas.length]).toEqual(["Roma", 4, 5, 4, 6]);
    expect(p.reservas).toContainEqual(
      expect.objectContaining({ tipo: "vuelo", sentido: "ida", origen: "MAD", destino: "FCO", fecha_inicio: INICIO, hora_inicio: "07:35", hora_fin: "10:05" }),
    );
  });
  it("largo: Roma, 7 días, 30 reservas (el tope), 20 gastos, al menos 10 marcas y un invitado opcional", () => {
    const p = contenidoPerfil("largo", INICIO);
    expect([p.destino, p.dias, p.reservas.length, p.gastos.length]).toEqual(["Roma", 7, TOPE_RESERVAS, 20]);
    expect(p.marcas.length).toBeGreaterThanOrEqual(10);
    expect(p.conInvitado).toBe(true);
  });
  it("el título lleva el prefijo «[prueba]»", () => {
    for (const id of PERFILES) expect(contenidoPerfil(id, INICIO).titulo.startsWith(PREFIJO_PERFIL)).toBe(true);
  });
  it("invariante: para cualquier sábado de inicio todo lo sembrado pasa la validación real de las rutas", () => {
    const fecha = fc.integer({ min: 0, max: 3000 }).map((n) => new Date(Date.UTC(2026, 0, 3 + 7 * n)).toISOString().slice(0, 10));
    fc.assert(
      fc.property(fc.constantFrom(...PERFILES), fecha, (id, inicio) => {
        const p = contenidoPerfil(id, inicio);
        const fin = new Date(Date.parse(`${inicio}T00:00:00Z`) + (p.dias - 1) * 86_400_000).toISOString().slice(0, 10);
        for (const r of p.reservas) expect(validarReserva(r, { viaje: { desde: inicio, hasta: fin } }).ok).toBe(true);
        const fechas = Array.from({ length: p.dias }, (_, i) => new Date(Date.parse(`${inicio}T00:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10));
        for (const g of p.gastos) expect(validarGasto(g.entrada, { fechasViaje: fechas }).ok).toBe(true);
        const ids = p.gastos.map((g) => g.id);
        expect(new Set(ids).size).toBe(ids.length);
        const elementos = p.marcas.map((m) => m.elemento);
        expect(new Set(elementos).size).toBe(elementos.length);
        for (const m of p.marcas) {
          expect(IDS_PREPARATIVOS.has(m.elemento)).toBe(true);
          expect(validarMarca(m.elemento, m.entrada).ok).toBe(true);
        }
      }),
    );
  });
});
