// @vitest-environment node
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { Reserva } from "@/lib/reservas/tipos";
import { proyeccionImpresion, type DiaAImprimir } from "../impresion";
import type { ParadaPublica, PlanPublico } from "../publico";

function parada(id: string, nombre: string, inicio: string, extra: Partial<ParadaPublica> = {}): ParadaPublica {
  return {
    id,
    franja_id: "manana",
    nombre,
    descripcion: "descripción interna",
    duracion_min: 60,
    prioridad: 50,
    procedencia: { fuente: "propuesto-sin-verificar" },
    coordenadas: { lat: 37.1765, lon: -3.5979 },
    horario: { inicio, fin: "11:00", recortada: false, apertura: "Abierto durante la visita" },
    ...extra,
  } as ParadaPublica;
}

function plan(dias: ParadaPublica[][], extra: Record<string, unknown> = {}): PlanPublico {
  return {
    id: "p1",
    version: 3,
    destino: "Granada",
    personas: 2,
    dias: dias.map((paradas, i) => ({
      fecha: `2027-06-${String(9 + i).padStart(2, "0")}`,
      franjas: [],
      paradas,
      ancla_alojamiento: { tipo: "usuario", direccion: "Rua das Flores 12" },
    })),
    avisos: [],
    recomendaciones: [],
    presupuesto: { total_eur: 1800, total_estimado_eur: 0, total_de_fuente_eur: 0, alojamiento_eur: 700, traslados_eur: 100, actividades_eur: 1000, por_dia: [] },
    compartidoCon: 2,
    ...extra,
  } as unknown as PlanPublico;
}

const AHORA = new Date("2027-06-08T10:30:00Z");
const RESERVA: Reserva = { id: "r1", tipo: "entrada", fecha_inicio: "2027-06-10", hora_inicio: "10:00", nombre: "Palacio", direccion: "Calle Real 1", localizador: "OCN-48213" };

function hoja(resultado: ReturnType<typeof proyeccionImpresion>) {
  if ("estado" in resultado) throw new Error("día inexistente");
  return resultado;
}

