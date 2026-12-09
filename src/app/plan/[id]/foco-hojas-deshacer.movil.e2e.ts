import { expect, test, type Page } from "@playwright/test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { capturar } from "@/test-utils/capturas";
import { leerCodigo } from "@/lib/auth/__tests__/mailpit";
import { clienteDePrueba } from "@/lib/db/clienteDePrueba";
import { franjasComoArray } from "@/lib/plan/config-franjas";

// arr-ac1..ac5 (uat-04, uat-05, uat-06): arreglar un conflicto de horario con
// un toque contra la ruta y la función SQL reales. El cierre del lunes lo fuerza
// el gancho `forzarHorarioParada`, solo en el navegador.
const DESTINO = "Granada";
const RESUELTO_EN = new Date("2026-10-04").toISOString();
const CORREO = "ci-test-foco-hojas@example.com";
// 2027-06-07 es lunes. El «hoy» queda antes del viaje para que no salga la tarjeta Ahora.
const ANTES_DEL_VIAJE = "2027-06-01T07:30:00Z";
const CIERRA_EL_LUNES = "Mo off; Tu-Su 08:00-20:00";
const PARADAS = [
  { id: "p-foco-1", nombre: "Museo del lunes", franja: "manana", lat: 37.1761, lon: -3.5881 },
  { id: "p-foco-2", nombre: "Museo siempre abierto", franja: "tarde", lat: 37.1815, lon: -3.5925 },
];
const TAMANOS = [
  { nombre: "360x640", width: 360, height: 640 },
  { nombre: "820x1180", width: 820, height: 1180 },
  { nombre: "1180x820", width: 1180, height: 820 },
];

async function sembrarPlan(supabase: SupabaseClient, usuarioId: string, planId: string) {
  const { error: errorPlan } = await supabase.from("planes").insert({ id: planId, destino: DESTINO });
  if (errorPlan) throw new Error(`No se pudo sembrar el plan: ${errorPlan.message}`);
  const franjas = franjasComoArray(DESTINO);
  const dias = ["2027-06-07", "2027-06-08"].map((fecha) => ({ fecha, franjas }));
  const { data: version, error: errorVersion } = await supabase
    .from("plan_versiones")
    .insert({ plan_id: planId, version: 1, personas: 2, dias, avisos: [] })
    .select("id")
    .single();
  if (errorVersion || !version) throw new Error(`No se pudo sembrar la versión: ${errorVersion?.message}`);
  for (const p of PARADAS) {
    const { data: procedencia, error: errorProcedencia } = await supabase.from("procedencias").insert({ fuente: "propuesto-sin-verificar" }).select("id").single();
    if (errorProcedencia || !procedencia) throw new Error(`No se pudo sembrar la procedencia: ${errorProcedencia?.message}`);
    const { error: errorParada } = await supabase.from("paradas").insert({
      id_externo: p.id,
      plan_version_id: version.id,
      dia_index: 0,
      franja_id: p.franja,
      nombre: p.nombre,
      descripcion: "Visita de prueba",
      lat: p.lat,
      lon: p.lon,
      duracion_min: 60,
      prioridad: 60,
      procedencia_id: procedencia.id,
      lugar: {
        fuente: "osm",
        id: `osm:node/${p.id}-${planId}`,
        url: `https://www.openstreetmap.org/node/${p.id}`,
        nombre_fuente: p.nombre,
        etiquetas: { opening_hours: "Mo-Su 00:00-24:00", check_date_opening_hours: "2026-05-01" },
        resuelto_en: RESUELTO_EN,
      },
      resolucion: { estado: "resuelta", intentado_en: RESUELTO_EN },
    });
    if (errorParada) throw new Error(`No se pudo sembrar la parada '${p.id}': ${errorParada.message}`);
  }
  const { error: errorTrabajo } = await supabase
    .from("trabajos")
    .insert({ usuario_id: usuarioId, tipo: "generacion", criterios: {}, estado: "completado", plan_id: planId });
  if (errorTrabajo) throw new Error(`No se pudo sembrar el trabajo de prueba: ${errorTrabajo.message}`);
}

const tarjeta = (pagina: Page, nombre: string) => pagina.locator("li.tarjeta-parada", { hasText: nombre });
const forzar = (pagina: Page, paradaId: string, reglaOsm: string) =>
  pagina.evaluate(([id, regla]) => (window as unknown as { __debug: { forzarHorarioParada: (e: object) => void } }).__debug.forzarHorarioParada({ paradaId: id, opening_hours: regla }), [paradaId, reglaOsm]);

async function entrar(pagina: Page, planId: string, dia: number) {
  const contexto = pagina.context();
  expect((await contexto.request.post("/api/acceso/solicitar-codigo", { data: { email: CORREO } })).ok()).toBe(true);
  const codigo = await leerCodigo(CORREO);
  expect((await contexto.request.post("/api/acceso/verificar-codigo", { data: { email: CORREO, codigo } })).ok()).toBe(true);
  await pagina.clock.install({ time: new Date(ANTES_DEL_VIAJE) });
  await pagina.goto(`/plan/${planId}?dia=${dia}&pruebas=1`);
  // Los ganchos de prueba se instalan al montar el panel del día.
  await expect(tarjeta(pagina, "Museo del lunes")).toBeVisible();
}

