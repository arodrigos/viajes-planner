import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fc from "fast-check";

// es-4: el cliente de Auth es un doble; nada de esto llega a Supabase real.
const signInWithOtp = vi.fn();
const rpc = vi.fn();
vi.mock("@/lib/db/cliente", () => ({ clienteAnonimo: () => ({ auth: { signInWithOtp } }), clienteServicio: () => ({ rpc }) }));

import { ESPERA_MINIMA_MS, MENSAJE_CODIGO_SOLICITADO, POST } from "./manejador";

const CORREO = "familia@example.com";

function peticion(cuerpo: Record<string, unknown>) {
  return new Request("http://localhost/api/acceso/solicitar-codigo", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(cuerpo),
  });
}

// La espera mínima (#387) corre con el reloj falso: cada llamada lo avanza lo justo.
async function post(cuerpo: Record<string, unknown>) {
  const pendiente = POST(peticion(cuerpo));
  await vi.advanceTimersByTimeAsync(ESPERA_MINIMA_MS);
  return pendiente;
}

async function respuesta(email: string) {
  const r = await post({ email });
  return { status: r.status, cuerpo: await r.json() };
}

let aviso: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("CORREOS_PERMITIDOS", CORREO);
  // El CI lo define a nivel de job para los e2e; aquí no debe colarse en el límite propio.
  vi.stubEnv("SOLICITUD_CODIGO_SIN_LIMITE", "");
  signInWithOtp.mockReset();
  rpc.mockReset();
  rpc.mockResolvedValue({ data: true, error: null });
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "clave-de-prueba");
  aviso = vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  aviso.mockRestore();
});

const ESPERADO = { status: 200, cuerpo: { ok: true, mensaje: MENSAJE_CODIGO_SOLICITADO } };