describe("proyeccionImpresion", () => {
  const tres = plan([[parada("a", "Alhambra", "09:00"), parada("b", "Mirador", "11:30")], [parada("c", "Paseo", "09:30")], []]);

  it("todos devuelve todos los días en orden; n devuelve solo ese día", () => {
    expect(hoja(proyeccionImpresion(tres, "dueno", "todos", { ahora: AHORA })).dias.map((d) => d.numero)).toEqual([1, 2, 3]);
    const uno = hoja(proyeccionImpresion(tres, "dueno", 2, { ahora: AHORA }));
    expect(uno.dias.map((d) => d.numero)).toEqual([2]);
    expect(uno.dias[0].paradas.map((p) => p.nombre)).toEqual(["Paseo"]);
    expect(uno.titulo).toBe("Granada");
    expect(uno.version).toBe(3);
    expect(uno.impresoEn).toBe(AHORA.toISOString());
  });

  it("un día fuera de rango no lanza: devuelve dia-inexistente", () => {
    for (const dia of [0, -1, 4, 1.5, Number.NaN, Infinity]) expect(proyeccionImpresion(tres, "dueno", dia)).toEqual({ estado: "dia-inexistente" });
  });

  it("ordena las paradas por hora y escribe «maps: lat,lng» con 6 decimales como mucho", () => {
    const p = plan([[parada("b", "Tarde", "15:00"), parada("a", "Mañana", "09:00", { coordenadas: { lat: 37.17654321987, lon: -3.5 } })]]);
    const paradas = hoja(proyeccionImpresion(p, "dueno", 1)).dias[0].paradas;
    expect(paradas.map((x) => x.nombre)).toEqual(["Mañana", "Tarde"]);
    expect(paradas[0].enlaceMaps).toBe("maps: 37.176543,-3.5");
  });

  it("sin coordenadas imprime su URL https; con http:, data: o javascript: no imprime nada, nunca «maps: undefined»", () => {
    const sin = (url: string | undefined) => parada("x", "Sitio", "09:00", { coordenadas: undefined, procedencia: { fuente: "osm", url } as ParadaPublica["procedencia"] });
    const enlace = (url: string | undefined) => hoja(proyeccionImpresion(plan([[sin(url)]]), "dueno", 1)).dias[0].paradas[0].enlaceMaps;
    expect(enlace("https://www.openstreetmap.org/node/1")).toBe("https://www.openstreetmap.org/node/1");
    for (const malo of ["http://x.example/a", "javascript:alert(1)", "data:text/html,<b>", "no es url", undefined, ""]) expect(enlace(malo)).toBe("");
  });

  it("imprime hora, nombre, apertura y nota de la parada", () => {
    const p = plan([[parada("a", "Alhambra", "09:00", { nota: "ir con calzado cómodo" })]]);
    const x = hoja(proyeccionImpresion(p, "dueno", 1)).dias[0].paradas[0];
    expect(x).toMatchObject({ hora: "09:00", nombre: "Alhambra", apertura: "Abierto durante la visita", nota: "ir con calzado cómodo" });
  });

  it("imprime dirección y teléfono del lugar si los hay y los omite si no (imp-ac1/imp-ac8)", () => {
    const lugar = { fuente: "osm", id: "n1", url: "https://www.openstreetmap.org/node/1", nombre_fuente: "OSM", resuelto_en: "2027-01-01", etiquetas: { direccion: "Calle Real 1, Granada", telefono: "+34 958 000 000" } };
    const p = plan([[parada("a", "Con datos", "09:00", { lugar } as Partial<ParadaPublica>), parada("b", "Sin datos", "10:00")]]);
    const [con, sin] = hoja(proyeccionImpresion(p, "dueno", 1)).dias[0].paradas;
    expect(con).toMatchObject({ direccion: "Calle Real 1, Granada", telefono: "+34 958 000 000" });
    expect(sin.direccion).toBeUndefined();
    expect(sin.telefono).toBeUndefined();
  });

  it("el dueño ve el localizador de la reserva del día con su hora; las de otros días no salen", () => {
    const otra: Reserva = { ...RESERVA, id: "r2", fecha_inicio: "2027-06-09", hora_inicio: "08:00", localizador: "OTRO-1" };
    const dia2 = hoja(proyeccionImpresion(tres, "dueno", 2, { reservas: [RESERVA, otra] })).dias[0];
    expect(dia2.reservas).toEqual([{ hora: "10:00", tipo: "Entrada", detalle: "Palacio · Calle Real 1", localizador: "OCN-48213" }]);
  });

  it("el miembro nunca recibe localizador, presupuesto, alojamiento ni personas", () => {
    const completa = plan([[parada("a", "Alhambra", "09:00")], [parada("c", "Paseo", "09:30")]], {
      reservas: [{ id: "r1", tipo: "entrada", fecha: "2027-06-10", hora: "10:00" }, { id: "r9", tipo: "hotel", fecha: "2027-06-10" }],
    });
    const texto = JSON.stringify(proyeccionImpresion(completa, "miembro", "todos", { reservas: [RESERVA] }));
    for (const prohibido of ["OCN-48213", "Rua das Flores", "1800", "presupuesto", "alojamiento", "personas", "Palacio", "Calle Real"]) expect(texto).not.toContain(prohibido);
    const dia2 = hoja(proyeccionImpresion(completa, "miembro", 2)).dias[0];
    expect(dia2.reservas).toEqual([{ hora: "10:00", tipo: "Entrada", detalle: "" }]);
  });

  // Invariante imp-ac3: para cualquier plan y campos desconocidos añadidos, el miembro no recibe lo prohibido.
  it("property: el miembro no recibe nada prohibido con días vacíos, 1 a 30 días, tildes, emojis y campos añadidos", () => {
    const nombre = fc.oneof(fc.constantFrom("Alhambra", "Ñandú ¿qué?", "😀 Café ☕", "x".repeat(80), "  espacios  "), fc.string({ maxLength: 80 }));
    const paradas = fc.array(nombre, { maxLength: 4 }).map((ns) => ns.map((n, i) => parada(`p${i}`, n, `0${i + 8}:00`)));
    const dias = fc.array(paradas, { minLength: 1, maxLength: 30 });
    fc.assert(
      fc.property(dias, fc.string(), fc.constantFrom<DiaAImprimir>("todos", 1, 2), (d, desconocido, seleccion) => {
        const p = plan(d, { campoNuevo: `SECRETO-${desconocido}`, localizador: "OCN-48213", alojamiento: "Rua das Flores 12" });
        const texto = JSON.stringify(proyeccionImpresion(p, "miembro", seleccion, { reservas: [RESERVA] }));
        for (const prohibido of ["OCN-48213", "SECRETO-", "Rua das Flores", "Calle Real"]) expect(texto).not.toContain(prohibido);
      }),
    );
  });

  it("property: con todos hay tantos días como el plan; con n válido, uno; con n inválido no lanza", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 30 }), fc.integer({ min: -3, max: 35 }), (total, n) => {
        const p = plan(Array.from({ length: total }, () => []));
        const todos = proyeccionImpresion(p, "dueno", "todos");
        expect("estado" in todos ? 0 : todos.dias.length).toBe(total);
        const uno = proyeccionImpresion(p, "dueno", n);
        if (n >= 1 && n <= total) expect(hoja(uno).dias.map((d) => d.numero)).toEqual([n]);
        else expect(uno).toEqual({ estado: "dia-inexistente" });
      }),
    );
  });

  it("property: todo enlace es «maps: lat,lng» numérico o una URL https", () => {
    const urls = fc.oneof(fc.webUrl(), fc.constantFrom("javascript:alert(1)", "data:x", "http://a.example", "//a.example", "", "https://ok.example/x"), fc.string());
    const coords = fc.option(fc.record({ lat: fc.double({ min: -90, max: 90, noNaN: true }), lon: fc.double({ min: -180, max: 180, noNaN: true }) }), { nil: undefined });
    fc.assert(
      fc.property(urls, coords, (url, coordenadas) => {
        const p = plan([[parada("a", "Sitio", "09:00", { coordenadas, procedencia: { fuente: "osm", url } as ParadaPublica["procedencia"] })]]);
        const e = hoja(proyeccionImpresion(p, "dueno", 1)).dias[0].paradas[0].enlaceMaps;
        expect(e === "" || /^maps: -?\d+(\.\d{1,6})?,-?\d+(\.\d{1,6})?$/.test(e) || (e.startsWith("https://") && new URL(e).protocol === "https:")).toBe(true);
      }),
    );
  });
});
