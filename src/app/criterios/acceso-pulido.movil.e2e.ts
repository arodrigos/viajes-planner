import { expect, test, type Page } from "@playwright/test";
import { comprobarAccesibilidad } from "@/app/axe-e2e";

// b3: acceso con código pulido. Toda la red se dobla con page.route: ni se
// envían correos ni hace falta la pila de Supabase, y los códigos son de mentira.
const EMAIL = "viajera@example.com";
const CLAVE = "viajes:acceso-pendiente";
const TAMANOS = { "360x640": [360, 640], "820x1180": [820, 1180], "1180x820": [1180, 820] } as const;

type Dobles = { solicitudes: number; verificaciones: string[]; planes: unknown[] };

async function doblar(page: Page, acepta = "482139"): Promise<Dobles> {
  const d: Dobles = { solicitudes: 0, verificaciones: [], planes: [] };
  let dentro = false;
  await page.route("**/api/acceso/solicitar-codigo", async (ruta) => {
    d.solicitudes += 1;
    await ruta.fulfill({ status: 200, json: { ok: true } });
  });
  await page.route("**/api/acceso/verificar-codigo", async (ruta) => {
    const { codigo } = ruta.request().postDataJSON() as { codigo: string };
    d.verificaciones.push(codigo);
    dentro = codigo === acepta;
    await ruta.fulfill({ status: dentro ? 200 : 401, json: { ok: dentro } });
  });
  await page.route("**/api/plan", async (ruta) => {
    d.planes.push(ruta.request().postDataJSON());
    await ruta.fulfill(dentro ? { status: 202, json: { id: "t-b3" } } : { status: 401, json: {} });
  });
  await page.route("**/trabajos/t-b3**", (ruta) => ruta.fulfill({ status: 200, contentType: "text/html", body: "<h1>ok</h1>" }));
  return d;
}

async function rellenar(page: Page) {
  await page.goto("/criterios");
  await page.getByLabel("Destino o tipo de viaje").fill("Oporto");
  await page.getByLabel("Época del año", { exact: true }).fill("otoño");
  await page.getByLabel("Número de días").fill("3");
  await page.getByLabel("Presupuesto total (€)").fill("600");
  await page.getByLabel("Persona 1, edad").fill("6");
  await page.getByRole("button", { name: "Continuar" }).click();
}

async function hastaCodigo(page: Page) {
  await rellenar(page);
  await page.getByLabel("Tu correo").fill(EMAIL);
  await page.getByRole("button", { name: "Pedir código de acceso" }).click();
  await expect(page.getByRole("form", { name: "Introducir código" })).toBeVisible();
}

async function captura(page: Page, nombre: string) {
  const dir = process.env.CAPTURAS_B3;
  if (!dir) return;
  await page.mouse.move(-1, -1);
  await page.screenshot({ path: `${dir}/b3-4-${nombre}.png` });
}

test("b3-ac1: «Usar otro correo» conserva los criterios y el POST lleva lo escrito (c1)", async ({ page }) => {
  const d = await doblar(page);
  await hastaCodigo(page);
  await page.getByRole("button", { name: "Usar otro correo" }).click();
  await expect(page.getByLabel("Tu correo")).toHaveValue(EMAIL);
  await page.getByLabel("Tu correo").fill("otra@example.com");
  await page.getByRole("button", { name: "Pedir código de acceso" }).click();
  await page.getByLabel("Código de acceso").fill("482139");
  await page.getByRole("button", { name: "Entrar y pedir el plan" }).click();
  await page.waitForURL(/\/trabajos\/t-b3/);
  expect(d.planes.at(-1)).toMatchObject({ destino_o_tipo: "Oporto", dias: 3, personas: [{ edad: 6 }] });
});

