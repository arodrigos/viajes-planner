import { expect, test, type Browser } from "@playwright/test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { clienteDePrueba } from "@/lib/db/clienteDePrueba";
import type { Plan } from "@/lib/plan/tipos";
import { capturar } from "@/test-utils/capturas";
import { FRANJAS, iniciarSesion, parada, sembrarPlanDeUsuario } from "./orden-e2e";

// sit-ac1, sit-ac11, sit-ac12: la hoja «Pegar una lista» contra la API real.
test.use({ viewport: { width: 360, height: 640 } });
test.describe.configure({ mode: "serial" });

const TAMANOS = [
  [360, 640],
  [820, 1180],
  [1180, 820],
] as const;

async function sembrar(supabase: SupabaseClient, email: string, sufijo: string) {
  const planId = `plan-pegar-${sufijo}-${Date.now()}`;
  const plan: Plan = {
    id: planId,
    version: 3,
    destino: "Lisboa",
    personas: 2,
    dias: [{ fecha: "2027-06-09", franjas: FRANJAS, paradas: [parada("d1a", "Alfama", "manana", 0)] }],
  };
  await sembrarPlanDeUsuario(supabase, email, plan);
  return planId;
}

async function abrir(browser: Browser, email: string, planId: string, ancho = 360, alto = 640) {
  const contexto = await browser.newContext({ viewport: { width: ancho, height: alto } });
  const pagina = await contexto.newPage();
  await iniciarSesion(contexto, email);
  await pagina.goto(`/plan/${planId}?dia=1`);
  await expect(pagina.getByRole("heading", { level: 2, name: /Día 1/ })).toBeVisible();
  await pagina.getByRole("button", { name: "Pegar una lista" }).click();
  await expect(pagina.getByRole("dialog", { name: "Pegar una lista de sitios" })).toBeVisible();
  return { contexto, pagina };
}

async function propias(supabase: SupabaseClient, planId: string) {
  const { data: pv } = await supabase.from("plan_versiones").select("id, version").eq("plan_id", planId).order("version", { ascending: false }).limit(1).single();
  const { data } = await supabase.from("paradas").select("nombre").eq("plan_version_id", pv!.id).eq("propia", true);
  return { version: pv!.version as number, nombres: (data ?? []).map((p) => p.nombre as string).sort() };
}

