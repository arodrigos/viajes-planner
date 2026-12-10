import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium, request, type APIRequestContext, type BrowserContext } from "@playwright/test";
import { contenidoPerfil, PERFILES, PREFIJO_PERFIL, type IdPerfil } from "../src/test-utils/__fixtures__/perfiles-contenido";
import { asegurarSinFugas } from "../src/verificacion/fugas";
import { iniciarSesion } from "../src/verificacion/login";
import { RUTA_SESION } from "../src/verificacion/entorno";

// Siembra en la preview los tres perfiles del contrato «Perfiles de prueba»
// para el usuario de pruebas. Idempotente: reutiliza el viaje cuyo destino lleva
// el prefijo «[prueba]» y solo hace upsert de reservas, gastos y marcas.
// Entorno: URL_OBJETIVO, CORREO_ACCESO, CODIGO_ACCESO, VERIFICACION_DIR.
const ESPERA_MAX_MS = 15 * 60_000;
const SONDEO_MS = 15_000;
const DIAS_DE_ANTELACION = 60;

const DIR = process.env.VERIFICACION_DIR ?? "artefactos/verificacion";
const url = process.env.URL_OBJETIVO;
if (!url) throw new Error("Falta la variable de entorno URL_OBJETIVO");

const destinoDe = (id: IdPerfil) => `${PREFIJO_PERFIL}${contenidoPerfil(id, "2027-01-02").destino} (${id})`;
const fechaIso = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
// El vuelo de ida sale el primer sábado a partir de dentro de 60 días.
function inicioViaje(): string {
  const f = new Date(`${fechaIso(DIAS_DE_ANTELACION)}T00:00:00Z`);
  while (f.getUTCDay() !== 6) f.setUTCDate(f.getUTCDate() + 1);
  return f.toISOString().slice(0, 10);
}
const sumar = (fecha: string, n: number) => new Date(Date.parse(`${fecha}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

interface Viaje { id: string; destino: string; plan_id: string | null; estado: string }

async function viajes(api: APIRequestContext): Promise<Viaje[]> {
  const r = await api.get("/api/viajes");
  if (!r.ok()) throw new Error(`GET /api/viajes dio HTTP ${r.status()}`);
  return ((await r.json()) as { viajes: Viaje[] }).viajes;
}

async function encolar(contexto: BrowserContext, id: IdPerfil, inicio: string): Promise<void> {
  const c = contenidoPerfil(id, inicio);
  const p = await contexto.newPage();
  await p.setViewportSize({ width: 393, height: 851 });
  await p.goto("/criterios");
  await p.getByLabel("Destino o tipo de viaje").fill(destinoDe(id));
  await p.getByLabel("Usar fechas concretas").check();
  await p.getByLabel("Fecha de inicio").fill(inicio);
  await p.getByLabel("Fecha de fin").fill(sumar(inicio, c.dias - 1));
  await p.getByLabel("Presupuesto total (€)").fill("2500");
  await p.getByLabel("Número de días").fill(String(c.dias));
  await p.getByLabel("Persona 1, edad").fill("35");
  await p.getByRole("button", { name: /añadir persona/i }).click();
  await p.getByLabel("Persona 2, edad").fill("35");
  await p.getByRole("button", { name: "Continuar" }).click();
  await p.waitForURL(/\/trabajos\/[^/]+$/, { timeout: 60_000 });
  await p.close();
}

async function planListo(api: APIRequestContext, id: IdPerfil): Promise<string> {
  const limite = Date.now() + ESPERA_MAX_MS;
  for (;;) {
    const v = (await viajes(api)).find((x) => x.destino === destinoDe(id));
    if (v?.plan_id && v.estado === "completado") return v.plan_id;
    if (v && ["fallido", "caducado"].includes(v.estado)) throw new Error(`El trabajo del perfil ${id} terminó en estado ${v.estado}`);
    if (Date.now() >= limite) throw new Error(`El trabajador no ha preparado el perfil ${id} a tiempo`);
    await new Promise((r) => setTimeout(r, SONDEO_MS));
  }
}

async function escribir(api: APIRequestContext, metodo: "put" | "post", ruta: string, data: unknown): Promise<void> {
  const r = await api[metodo](ruta, { data });
  // Solo el estado: el cuerpo de un error puede traer detalles internos.
  if (!r.ok()) throw new Error(`${metodo.toUpperCase()} ${ruta.replace(/[0-9a-f-]{36}/g, ":id")} dio HTTP ${r.status()}`);
}

async function main(): Promise<void> {
  mkdirSync(DIR, { recursive: true });
  const canje = await request.newContext({ baseURL: url, storageState: process.env.VERCEL_SESION || undefined });
  await iniciarSesion(canje);
  await canje.storageState({ path: RUTA_SESION });
  await canje.dispose();

  const navegador = await chromium.launch();
  const contexto = await navegador.newContext({ baseURL: url, storageState: RUTA_SESION });
  const api = contexto.request;
  const inicio = inicioViaje();
  const salida: Record<string, string> = {};
  try {
    // Primero se encolan todos los que faltan, para que el trabajador los haga seguidos.
    const existentes = await viajes(api);
    for (const id of PERFILES) if (!existentes.some((v) => v.destino === destinoDe(id))) await encolar(contexto, id, inicio);
    for (const id of PERFILES) {
      const planId = await planListo(api, id);
      const c = contenidoPerfil(id, inicio);
      // Las reservas no tienen id del cliente: si ya hay, no se duplican.
      const hay = (await (await api.get(`/api/plan/${planId}/reservas`)).json()) as unknown[];
      if (Array.isArray(hay) && hay.length === 0) for (const r of c.reservas) await escribir(api, "post", `/api/plan/${planId}/reservas`, r);
      for (const g of c.gastos) await escribir(api, "put", `/api/plan/${planId}/gastos/${g.id}`, g.entrada);
      for (const m of c.marcas) await escribir(api, "put", `/api/plan/${planId}/preparativos/${m.elemento}`, m.entrada);
      salida[id] = planId;
    }
  } finally {
    await contexto.close();
    await navegador.close();
  }
  const texto = `${JSON.stringify({ vacio: salida.vacio, "a-medias": salida["a-medias"], largo: salida.largo }, null, 2)}\n`;
  asegurarSinFugas(texto, "perfiles.json (#241)");
  writeFileSync(join(DIR, "perfiles.json"), texto);
  console.log(`Perfiles listos: ${Object.keys(salida).join(", ")}`);
}

main().catch((fallo: unknown) => {
  console.error(fallo instanceof Error ? fallo.message : "error desconocido");
  process.exitCode = 1;
});