const MIN_TACTIL = 44;
const foco = (pagina: Page) => pagina.evaluate(() => document.activeElement?.getAttribute("data-testid") ?? document.activeElement?.tagName ?? "");

test.describe("foco, hojas y deshacer persistente (b5)", () => {
  test.describe.configure({ mode: "serial" });
  let usuarioId: string;
  const supabase = clienteDePrueba("servicio");

  test.beforeAll(async () => {
    const { data, error } = await supabase.auth.admin.createUser({ email: CORREO, email_confirm: true });
    if (error || !data.user) throw new Error(`No se pudo crear el usuario de prueba: ${error?.message}`);
    usuarioId = data.user.id;
  });

  for (const tamano of TAMANOS) {
    test(`hoja Arreglar: foco, objetivos táctiles, Esc y Atrás, a ${tamano.nombre} (b5-ac1, b5-ac3, b5-ac6)`, async ({ browser }) => {
      const planId = `plan-foco-e2e-${tamano.nombre}`;
      await sembrarPlan(supabase, usuarioId, planId);
      const contexto = await browser.newContext({ viewport: { width: tamano.width, height: tamano.height } });
      const pagina = await contexto.newPage();
      await entrar(pagina, planId, 1);
      // Se entra al plan desde /viajes para que un solo Atrás tenga adónde volver.
      const urlPlan = pagina.url();
      await pagina.goto("/viajes");
      await pagina.goto(urlPlan);
      await expect(tarjeta(pagina, "Museo del lunes")).toBeVisible();
      await forzar(pagina, "p-foco-1", CIERRA_EL_LUNES);
      const abrir = tarjeta(pagina, "Museo del lunes").getByTestId("arreglar-parada");

      // Esc cierra la hoja, el foco vuelve a «Arreglar» y no se sale del plan.
      await abrir.click();
      const hoja = pagina.getByTestId("hoja-arreglos");
      await expect(hoja).toBeVisible();
      expect(await pagina.evaluate(() => document.activeElement?.closest("[data-testid=hoja-arreglos]") !== null)).toBe(true);
      // b5-ac6: todos los controles de la hoja miden al menos 44 px.
      for (const caja of await hoja.locator("button").evaluateAll((bs) => bs.map((b) => b.getBoundingClientRect().toJSON()))) {
        expect(caja.height).toBeGreaterThanOrEqual(MIN_TACTIL);
        expect(caja.width).toBeGreaterThanOrEqual(MIN_TACTIL);
      }
      // b5-ac3: el control enfocado no queda tapado por la hoja ni fuera de la pantalla.
      await pagina.keyboard.press("Tab");
      const enfocado = await pagina.evaluate(() => document.activeElement!.getBoundingClientRect().toJSON());
      expect(enfocado.top).toBeGreaterThanOrEqual(0);
      expect(enfocado.bottom).toBeLessThanOrEqual(tamano.height);
      await capturar(pagina, "b5-12", `hoja-${tamano.nombre}`);
      await pagina.keyboard.press("Escape");
      await expect(hoja).toHaveCount(0);
      expect(await foco(pagina)).toBe("arreglar-parada");
      expect(pagina.url()).toBe(urlPlan);

      // Atrás cierra la hoja sin salir del plan.
      await abrir.click();
      await expect(hoja).toBeVisible();
      await pagina.goBack();
      await expect(hoja).toHaveCount(0);
      expect(pagina.url()).toBe(urlPlan);

      // Cerrada con el botón, la entrada propia se consume: un solo Atrás sale del plan.
      await abrir.click();
      await hoja.getByTestId("arreglo-dejarla").click();
      await expect(hoja).toHaveCount(0);
      await pagina.goBack();
      await expect(pagina).toHaveURL(/\/viajes$/);
      await contexto.close();
    });
  }

  test("el aviso de deshacer no caduca a los 60 s y el viewport cubre las áreas seguras (b5-ac2, b5-ac4, b5-ac8)", async ({ browser }) => {
    const planId = "plan-foco-e2e-deshacer";
    await sembrarPlan(supabase, usuarioId, planId);
    const contexto = await browser.newContext({ viewport: { width: 360, height: 640 } });
    const pagina = await contexto.newPage();
    await entrar(pagina, planId, 1);
    await forzar(pagina, "p-foco-1", CIERRA_EL_LUNES);
    expect(await pagina.locator('meta[name="viewport"]').getAttribute("content")).toContain("viewport-fit=cover");
    await expect(pagina.getByTestId("volver-viajes")).toBeVisible();
    await tarjeta(pagina, "Museo del lunes").getByTestId("arreglar-parada").click();
    await pagina.getByTestId("arreglo-otro-dia").click();
    const aviso = pagina.getByTestId("aviso-arreglo");
    await expect(aviso.getByRole("button", { name: "Deshacer" })).toBeVisible();
    await pagina.clock.fastForward(120_000);
    await expect(aviso.getByRole("button", { name: "Deshacer" })).toBeVisible();
    await capturar(pagina, "b5-12", "aviso-persistente-360x640");
    await aviso.getByRole("button", { name: "Deshacer" }).click();
    await expect(tarjeta(pagina, "Museo del lunes")).toBeVisible();
    await contexto.close();
  });
});