describe("POST /api/acceso/solicitar-codigo (es-2, es-5)", () => {
  it("envío correcto: 200 con el mensaje fijo y sin log", async () => {
    signInWithOtp.mockResolvedValue({ error: null });
    expect(await respuesta(CORREO)).toEqual(ESPERADO);
    expect(signInWithOtp).toHaveBeenCalledTimes(1);
    expect(aviso).not.toHaveBeenCalled();
  });

  it("correo no autorizado: misma respuesta y 0 llamadas", async () => {
    expect(await respuesta("intruso@fuera.com")).toEqual(ESPERADO);
    expect(signInWithOtp).not.toHaveBeenCalled();
  });

  it.each([
    ["límite", { status: 429, code: "over_email_send_rate_limit", message: "you can only request this after 59 seconds" }, "limite-envios", 429],
    ["límite con code desconocido", { status: 429, code: "limite_nuevo_x", message: "slow down" }, "limite-envios", 429],
    ["límite sin code", { status: 429, code: undefined, message: "slow down" }, "limite-envios", 429],
    ["correo inválido", { status: 400, code: "email_address_invalid", message: "Email address is invalid" }, "correo-invalido", 400],
    ["no clasificado", { status: 500, code: "raro", message: "boom" }, "fallo-envio", 502],
  ])("%s: 200 idéntico y el detalle solo en el log", async (_n, error, tipo, http) => {
    signInWithOtp.mockResolvedValue({ error });
    expect(await respuesta(CORREO)).toEqual(ESPERADO);
    expect(aviso).toHaveBeenCalledTimes(1);
    expect(aviso.mock.calls[0][0]).toMatchObject({
      evento: "solicitar-codigo-rechazado",
      tipo,
      http_equivalente: http,
      status: error.status,
      code: error.code,
    });
    const log = JSON.stringify(aviso.mock.calls);
    expect(log).not.toContain(error.message);
    expect(log).not.toContain(CORREO);
  });

  // seg-ac1
  it.each([["sin email", {}], ["email numérico", { email: 42 }], ["email vacío", { email: "" }], ["email de 255 caracteres", { email: "a".repeat(255) }]])(
    "%s: 400 peticion-invalida",
    async (_n, cuerpo) => {
      const r = await post(cuerpo);
      expect(r.status).toBe(400);
      expect(await r.json()).toEqual({ error: "peticion-invalida" });
    },
  );

  it("cuerpo que no es JSON: 400 peticion-invalida", async () => {
    const pendiente = POST(new Request("http://localhost/api/acceso/solicitar-codigo", { method: "POST", body: "no-json{" }));
    await vi.advanceTimersByTimeAsync(ESPERA_MINIMA_MS);
    const r = await pendiente;
    expect(r.status).toBe(400);
    expect(await r.json()).toEqual({ error: "peticion-invalida" });
  });

  it("lista blanca vacía: 500 sin nombrar la variable de entorno", async () => {
    vi.stubEnv("CORREOS_PERMITIDOS", "");
    const mal = vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await post({ email: CORREO });
    expect(r.status).toBe(500);
    const texto = JSON.stringify(await r.json());
    expect(texto).toContain("No se puede pedir el código ahora");
    expect(texto).not.toContain("CORREOS_PERMITIDOS");
    mal.mockRestore();
  });

  // seg-ac2
  it("con SOLICITUD_CODIGO_SIN_LIMITE=1 (solo CI) no consulta el límite propio y envía", async () => {
    vi.stubEnv("SOLICITUD_CODIGO_SIN_LIMITE", "1");
    signInWithOtp.mockResolvedValue({ error: null });
    expect(await respuesta(CORREO)).toEqual(ESPERADO);
    expect(rpc).not.toHaveBeenCalled();
    expect(signInWithOtp).toHaveBeenCalledTimes(1);
  });

  it("en Vercel ignora SOLICITUD_CODIGO_SIN_LIMITE=1 y aplica el límite propio", async () => {
    vi.stubEnv("SOLICITUD_CODIGO_SIN_LIMITE", "1");
    vi.stubEnv("VERCEL", "1");
    rpc.mockResolvedValue({ data: false, error: null });
    expect(await respuesta(CORREO)).toEqual(ESPERADO);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(signInWithOtp).not.toHaveBeenCalled();
  });

  it("correo limitado por el límite propio: misma respuesta y Auth sin llamar", async () => {
    rpc.mockResolvedValue({ data: false, error: null });
    expect(await respuesta(CORREO)).toEqual(ESPERADO);
    expect(signInWithOtp).not.toHaveBeenCalled();
    expect(rpc).toHaveBeenCalledWith("registrar_solicitud_codigo", { p_correo_hash: expect.stringMatching(/^[0-9a-f]{64}$/) });
  });

  it("correo no permitido no consulta ni llena la tabla del límite", async () => {
    await respuesta("intruso@fuera.com");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("si la base del límite falla se deja pasar y se envía", async () => {
    const mal = vi.spyOn(console, "error").mockImplementation(() => {});
    rpc.mockResolvedValue({ data: null, error: { code: "XX000", message: "caída" } });
    signInWithOtp.mockResolvedValue({ error: null });
    expect(await respuesta(CORREO)).toEqual(ESPERADO);
    expect(signInWithOtp).toHaveBeenCalledTimes(1);
    mal.mockRestore();
  });

  it("invariante: permitido, no permitido, limitado y rechazado por Auth dan la misma respuesta para cualquier correo", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.oneof(fc.constantFrom("A@B.CO", "  Fam@Example.com  ", "ñandú@exämple.com", "😀@x.com", "a".repeat(64) + "@" + "b".repeat(185) + ".co"), fc.emailAddress()),
        fc.constantFrom("enviado", "no-permitido", "limitado", "rechazado"),
        async (correo, caso) => {
          vi.stubEnv("CORREOS_PERMITIDOS", caso === "no-permitido" ? "otro@example.com" : correo.trim().toLowerCase());
          rpc.mockResolvedValue({ data: caso !== "limitado", error: null });
          signInWithOtp.mockResolvedValue({ error: caso === "rechazado" ? { status: 429, code: "over_email_send_rate_limit" } : null });
          expect(await respuesta(correo)).toEqual(ESPERADO);
        },
      ),
      { numRuns: 40 },
    );
  });

  it("invariante: para cualquier error de Auth, respuesta igual a la del envío y sin message ni correo en cuerpo o log", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          status: fc.option(fc.integer({ min: 100, max: 599 }), { nil: undefined }),
          code: fc.option(fc.string(), { nil: undefined }),
          message: fc.string({ minLength: 8 }).map((m) => `MSG-${m}`),
        }),
        async (error) => {
          aviso.mockClear();
          signInWithOtp.mockResolvedValue({ error });
          const r = await respuesta(CORREO);
          expect(r).toEqual(ESPERADO);
          expect(JSON.stringify(r)).not.toContain(error.message);
          const log = JSON.stringify(aviso.mock.calls);
          expect(log).not.toContain(error.message);
          expect(log).not.toContain(CORREO);
        },
      ),
    );
  });

  // b3-ac4 (#387): ninguna rama baja de 1.200 ms y las medianas no se distinguen,
  // aunque Auth responda en 50 ms y el correo no autorizado ni lo llame.
  it("tarda al menos 1.200 ms en las dos ramas, con medianas a menos de 50 ms", async () => {
    signInWithOtp.mockImplementation(() => new Promise((r) => setTimeout(() => r({ error: null }), 50)));
    async function tiempo(email: string) {
      const inicio = Date.now();
      let fin = 0;
      const p = POST(peticion({ email })).then((r) => ((fin = Date.now()), r));
      await vi.advanceTimersByTimeAsync(5000);
      await p;
      return fin - inicio;
    }
    const mediana = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
    const autorizado: number[] = [];
    const ajeno: number[] = [];
    for (let i = 0; i < 20; i++) {
      autorizado.push(await tiempo(CORREO));
      ajeno.push(await tiempo("intruso@fuera.com"));
    }
    expect(Math.min(...autorizado, ...ajeno)).toBeGreaterThanOrEqual(1200);
    expect(Math.abs(mediana(autorizado) - mediana(ajeno))).toBeLessThan(50);
  });
});