test("b3-ac2: código incompleto no envía nada; pegar «48 21 39» se normaliza (c1)", async ({ page }) => {
  const d = await doblar(page);
  await hastaCodigo(page);
  const campo = page.getByLabel("Código de acceso");
  await expect(campo).toHaveAttribute("enterkeyhint", "go");
  await campo.fill("4821");
  await page.getByRole("button", { name: "Entrar y pedir el plan" }).click();
  await expect(page.getByText("El código está incompleto: revísalo en el correo y vuelve a escribirlo")).toBeVisible();
  await expect(campo).toHaveAttribute("aria-invalid", "true");
  expect(d.verificaciones).toHaveLength(0);
  expect(await page.getByRole("alert").filter({ hasText: /\S/ }).count()).toBeLessThanOrEqual(1);
  await captura(page, "codigo-incompleto");
  await campo.fill("48 21 39");
  await expect(campo).toHaveValue("482139");
  await campo.press("Enter");
  await page.waitForURL(/\/trabajos\/t-b3/);
  expect(d.verificaciones).toEqual(["482139"]);
});

test("b3-ac3/ac6: textos sin «dueño», ayuda en <details> y accesibilidad en claro y oscuro", async ({ page }) => {
  await doblar(page);
  await hastaCodigo(page);
  await expect(page.getByRole("heading", { name: "Escribe tu código" })).toBeVisible();
  await expect(page.locator("body")).not.toContainText(/dueño del producto/i);
  const boton = page.getByRole("button", { name: "Entrar y pedir el plan" });
  const caja = await boton.boundingBox();
  expect(caja!.y + caja!.height).toBeLessThanOrEqual(page.viewportSize()!.height);
  await expect(page.locator("details summary")).toHaveText("¿No te llega el código?");
  await comprobarAccesibilidad(page, [], { esquema: "light" });
  await comprobarAccesibilidad(page, [], { esquema: "dark" });
  await page.emulateMedia({ colorScheme: "light" });
  for (const [nombre, [ancho, alto]] of Object.entries(TAMANOS)) {
    await page.setViewportSize({ width: ancho, height: alto });
    await captura(page, `paso-codigo-${nombre}`);
  }
});

test("b3-ac7: recargar en el paso del código no repite la petición y no usa localStorage (c1)", async ({ page }) => {
  const d = await doblar(page);
  await hastaCodigo(page);
  expect(d.solicitudes).toBe(1);
  await page.reload();
  await expect(page.getByRole("form", { name: "Introducir código" })).toBeVisible();
  expect(d.solicitudes).toBe(1);
  expect(await page.evaluate((c) => localStorage.getItem(c), CLAVE)).toBeNull();
  expect(await page.evaluate((c) => sessionStorage.getItem(c), CLAVE)).not.toBeNull();
  await captura(page, "recarga-codigo");
  await page.getByLabel("Código de acceso").fill("482139");
  await page.getByRole("button", { name: "Entrar y pedir el plan" }).click();
  await page.waitForURL(/\/trabajos\/t-b3/);
  expect(d.planes.at(-1)).toMatchObject({ destino_o_tipo: "Oporto" });
  expect(await page.evaluate((c) => sessionStorage.getItem(c), CLAVE)).toBeNull();
});

test("b3-ac7: pasada una hora el pendiente caduca y se vuelve al formulario", async ({ page }) => {
  await page.clock.install();
  await doblar(page);
  await hastaCodigo(page);
  await page.clock.setFixedTime(Date.now() + 61 * 60_000);
  await page.reload();
  await expect(page.getByRole("form", { name: "Introducir código" })).toHaveCount(0);
  await expect(page.getByText(/ha caducado/)).toBeVisible();
});

test("b3-ac8: con teclado abierto (360x340) Enter envía una vez y todo cabe", async ({ page }) => {
  const d = await doblar(page);
  await page.setViewportSize({ width: 360, height: 340 });
  await hastaCodigo(page);
  const campo = page.getByLabel("Código de acceso");
  await campo.fill("482139");
  await captura(page, "teclado-360x340");
  await campo.press("Enter");
  await page.waitForURL(/\/trabajos\/t-b3/);
  expect(d.verificaciones).toEqual(["482139"]);
});
