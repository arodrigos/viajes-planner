// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Reserva } from "@/lib/reservas/tipos";
import { franjasComoArray } from "../config-franjas";
import { generarIcsPlan } from "../calendario";
import type { Plan } from "../tipos";

const franjas = franjasComoArray("Toledo");
const plan = (version: number): Plan =>
  ({
    id: "plan-uid",
    version,
    destino: "Toledo",
    personas: 2,
    dias: [
      {
        fecha: "2026-11-07",
        franjas,
        paradas: [
          { id: "pa", franja_id: franjas[0].id, nombre: "Catedral", descripcion: "x", duracion_min: 90, prioridad: 80, procedencia: { fuente: "propuesto-sin-verificar" } },
          { id: "pb", franja_id: franjas[1].id, nombre: "Mirador", descripcion: "x", duracion_min: 60, prioridad: 60, procedencia: { fuente: "propuesto-sin-verificar" } },
        ],
      },
    ],
  }) as Plan;
const RESERVAS: Reserva[] = [
  { id: "r1", tipo: "entrada", fecha_inicio: "2026-11-07", hora_inicio: "10:00", nombre: "Alcázar" },
  { id: "r2", tipo: "hotel", fecha_inicio: "2026-11-07", fecha_fin: "2026-11-08", nombre: "Hotel" },
];
const lineas = (ics: string, campo: string) => ics.split(/\r\n/).filter((l) => l.startsWith(`${campo}:`)).map((l) => l.slice(campo.length + 1));

describe("generarIcsPlan: UID estable y SEQUENCE (dat-ac4)", () => {
  it("dos descargas de la misma versión dan los mismos UID, en el mismo orden y sin repetir", () => {
    const a = generarIcsPlan(plan(3), { perfil: null }, RESERVAS).contenido;
    const b = generarIcsPlan(plan(3), { perfil: null }, RESERVAS).contenido;
    expect(lineas(a, "UID")).toEqual(["parada-pa@viajes-planner", "parada-pb@viajes-planner", "reserva-r2@viajes-planner", "reserva-r1@viajes-planner"]);
    expect(lineas(b, "UID")).toEqual(lineas(a, "UID"));
  });

  it("SEQUENCE es la versión del plan", () => {
    const ics = generarIcsPlan(plan(7), { perfil: null }, RESERVAS).contenido;
    expect(lineas(ics, "SEQUENCE")).toEqual(["7", "7", "7", "7"]);
  });

  it("el invitado recibe los mismos UID de reserva", () => {
    const ics = generarIcsPlan(plan(2), { perfil: null }, RESERVAS, false).contenido;
    expect(lineas(ics, "UID")).toContain("reserva-r1@viajes-planner");
  });
});
