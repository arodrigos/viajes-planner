// @vitest-environment node
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { crearSondeo, type RelojSondeo, type ResultadoConsulta } from "../sondeo";

// Reloj manual: avanzar() dispara los temporizadores vencidos en orden, sin
// esperas reales (un test que duerme de verdad es un test que falla al azar).
class RelojFalso implements RelojSondeo {
  t = 0;
  private n = 0;
  private cola = new Map<number, { en: number; fn: () => void }>();
  setTimeout(fn: () => void, ms: number) {
    const id = ++this.n;
    this.cola.set(id, { en: this.t + ms, fn });
    return id;
  }
  clearTimeout(h: unknown) {
    this.cola.delete(h as number);
  }
  async avanzar(ms: number) {
    const fin = this.t + ms;
    for (;;) {
      const sig = [...this.cola.entries()].filter(([, e]) => e.en <= fin).sort((a, b) => a[1].en - b[1].en)[0];
      if (!sig) break;
      this.cola.delete(sig[0]);
      this.t = sig[1].en;
      sig[1].fn();
      // deja que las promesas de consultar() se resuelvan antes de seguir
      for (let i = 0; i < 5; i++) await Promise.resolve();
    }
    this.t = fin;
  }
  pendientes() {
    return this.cola.size;
  }
}

const ok = (estado: string): ResultadoConsulta => ({ tipo: "ok", estado });
const http = (status: number): ResultadoConsulta => ({ tipo: "http", status });
const red: ResultadoConsulta = { tipo: "red" };

function montar(respuestas: ResultadoConsulta[], aleatorio = () => 0.5) {
  const reloj = new RelojFalso();
  let llamadas = 0;
  const terminados: string[] = [];
  const avisos: (string | null)[] = [];
  const sondeo = crearSondeo({
    consultar: async () => respuestas[Math.min(llamadas++, respuestas.length - 1)],
    reloj,
    aleatorio,
    alTerminar: (m) => terminados.push(m),
    alCambiarAviso: (a) => avisos.push(a),
  });
  return { reloj, sondeo, terminados, avisos, llamadas: () => llamadas };
}

