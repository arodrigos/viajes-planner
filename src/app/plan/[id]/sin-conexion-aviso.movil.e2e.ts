import { expect, test, type Page } from "@playwright/test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { comprobarAccesibilidad } from "@/app/axe-e2e";
import { leerCodigo } from "@/lib/auth/__tests__/mailpit";
import { clienteDePrueba } from "@/lib/db/clienteDePrueba";
import { capturar } from "@/test-utils/capturas";

// b8-ac1, b8-ac2, b8-ac3: la franja de red con «Subir ahora», los contadores y
// la marca que no vuelve a verse sin marcar tras subirse.
test.use({ viewport: { width: 360, height: 640 } });
test.setTimeout(120_000);

const TAMANOS = [
  { ancho: 360, alto: 640 },
  { ancho: 820, alto: 1180 },
  { ancho: 1180, alto: 820 },
];

async function sembrar(supabase: SupabaseClient, email: string) {
  const { data: usuario, error } = await supabase.auth.admin.createUser({ email, email_confirm: true });
  if (error || !usuario.user) throw new Error(`No se pudo crear el usuario de prueba: ${error?.message}`);
  const planId = `plan-b8-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  const { error: errorPlan } = await supabase.from("planes").insert({ id: planId, destino: "Roma" });
  if (errorPlan) throw new Error(`No se pudo sembrar el plan: ${errorPlan.message}`);
  const franjas = [{ id: "manana", etiqueta: "Mañana", hora_inicio: "09:00", hora_fin: "13:00" }];
  const dias = Array.from({ length: 4 }, (_, i) => ({ fecha: `2027-07-0${3 + i}`, franjas }));
  const { error: errorVersion } = await supabase.from("plan_versiones").insert({ plan_id: planId, version: 1, personas: 4, dias, avisos: [] });
  if (errorVersion) throw new Error(`No se pudo sembrar la versión: ${errorVersion.message}`);
  const criterios = { perfil: "familiar", personas: [{ edad: 1 }, { edad: 6 }, { edad: 38 }, { edad: 40 }], fechas: { modo: "fechas", inicio: "2027-07-03", fin: "2027-07-06" }, dias: 4 };
  const { error: errorTrabajo } = await supabase.from("trabajos").insert({ usuario_id: usuario.user.id, tipo: "generacion", criterios, estado: "completado", plan_id: planId });
  if (errorTrabajo) throw new Error(`No se pudo sembrar el trabajo de prueba: ${errorTrabajo.message}`);
  return planId;
}

async function enTodosLosTamanos(pagina: Page, nombre: string) {
  for (const t of TAMANOS) {
    await pagina.setViewportSize({ width: t.ancho, height: t.alto });
    await pagina.mouse.move(-1, -1);
    await capturar(pagina, "b8-sin-conexion", `${nombre}-${t.ancho}x${t.alto}`);
  }
  await pagina.setViewportSize({ width: 360, height: 640 });
}

test("sin red: franja con contador y «Subir ahora» arriba; al volver la red todo se sube y la marca no se pierde (b8-ac1, b8-ac2, b8-ac3)", async ({ browser }) => {
  const email = "ci-test-b8-red@example.com";
  const planId = await sembrar(clienteDePrueba(), email);
  const contexto = await browser.newContext();
  expect((await contexto.request.post("/api/acceso/solicitar-codigo", { data: { email } })).ok()).toBe(true);
  expect((await contexto.request.post("/api/acceso/verificar-codigo", { data: { email, codigo: await leerCodigo(email) } })).ok()).toBe(true);
  const pagina = await contexto.newPage();
  await pagina.goto(`/plan/${planId}`);
  const seccion = pagina.locator("details.seccion-preparativos");
  await seccion.locator("summary").click();
  await expect(pagina.getByTestId("preparativos-progreso")).toBeVisible();

  // Sin red: dos marcas y un gasto en cola.
  await contexto.setOffline(true);
  const filas = pagina.getByTestId("preparativo");
  const nombre = (await filas.first().locator(".casilla-preparativo").innerText()).trim();
  await filas.nth(0).getByRole("checkbox").check();
  await filas.nth(1).getByRole("checkbox").check();
  const franja = pagina.getByTestId("aviso-red");
  await expect(franja).toContainText("Sin conexión. Estás viendo la copia guardada");
  await expect(pagina.getByTestId("aviso-red-pendientes")).toHaveText("2 cambios sin subir");
  await expect(pagina.getByTestId("preparativos-sin-subir")).toHaveText("2 cambios pendientes de subir");
  await expect(pagina.locator("body")).not.toContainText(/offline/i);

  // Un único «Subir ahora», dentro de la franja y a la vista sin desplazar (b8-ac2, b8-ac3).
  await pagina.evaluate(() => window.scrollTo(0, 0));
  const subir = pagina.getByRole("button", { name: "Subir ahora" });
  await expect(subir).toHaveCount(1);
  await expect(franja.getByRole("button", { name: "Subir ahora" })).toBeVisible();
  const caja = await franja.boundingBox();
  expect(caja!.y + caja!.height).toBeLessThanOrEqual(640);

  // «Pendiente de subir» dentro de la etiqueta de cada elemento marcado.
  for (const i of [0, 1]) {
    const etiqueta = await filas.nth(i).locator(".casilla-preparativo").boundingBox();
    const marca = await filas.nth(i).getByTestId("preparativo-pendiente").boundingBox();
    expect(marca!.x).toBeGreaterThanOrEqual(etiqueta!.x);
    expect(marca!.y + marca!.height).toBeLessThanOrEqual(etiqueta!.y + etiqueta!.height + 1);
    expect(marca!.x + marca!.width).toBeLessThanOrEqual(etiqueta!.x + etiqueta!.width + 1);
  }
  expect(await pagina.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);

  // «Subir ahora» sin red no pierde nada y lo dice.
  await subir.click();
  await expect(franja).toContainText("Aún sin conexión: lo subiremos solo.");
  await expect(pagina.getByTestId("aviso-red-pendientes")).toHaveText("2 cambios sin subir");
  await enTodosLosTamanos(pagina, "sin-red");

  // Con red vuelve a subirse solo (≤ 10 s) y desaparecen franja y contadores.
  await contexto.setOffline(false);
  await pagina.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(pagina.getByTestId("aviso-red")).toHaveCount(0, { timeout: 10_000 });
  await expect(pagina.getByTestId("preparativos-sin-subir")).toHaveCount(0);
  await enTodosLosTamanos(pagina, "subido");

  // b8-ac1: tras recargar, la casilla sale marcada en cuanto aparece, nunca desmarcada.
  await pagina.reload();
  await seccion.locator("summary").click();
  const primera = pagina.getByTestId("preparativo").filter({ hasText: nombre }).first();
  await expect(primera).toBeVisible();
  await expect(primera.getByRole("checkbox")).toBeChecked();

  await comprobarAccesibilidad(pagina);
  await contexto.close();
});
