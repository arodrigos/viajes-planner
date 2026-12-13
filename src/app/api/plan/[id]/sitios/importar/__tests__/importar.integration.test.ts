import { createServerClient } from "@supabase/ssr";
import { NextRequest } from "next/server";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { clienteDePrueba } from "@/lib/db/clienteDePrueba";
import { guardarPlan, recuperarPlan } from "@/lib/plan/repositorio";
import type { Parada, Plan } from "@/lib/plan/tipos";
import { POST } from "../manejador";

const SUPABASE_URL = process.env.SUPABASE_URL;
const ANON_KEY = process.env.SUPABASE_ANON_KEY;

// Correo fijo en CORREOS_PERMITIDOS (ci.yml y pruebas-a-demanda.yml).
const EMAIL = "ci-test-importar@example.com";

async function cookieDeSesion(email: string): Promise<string> {
  const servicio = clienteDePrueba("servicio");
  const generado = await servicio.auth.admin.generateLink({ type: "magiclink", email });
  if (generado.error) throw new Error(`No se pudo generar el enlace de prueba: ${generado.error.message}`);
  const tokenHash = generado.data.properties?.hashed_token;
  if (!tokenHash) throw new Error("generateLink no devolvió hashed_token");
  const jar = new Map<string, string>();
  const cliente = createServerClient(SUPABASE_URL!, ANON_KEY!, {
    cookies: {
      getAll: () => [...jar].map(([name, value]) => ({ name, value })),
      setAll: (cookies) => cookies.forEach(({ name, value }) => jar.set(name, value)),
    },
  });
  const { error } = await cliente.auth.verifyOtp({ token_hash: tokenHash, type: "magiclink" });
  if (error) throw new Error(`No se pudo confirmar el enlace de prueba: ${error.message}`);
  return [...jar].map(([name, value]) => `${name}=${value}`).join("; ");
}

const FRANJAS = [
  { id: "manana", etiqueta: "Mañana", hora_inicio: "09:00", hora_fin: "13:00" },
  { id: "tarde", etiqueta: "Tarde", hora_inicio: "15:00", hora_fin: "20:00" },
];

function parada(id: string, franja: string): Parada {
  return { id, franja_id: franja, nombre: `Sitio ${id}`, descripcion: "Descripción", duracion_min: 60, prioridad: 50, procedencia: { fuente: "propuesto-sin-verificar" }, coordenadas: { lat: 37.38, lon: -5.99 } };
}

function plan(id: string): Plan {
  return { id, version: 1, destino: "Sevilla", personas: 2, dias: [{ fecha: "2026-11-07", franjas: FRANJAS, paradas: [parada("a", "manana"), parada("b", "tarde")] }] };
}

function peticion(url: string, metodo: string, cookie?: string, cuerpo?: unknown) {
  return new NextRequest(`http://localhost${url}`, {
    method: metodo,
    headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
    ...(cuerpo !== undefined ? { body: JSON.stringify(cuerpo) } : {}),
  });
}

const ctxPlan = (id: string) => ({ params: Promise.resolve({ id }) });