describe("crearSondeo", () => {
  it("prog-ac2-c1: en-curso, en-curso, completado → 3 consultas, alTerminar una vez y silencio después", async () => {
    const m = montar([ok("en-curso"), ok("en-curso"), ok("completado")]);
    m.sondeo.iniciar();
    await m.reloj.avanzar(9000);
    expect(m.llamadas()).toBe(3);
    expect(m.terminados).toEqual(["completado"]);
    await m.reloj.avanzar(600_000);
    m.sondeo.visibilidad(true);
    m.sondeo.enLinea();
    await m.reloj.avanzar(600_000);
    expect(m.llamadas()).toBe(3);
  });

  it.each([
    ["fallido", ok("fallido"), "fallido"],
    ["caducado", ok("caducado"), "caducado"],
    ["401", http(401), "sesion-caducada"],
    ["404", http(404), "no-existe"],
  ])("prog-ac2: tras %s no hay más consultas en 10 minutos", async (_n, resp, motivo) => {
    const m = montar([ok("en-curso"), ok("en-curso"), resp]);
    m.sondeo.iniciar();
    await m.reloj.avanzar(9000);
    expect(m.terminados).toEqual([motivo]);
    const antes = m.llamadas();
    await m.reloj.avanzar(600_000);
    expect(m.llamadas()).toBe(antes);
  });

  it("prog-ac4: oculta no consulta; al volver visible consulta en ≤100 ms", async () => {
    const m = montar([ok("en-curso")]);
    m.sondeo.iniciar();
    await m.reloj.avanzar(1);
    expect(m.llamadas()).toBe(1);
    m.sondeo.visibilidad(false);
    await m.reloj.avanzar(120_000);
    expect(m.llamadas()).toBe(1);
    m.sondeo.visibilidad(true);
    await m.reloj.avanzar(100);
    expect(m.llamadas()).toBe(2);
  });

  it("prog-ac5: la espera crece 3, 6, 12, 24, 30 s con jitter fijo y vuelve a 3 s tras un éxito", async () => {
    const m = montar([red, red, red, red, red, red, ok("en-curso"), ok("en-curso")]);
    m.sondeo.iniciar();
    await m.reloj.avanzar(0);
    const esperas = [3000, 6000, 12000, 24000, 30000, 30000];
    let n = m.llamadas();
    expect(n).toBe(1);
    for (const e of esperas) {
      await m.reloj.avanzar(e - 1);
      expect(m.llamadas()).toBe(n);
      await m.reloj.avanzar(1);
      n++;
      expect(m.llamadas()).toBe(n);
    }
    // el éxito (7.ª respuesta) devuelve la espera a 3 s
    await m.reloj.avanzar(2999);
    expect(m.llamadas()).toBe(n);
    await m.reloj.avanzar(1);
    expect(m.llamadas()).toBe(n + 1);
  });

  it("prog-ac3/ac12: red → sin-conexion; 2 5xx no avisan, 3 sí 'servidor'; el éxito limpia", async () => {
    const m = montar([red, http(503), http(503), http(503), ok("en-curso")]);
    m.sondeo.iniciar();
    await m.reloj.avanzar(0);
    expect(m.sondeo.aviso()).toBe("sin-conexion");
    await m.reloj.avanzar(3000);
    expect(m.sondeo.aviso()).toBeNull(); // un solo 5xx, y el error de red ya no manda
    await m.reloj.avanzar(6000);
    expect(m.sondeo.aviso()).toBeNull(); // dos seguidos
    await m.reloj.avanzar(12000);
    expect(m.sondeo.aviso()).toBe("servidor");
    await m.reloj.avanzar(24000);
    expect(m.sondeo.aviso()).toBeNull();
  });

  it("online consulta enseguida aunque falten 30 s", async () => {
    const m = montar([red, red, red, red, red, ok("en-curso")]);
    m.sondeo.iniciar();
    await m.reloj.avanzar(3000 + 6000 + 12000 + 24000);
    expect(m.llamadas()).toBe(5);
    m.sondeo.enLinea();
    await m.reloj.avanzar(10);
    expect(m.llamadas()).toBe(6);
  });

  // Invariantes de la matriz de respuestas y eventos: fast-check con las
  // secuencias vacías, de un solo elemento y largas.
  const respuesta = fc.constantFrom<ResultadoConsulta>(ok("en-curso"), ok("encolado"), ok("pausado-por-cuota"), ok("completado"), ok("fallido"), ok("caducado"), http(401), http(404), http(500), http(503), red);
  const evento = fc.constantFrom("visible", "oculto", "online", "esperar");

  it("invariante: tras terminal/401/404 no hay consulta nunca más; oculto no consulta", async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(respuesta, { maxLength: 30 }), fc.array(evento, { maxLength: 40 }), async (resps, eventos) => {
        const reloj = new RelojFalso();
        let llamadas = 0;
        let terminado = false;
        let oculto = false;
        let violacion = "";
        const sondeo = crearSondeo({
          consultar: async () => {
            if (terminado) violacion = "consulta tras terminal";
            if (oculto) violacion = "consulta con la pestaña oculta";
            const r = resps[Math.min(llamadas++, resps.length - 1)] ?? ok("en-curso");
            if ((r.tipo === "ok" && ["completado", "fallido", "caducado"].includes(r.estado)) || (r.tipo === "http" && (r.status === 401 || r.status === 404))) terminado = true;
            return r;
          },
          reloj,
          aleatorio: Math.random,
          alTerminar: () => {},
          alCambiarAviso: () => {},
        });
        sondeo.iniciar();
        await reloj.avanzar(0);
        for (const e of eventos) {
          if (e === "visible") { oculto = false; sondeo.visibilidad(true); }
          else if (e === "oculto") { oculto = true; sondeo.visibilidad(false); }
          else if (e === "online") sondeo.enLinea();
          else await reloj.avanzar(40_000);
          await reloj.avanzar(10);
        }
        expect(violacion).toBe("");
      }),
      { numRuns: 60 },
    );
  });

  it("invariante: la espera tras k errores seguidos queda entre 2,4 s y 36 s y vuelve a 3 s con un éxito", async () => {
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: 0, max: 100 }), fc.double({ min: 0, max: 0.999999, noNaN: true }), async (k, r) => {
        const resps: ResultadoConsulta[] = [...Array<ResultadoConsulta>(k).fill(red), ok("en-curso"), ok("en-curso")];
        const m = montar(resps, () => r);
        m.sondeo.iniciar();
        await m.reloj.avanzar(0);
        for (let i = 1; i <= k; i++) {
          // la siguiente consulta no antes de 2,4 s ni después de 36 s: se avanza
          // a saltos de 100 ms (menos que la espera mínima) hasta que salga una
          const antes = m.llamadas();
          await m.reloj.avanzar(2399);
          expect(m.llamadas()).toBe(antes);
          let transcurrido = 2399;
          while (m.llamadas() === antes && transcurrido < 36_000) {
            await m.reloj.avanzar(100);
            transcurrido += 100;
          }
          expect(m.llamadas()).toBe(antes + 1);
          expect(transcurrido).toBeLessThanOrEqual(36_100);
        }
        const antes = m.llamadas();
        // tras el éxito (que llega como consulta k+1) la espera vuelve a ≤ 3,6 s
        // (hasta 100 ms ya corridos del salto del bucle anterior)
        await m.reloj.avanzar(2300);
        expect(m.llamadas()).toBe(antes);
        await m.reloj.avanzar(3600 - 2300);
        expect(m.llamadas()).toBe(antes + 1);
      }),
      { numRuns: 25 },
    );
  });
});
