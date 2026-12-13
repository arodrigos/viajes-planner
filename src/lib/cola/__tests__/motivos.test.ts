// @vitest-environment node
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { clasificarFallo, esReintentable, MOTIVOS, type MotivoFallo } from "../motivos";
import { TiempoAgotadoEjecutor } from "@/lib/trabajador/ejecutorModelo";

describe("clasificarFallo (cola-ac6)", () => {
  it("un stderr con ruta, criterios y variable de entorno no deja nada de eso en el detalle", () => {
    const stderr = [
      "error en /home/viajes-trabajador/.claude/settings.json",
      "<criterios-usuario>destino: Roma, hijos: Mateo 7 años</criterios-usuario>",
      "falta SUPABASE_SERVICE_ROLE_KEY",
    ].join("\n");
    const { detalle } = clasificarFallo(new Error(`claude terminó con código 1: ${stderr}`));
    expect(detalle).not.toContain("/home/viajes-trabajador");
    expect(detalle).not.toContain("Mateo");
    expect(detalle).not.toContain("SUPABASE_SERVICE_ROLE_KEY");
    expect(detalle.length).toBeLessThanOrEqual(500);
  });

  it("clasifica cada familia de error con su motivo y su carácter transitorio", () => {
    const caso = (e: unknown) => {
      const r = clasificarFallo(e);
      return [r.motivo, r.transitorio];
    };
    expect(caso(new TiempoAgotadoEjecutor(2000))).toEqual(["tiempo-agotado", true]);
    expect(caso(new DOMException("timeout", "TimeoutError"))).toEqual(["servicio-externo", true]);
    expect(caso(new TypeError("fetch failed"))).toEqual(["servicio-externo", true]);
    expect(caso(new Error("La salida de claude no es JSON válido"))).toEqual(["modelo-fallo", true]);
    expect(caso(Object.assign(new Error("spawn E2BIG"), { code: "E2BIG" }))).toEqual(["datos-invalidos", false]);
    expect(caso("algo raro")).toEqual(["modelo-fallo", true]);
  });

  it("esReintentable es falso solo para los motivos definitivos", () => {
    const definitivos: MotivoFallo[] = ["plan-invalido", "datos-invalidos"];
    for (const m of MOTIVOS) expect(esReintentable(m)).toBe(!definitivos.includes(m));
  });

  // Invariante: para cualquier error, motivo de la lista cerrada y detalle
  // acotado y sin ruta, sin criterios ni variables de entorno. El generador
  // incluye vacío, megas de stderr, tildes, emojis y objetos sin message.
  it("property: motivo cerrado y detalle saneado para cualquier error", () => {
    const relleno = fc.oneof(fc.string(), fc.constantFrom("", "ñandú áéíóú", "🔥🧳 viaje", "  \n\t  "), fc.string({ minLength: 600, maxLength: 3000 }));
    const error = fc.oneof(
      relleno.map((s) => new Error(s)),
      relleno,
      fc.constant({}),
      fc.constant(null),
      fc.constant(undefined),
      fc.record({ message: fc.integer() }),
    );
    const secreto = fc.constantFrom("/home/viajes-trabajador/.claude", "/var/lib/x/y", "SUPABASE_SERVICE_ROLE_KEY", "CRON_SECRET");
    fc.assert(
      fc.property(error, secreto, relleno, (e, s, r) => {
        const sucio = e instanceof Error ? new Error(`${e.message} ${s} <criterios-usuario>${r}FUGA</criterios-usuario>`) : e;
        const res = clasificarFallo(sucio);
        expect(MOTIVOS).toContain(res.motivo);
        expect(Array.from(res.detalle).length).toBeLessThanOrEqual(500);
        expect(res.detalle).not.toMatch(/\/home\/|\/var\/lib|SUPABASE_SERVICE_ROLE_KEY|CRON_SECRET|FUGA|<criterios-usuario>/);
      }),
      { numRuns: 200 },
    );
  });
});
