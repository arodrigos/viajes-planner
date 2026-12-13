import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { comprobarAccesibilidad } from "@/app/axe-e2e";
import { clienteDePrueba } from "@/lib/db/clienteDePrueba";
import type { Plan } from "@/lib/plan/tipos";
import { capturar } from "@/test-utils/capturas";
import { FRANJAS, iniciarSesion, parada, sembrarPlanDeUsuario } from "./orden-e2e";

// imp-ac1..ac10: imprimir el plan de punta a punta con tres sesiones reales
// (dueño, miembro y alguien sin rol) contra la pila local de Supabase.
test.use({ viewport: { width: 360, height: 640 } });
test.describe.configure({ mode: "serial" });

const BLOQUE = "imprimir-plan";
const DUENYO = "ci-test-print-duenyo@example.com";
const MIEMBRO = "ci-test-print-miembro@example.com";
const AJENO = "ci-test-print-ajeno@example.com";
const LOCALIZADOR = "OCN-48213";
const ALOJAMIENTO = "Calle Reservada 7";
const UA_IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
const TAMANOS = [
  [360, 640],
  [820, 1180],
  [1180, 820],
] as const;

test.describe("imprimir el plan", () => {
  let supabase: SupabaseClient;
  let planId: string;
  let duenyo: BrowserContext;
  let miembro: BrowserContext;
  let ajeno: BrowserContext;

  test.beforeAll(async ({ browser }) => {
    supabase = clienteDePrueba("servicio");
    planId = `plan-print-${Date.now()}`;
    const plan: Plan = {
      id: planId,
      version: 1,
      destino: "Granada",
      personas: 2,
      etapas: [{ ciudad: { estado: "resuelta", nombre: "Granada", intentado_en: "2026-10-01T00:00:00Z" }, pais: "ES", dias: 2, dia_inicio: 0, alojamiento_noche_eur: 140, zona: 0, ajustes: [] }],
      dias: [
        { fecha: "2027-06-09", etapa: 0, ancla_alojamiento: { tipo: "usuario", direccion: ALOJAMIENTO }, franjas: FRANJAS, paradas: [parada("a", "Alhambra", "manana", 0), parada("b", "Mirador", "tarde", 1)] },
        { fecha: "2027-06-10", etapa: 0, franjas: FRANJAS, paradas: [parada("c", "Paseo", "manana", 2)] },
      ],
    };
    await sembrarPlanDeUsuario(supabase, DUENYO, plan);
    const { data: trabajo } = await supabase.from("trabajos").select("usuario_id").eq("plan_id", planId).single();
    const falla = (que: string, e: { message: string } | null) => {
      if (e) throw new Error(`No se pudo sembrar ${que}: ${e.message}`);
    };
    falla("la reserva", (await supabase.from("reservas").insert({ plan_id: planId, tipo: "entrada", fecha_inicio: "2027-06-10", hora_inicio: "10:00", nombre: "Palacio de Prueba", localizador: LOCALIZADOR })).error);
    falla("el miembro", (await supabase.auth.admin.createUser({ email: MIEMBRO, email_confirm: true })).error);
    falla("la invitación", (await supabase.from("miembros_plan").insert({ plan_id: planId, correo: MIEMBRO, invitado_por: trabajo!.usuario_id })).error);
    falla("el ajeno", (await supabase.auth.admin.createUser({ email: AJENO, email_confirm: true })).error);

    duenyo = await browser.newContext({ viewport: { width: 360, height: 640 } });
    miembro = await browser.newContext({ viewport: { width: 360, height: 640 } });
    ajeno = await browser.newContext({ viewport: { width: 360, height: 640 } });
    await iniciarSesion(duenyo, DUENYO);
    await iniciarSesion(miembro, MIEMBRO);
    await iniciarSesion(ajeno, AJENO);
  });

  test.afterAll(async () => {
    await Promise.all([duenyo?.close(), miembro?.close(), ajeno?.close()]);
  });

  async function enTamanos(pagina: Page, nombre: string) {
    for (const [ancho, alto] of TAMANOS) {
      await pagina.setViewportSize({ width: ancho, height: alto });
      expect(await pagina.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await capturar(pagina, BLOQUE, `${nombre}-${ancho}`);
    }
    await pagina.setViewportSize({ width: 360, height: 640 });
  }

  test("el menú trae «Imprimir este día» y «Imprimir todo el viaje» y lleva a la hoja (imp-ac9, imp-ac1)", async () => {
    const pagina = await duenyo.newPage();
    await pagina.goto(`/plan/${planId}?dia=2`);
    await pagina.getByRole("button", { name: "Opciones del viaje" }).click();
    const grupo = pagina.getByRole("group", { name: "Llevar el plan" });
    await expect(grupo.getByRole("link", { name: "Imprimir este día" })).toHaveAttribute("href", `/plan/${planId}/imprimir?dia=2`);
    await expect(grupo.getByRole("link", { name: "Imprimir todo el viaje" })).toHaveAttribute("href", `/plan/${planId}/imprimir?dia=todos`);
    await expect(grupo.getByRole("link", { name: "Añadir al calendario" })).toBeVisible();
    await capturar(pagina, BLOQUE, "menu-360");
    await grupo.getByRole("link", { name: "Imprimir este día" }).click();
    await expect(pagina).toHaveURL(new RegExp(`/imprimir\\?dia=2$`));
    await expect(pagina.getByRole("heading", { level: 1, name: "Granada" })).toBeVisible();
    await expect(pagina.getByRole("heading", { level: 2, name: /^Día 2/ })).toBeVisible();
    await expect(pagina.getByText("Paseo")).toBeVisible();
    await expect(pagina.getByText("Alhambra")).toHaveCount(0);
    await pagina.close();
  });

  test("hoja de un día: contenido, barra, capturas y accesibilidad (imp-ac1, imp-ac8, imp-ac10)", async () => {
    const pagina = await duenyo.newPage();
    await pagina.goto(`/plan/${planId}/imprimir?dia=1`);
    await expect(pagina.getByRole("heading", { level: 2, name: /^Día 1/ })).toBeVisible();
    await expect(pagina.getByText("Alhambra")).toBeVisible();
    await expect(pagina.getByText("Mirador")).toBeVisible();
    await expect(pagina.getByText("maps: 37.17,-3.59")).toBeVisible();
    await expect(pagina.getByText(/Impreso el .* · versión 1/)).toBeVisible();
    const selector = pagina.getByRole("navigation", { name: "Qué imprimir" });
    await expect(selector.getByRole("link", { name: "Este día" })).toHaveAttribute("aria-current", "page");
    for (const enlace of await selector.getByRole("link").all()) expect((await enlace.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    // Por debajo de 600 px la barra va fija abajo; desde 600 px, arriba.
    const barra = pagina.getByRole("button", { name: "Imprimir o guardar PDF", exact: true }).locator("xpath=ancestor::div[2]");
    expect((await barra.boundingBox())!.y).toBeGreaterThan(300);
    // Sin hacer scroll, la acción principal y la ayuda se ven dentro de 360x640
    // (el sticky no se pegaba al viewport por el overflow-x del body).
    // El plan de prueba es corto y cabe sin scroll aunque el sticky falle: se
    // alarga la hoja para que el defecto (barra fuera de pantalla) se note.
    await barra.evaluate((el) => {
      const relleno = document.createElement("div");
      relleno.id = "relleno-prueba";
      relleno.style.height = "1500px";
      el.parentElement!.insertBefore(relleno, el);
    });
    const alto = pagina.viewportSize()!.height;
    for (const visible of [pagina.getByRole("button", { name: "Imprimir o guardar PDF", exact: true }), pagina.getByText("Elige “Guardar como PDF” como impresora")]) {
      const caja = (await visible.boundingBox())!;
      expect(caja.y).toBeGreaterThanOrEqual(0);
      expect(caja.y + caja.height).toBeLessThanOrEqual(alto);
    }
    await pagina.locator("#relleno-prueba").evaluate((el) => el.remove());
    // imp-ac8: al llegar al final, la barra queda tras la última parada, no encima.
    await pagina.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const ultima = (await pagina.locator("ol > li").last().boundingBox())!;
    expect(ultima.y + ultima.height).toBeLessThanOrEqual((await barra.boundingBox())!.y + 1);
    await expect(pagina.getByText("Elige “Guardar como PDF” como impresora")).toBeVisible();
    await comprobarAccesibilidad(pagina);
    await enTamanos(pagina, "dia");
    await pagina.setViewportSize({ width: 820, height: 1180 });
    await pagina.evaluate(() => window.scrollTo(0, 0));
    expect((await barra.boundingBox())!.y).toBeLessThanOrEqual(16);
    for (const [ancho, alto, nombre] of [[390, 844, "dia-390"], [1280, 800, "dia-1280"], [1440, 900, "dia-1440"]] as const) {
      await pagina.setViewportSize({ width: ancho, height: alto });
      await pagina.mouse.move(-1, -1);
      await capturar(pagina, BLOQUE, nombre);
    }
    await pagina.close();
  });

  test("modo oscuro en pantalla (imp-ac1)", async ({ browser }) => {
    const oscuro = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: "dark" });
    await iniciarSesion(oscuro, DUENYO);
    const pagina = await oscuro.newPage();
    await pagina.goto(`/plan/${planId}/imprimir?dia=1`);
    await expect(pagina.getByText("Alhambra")).toBeVisible();
    await capturar(pagina, BLOQUE, "dia-oscuro-390");
    await oscuro.close();
  });

  test("todo el viaje: un día por página, blanco y negro y tamaños legibles en papel (imp-ac2, imp-ac4, imp-ac5)", async () => {
    const pagina = await duenyo.newPage();
    await pagina.goto(`/plan/${planId}/imprimir?dia=todos`);
    await expect(pagina.getByRole("heading", { level: 2 })).toHaveCount(2);
    await expect(pagina.getByRole("heading", { level: 2 }).first()).toHaveText(/^Día 1/);
    await expect(pagina.getByRole("navigation", { name: "Qué imprimir" }).getByRole("link", { name: "Todo el viaje" })).toHaveAttribute("aria-current", "page");
    await capturar(pagina, BLOQUE, "todo-360");

    await pagina.emulateMedia({ media: "print" });
    await expect(pagina.getByRole("navigation", { name: "Qué imprimir" })).toBeHidden();
    await expect(pagina.locator("footer")).toBeHidden();
    const segundoDia = pagina.locator("section").nth(1);
    expect(await segundoDia.evaluate((el) => getComputedStyle(el).breakBefore)).toBe("page");
    expect(await pagina.locator("article li").first().evaluate((el) => getComputedStyle(el).breakInside)).toBe("avoid");
    // pt → px: 15 pt = 20 px, 13 pt ≈ 17,33 px, 12 pt = 16 px.
    const tamano = (selector: string) => pagina.locator(selector).first().evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    expect(await tamano("article ol li > span")).toBeGreaterThanOrEqual(20);
    expect(await tamano("article ol li strong")).toBeGreaterThanOrEqual(17.3);
    expect(await tamano("article ol li p")).toBeGreaterThanOrEqual(16);
    expect(await pagina.locator("article ol li > span").first().evaluate((el) => getComputedStyle(el).fontWeight)).toBe("700");
    const colores = await pagina.locator("article *").evaluateAll((els) => [...new Set(els.map((el) => getComputedStyle(el).color))]);
    expect(colores).toEqual(["rgb(0, 0, 0)"]);
    await expect(pagina.locator("article img, article canvas, #mapa")).toHaveCount(0);
    for (const svg of await pagina.locator("article svg").all()) await expect(svg).toHaveAttribute("stroke", "currentColor");
    await pagina.close();
  });

  test("el dueño ve la reserva con su localizador; el miembro, nada sensible (imp-ac3, imp-ac7)", async () => {
    const delDuenyo = await duenyo.newPage();
    await delDuenyo.goto(`/plan/${planId}/imprimir?dia=todos`);
    await expect(delDuenyo.getByText(new RegExp(`Palacio de Prueba.*${LOCALIZADOR}`))).toBeVisible();
    await delDuenyo.close();

    const delMiembro = await miembro.newPage();
    const respuesta = await delMiembro.goto(`/plan/${planId}/imprimir?dia=todos`);
    expect(respuesta!.status()).toBe(200);
    await expect(delMiembro.getByText("Alhambra")).toBeVisible();
    await expect(delMiembro.getByText("Entrada")).toBeVisible();
    const html = await delMiembro.content();
    for (const prohibido of [LOCALIZADOR, ALOJAMIENTO, "Palacio de Prueba"]) expect(html).not.toContain(prohibido);
    await delMiembro.close();
  });

  test("sin rol, 404; un día que no existe lo dice y ofrece todo el viaje (imp-ac6)", async () => {
    const delAjeno = await ajeno.newPage();
    expect((await delAjeno.goto(`/plan/${planId}/imprimir?dia=1`))!.status()).toBe(404);
    await delAjeno.close();

    const sinSesion = await (await ajeno.browser()!.newContext()).newPage();
    await sinSesion.goto(`/plan/${planId}/imprimir?dia=1`);
    await expect(sinSesion.getByText("Entra para imprimir este plan")).toBeVisible();
    await expect(sinSesion.getByRole("link", { name: "Entrar" })).toHaveAttribute("href", "/acceso");
    await sinSesion.context().close();

    const pagina = await duenyo.newPage();
    await pagina.goto(`/plan/${planId}/imprimir?dia=9`);
    await expect(pagina.getByText("Ese día no existe en este plan")).toBeVisible();
    await capturar(pagina, BLOQUE, "no-existe-360");
    await pagina.getByRole("link", { name: "Imprimir todo el viaje" }).click();
    await expect(pagina.getByRole("heading", { level: 2 })).toHaveCount(2);
    await pagina.close();
  });

  test("«Imprimir» llama a window.print y en iPhone la ayuda habla de Compartir (imp-ac8, imp-ac10)", async ({ browser }) => {
    const pagina = await duenyo.newPage();
    await pagina.addInitScript(() => {
      (window as unknown as { __impresiones: number }).__impresiones = 0;
      window.print = () => {
        (window as unknown as { __impresiones: number }).__impresiones += 1;
      };
    });
    await pagina.goto(`/plan/${planId}/imprimir?dia=1`);
    await pagina.getByRole("button", { name: "Imprimir o guardar PDF", exact: true }).click();
    expect(await pagina.evaluate(() => (window as unknown as { __impresiones: number }).__impresiones)).toBe(1);
    await pagina.close();

    const iphone = await browser.newContext({ viewport: { width: 390, height: 844 }, userAgent: UA_IPHONE, hasTouch: true });
    await iniciarSesion(iphone, DUENYO);
    const paginaIphone = await iphone.newPage();
    await paginaIphone.goto(`/plan/${planId}/imprimir?dia=1`);
    await expect(paginaIphone.getByText("En el diálogo de imprimir toca Compartir para guardarlo en Archivos o enviarlo")).toBeVisible();
    await capturar(paginaIphone, BLOQUE, "ayuda-iphone-390");
    await iphone.close();
  });
});