describe.skipIf(!SUPABASE_URL || !ANON_KEY)("/api/plan/[id]/sitios/importar (sit-ac3, sit-ac4, sit-ac5, sit-ac8)", () => {
  const servicio = clienteDePrueba("servicio");
  let usuarioId: string;
  let cookie: string;

  beforeAll(async () => {
    const { data, error } = await servicio.auth.admin.createUser({ email: EMAIL, email_confirm: true });
    if (error || !data.user) {
      const { data: lista } = await servicio.auth.admin.listUsers({ perPage: 1000 });
      const existente = lista?.users.find((u) => u.email === EMAIL);
      if (!existente) throw new Error(`No se pudo crear el usuario: ${error?.message}`);
      usuarioId = existente.id;
    } else {
      usuarioId = data.user.id;
    }
    cookie = await cookieDeSesion(EMAIL);
  });

  async function sembrar(sufijo: string, propietario = usuarioId) {
    const planId = `plan-importar-${sufijo}-${Date.now()}`;
    await guardarPlan(servicio, plan(planId));
    const { error } = await servicio.from("trabajos").insert({ usuario_id: propietario, tipo: "generacion", criterios: { destino_o_tipo: "Sevilla" }, estado: "completado", plan_id: planId });
    if (error) throw new Error(`No se pudo sembrar el trabajo: ${error.message}`);
    return planId;
  }

  const importar = (planId: string, cuerpo: unknown, c: string | undefined = cookie) =>
    POST(peticion(`/api/plan/${planId}/sitios/importar`, "POST", c, cuerpo), ctxPlan(planId));

  async function nombres(planId: string) {
    const r = await recuperarPlan(servicio, planId);
    return r!.dias[0].paradas.filter((p) => p.propia).map((p) => p.nombre);
  }

  it("sit-ac1: 201 crea una sola versión nueva con los aceptados y lista los rechazados", async () => {
    const planId = await sembrar("alta");
    const r = await importar(planId, { version_base: 1, texto: "Castelo de São Jorge\r\nPastéis de Belém\ncastelo de são jorge\nA" });
    expect(r.status).toBe(201);
    const cuerpo = await r.json();
    expect(cuerpo.anadidos).toEqual(["Castelo de São Jorge", "Pastéis de Belém"]);
    expect(cuerpo.rechazados).toEqual([{ linea: "castelo de são jorge", estado: "repetido" }, { linea: "A", estado: "muy-corto" }]);
    expect(cuerpo.version).toBe(2);
    expect((await nombres(planId)).sort()).toEqual(["Castelo de São Jorge", "Pastéis de Belém"]);
  });

  it("sit-ac3: dos importaciones de 12 a la vez: solo una entra y la otra recibe 409 sin insertar nada", async () => {
    const planId = await sembrar("concurrente");
    const lista = (p: string) => Array.from({ length: 12 }, (_, i) => `${p} ${i + 10}`).join("\n");
    const [a, b] = await Promise.all([importar(planId, { version_base: 1, texto: lista("Alfa") }), importar(planId, { version_base: 1, texto: lista("Beta") })]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
    expect((await nombres(planId)).length).toBe(12);
  });

  it("sit-ac5: versión desfasada devuelve 409 con versión, existentes y pendientes para recalcular", async () => {
    const planId = await sembrar("desfasada");
    expect((await importar(planId, { version_base: 1, texto: "Alfama" })).status).toBe(201);
    const r = await importar(planId, { version_base: 1, texto: "Chiado" });
    expect(r.status).toBe(409);
    expect(await r.json()).toMatchObject({ error: "version-desfasada", version: 2, existentes: ["Alfama"], pendientes: 1 });
  });

  it("sit-ac3: 413 con más de 10 KB y 400 con cuerpo no JSON o inválido, sin versiones nuevas", async () => {
    const planId = await sembrar("limites");
    expect((await importar(planId, { version_base: 1, texto: "x".repeat(11 * 1024) })).status).toBe(413);
    const noJson = await POST(new NextRequest(`http://localhost/api/plan/${planId}/sitios/importar`, { method: "POST", headers: { cookie }, body: "no es json" }), ctxPlan(planId));
    expect(noJson.status).toBe(400);
    expect(await noJson.json()).toMatchObject({ error: "cuerpo-invalido" });
    expect((await importar(planId, { texto: "Alfama" })).status).toBe(400);
    expect(await nombres(planId)).toEqual([]);
  });

  it("sit-ac4: sin sesión 401 y plan ajeno 404", async () => {
    const planId = await sembrar("auth");
    expect((await importar(planId, { version_base: 1, texto: "Alfama" }, "")).status).toBe(401);
    const { data: ajeno, error } = await servicio.auth.admin.createUser({ email: `ajeno-importar-${Date.now()}@example.com`, email_confirm: true });
    if (error || !ajeno.user) throw new Error(`No se pudo crear el usuario ajeno: ${error?.message}`);
    const planAjeno = await sembrar("ajeno", ajeno.user.id);
    expect((await importar(planAjeno, { version_base: 1, texto: "Alfama" })).status).toBe(404);
    expect(await nombres(planAjeno)).toEqual([]);
  });

  it("sit-ac8: el texto pegado completo no se registra en logs ni se guarda", async () => {
    const planId = await sembrar("logs");
    const espia = vi.spyOn(console, "log").mockImplementation(() => {});
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const texto = "Alfama\nA\nTEXTO-SECRETO-DE-PRUEBA-1234567890-muy-largo-".padEnd(100, "z");
    const r = await importar(planId, { version_base: 1, texto });
    const registrado = JSON.stringify([...espia.mock.calls, ...err.mock.calls]);
    espia.mockRestore();
    err.mockRestore();
    expect(r.status).toBe(201);
    expect(registrado).not.toContain("TEXTO-SECRETO");
    expect(await nombres(planId)).toEqual(["Alfama"]);
  });
});