test("pegar tres líneas con una repetida añade dos en una sola versión (sit-ac1)", async ({ browser }) => {
  const supabase = clienteDePrueba("servicio");
  const email = "ci-test-pegar-lista@example.com";
  const planId = await sembrar(supabase, email, "ac1");
  const { contexto, pagina } = await abrir(browser, email, planId);
  // El contador de «Tus sitios» vive en el panel del día, detrás de la hoja.
  await expect(pagina.getByTestId("contador-pendientes")).toHaveText("0 de 20 pendientes");
  await pagina.getByLabel("Sitios, uno por línea").fill("Castelo de São Jorge\nPastéis de Belém\ncastelo de são jorge");
  await expect(pagina.getByTestId("resumen-pegar")).toHaveText("2 se añaden · 1 no");
  await expect(pagina.getByTestId("resultado-lineas").locator("li")).toHaveCount(3);
  for (const [ancho, alto] of TAMANOS) {
    await pagina.setViewportSize({ width: ancho, height: alto });
    expect(await pagina.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await pagina.mouse.move(-1, -1);
    await capturar(pagina, "pegar-lista", `vista-previa-${ancho}`);
  }
  await pagina.setViewportSize({ width: 360, height: 640 });
  await pagina.getByRole("button", { name: "Añadir 2 sitios" }).click();
  await expect(pagina.getByRole("dialog")).toBeHidden();
  // sit-ac1-c1: tras añadir 2, el contador sube en 2 (los sitios siguen buscándose).
  await expect(pagina.getByTestId("contador-pendientes")).toHaveText("2 de 20 pendientes");
  await expect(pagina.getByTestId("contador-pendientes")).toBeVisible();
  expect(await propias(supabase, planId)).toEqual({ version: 4, nombres: ["Castelo de São Jorge", "Pastéis de Belém"] });
  await contexto.close();
});

test("con 20 líneas el resumen y el botón caben a 360x640, 360x380 y 1280x800 (sit-ac11)", async ({ browser }) => {
  const supabase = clienteDePrueba("servicio");
  const email = "ci-test-pegar-lista-alto@example.com";
  const planId = await sembrar(supabase, email, "ac11");
  const veinte = Array.from({ length: 20 }, (_, i) => `Sitio número ${i + 10}`).join("\n");
  for (const [ancho, alto] of [[360, 640], [360, 380], [1280, 800]] as const) {
    const { contexto, pagina } = await abrir(browser, email, planId, ancho, alto);
    await pagina.getByLabel("Sitios, uno por línea").fill(veinte);
    await expect(pagina.getByTestId("resumen-pegar")).toHaveText("20 se añaden · 0 no");
    const caja = await pagina.getByRole("button", { name: "Añadir 20 sitios" }).boundingBox();
    expect(caja!.y).toBeGreaterThanOrEqual(0);
    expect(caja!.y + caja!.height).toBeLessThanOrEqual(alto);
    const cuerpo = pagina.locator(".hoja-pegar-cuerpo");
    expect(await cuerpo.evaluate((e) => e.scrollHeight > e.clientHeight)).toBe(true);
    await pagina.mouse.move(-1, -1);
    await capturar(pagina, "pegar-lista", `veinte-lineas-${ancho}x${alto}`);
    await contexto.close();
  }
});

test("con texto, el velo no cierra y Esc pide confirmar (sit-ac12)", async ({ browser }) => {
  const supabase = clienteDePrueba("servicio");
  const email = "ci-test-pegar-lista-descartar@example.com";
  const planId = await sembrar(supabase, email, "ac12");
  const { contexto, pagina } = await abrir(browser, email, planId);
  const campo = pagina.getByLabel("Sitios, uno por línea");
  await campo.fill("Alfama nuevo");
  await pagina.getByTestId("hoja-pegar-fondo").click({ position: { x: 5, y: 5 } });
  await expect(pagina.getByRole("dialog", { name: "Pegar una lista de sitios" })).toBeVisible();
  await pagina.keyboard.press("Escape");
  await expect(pagina.getByText("¿Descartar la lista pegada?")).toBeVisible();
  await capturar(pagina, "pegar-lista", "confirmar-360");
  await pagina.getByRole("button", { name: "Seguir editando" }).click();
  await expect(campo).toBeFocused();
  await expect(campo).toHaveValue("Alfama nuevo");
  await pagina.keyboard.press("Escape");
  await pagina.getByRole("button", { name: "Descartar" }).click();
  await expect(pagina.getByRole("dialog")).toBeHidden();
  await contexto.close();
});

test("un enlace de búsqueda aporta su nombre y el corto se rechaza (enl-ac1)", async ({ browser }) => {
  const supabase = clienteDePrueba("servicio");
  const email = "ci-test-pegar-enlaces@example.com";
  const planId = await sembrar(supabase, email, "enl");
  const { contexto, pagina } = await abrir(browser, email, planId);
  await pagina
    .getByLabel("Sitios, uno por línea")
    .fill("https://www.google.com/maps/search/?api=1&query=Miradouro+da+Senhora+do+Monte\nhttps://maps.app.goo.gl/x7Q2");
  const filas = pagina.getByTestId("resultado-lineas").locator("li");
  await expect(filas.nth(0)).toHaveText("Se añade · Miradouro da Senhora do Monte (del enlace)");
  await expect(filas.nth(1)).toContainText("No se añade · enlace corto sin nombre: pega el nombre del sitio");
  await expect(pagina.getByTestId("resumen-pegar")).toHaveText("1 se añade · 1 no");
  for (const [ancho, alto] of TAMANOS) {
    await pagina.setViewportSize({ width: ancho, height: alto });
    expect(await pagina.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await pagina.mouse.move(-1, -1);
    await capturar(pagina, "pegar-lista", `enlaces-${ancho}`);
  }
  await pagina.setViewportSize({ width: 360, height: 640 });
  await pagina.getByRole("button", { name: "Añadir 1 sitio" }).click();
  // La línea del enlace corto no se pudo añadir: la hoja sigue abierta y la conserva para corregirla.
  await expect(pagina.getByRole("dialog")).toContainText("Se han añadido 1");
  expect((await propias(supabase, planId)).nombres).toEqual(["Miradouro da Senhora do Monte"]);
  await contexto.close();
});
