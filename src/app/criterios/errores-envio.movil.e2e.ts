import { expect, test, type Page } from "@playwright/test";
import { capturar } from "../../test-utils/capturas";

// b7-ac3, b7-ac4, b7-u1: lo que se ve cuando pedir el plan falla, y que lo
// escrito sobrevive. Todo contra rutas simuladas: no hace falta base de datos.
test.use({ viewport: { width: 360, height: 640 } });

const CUERPO_ENVIADO = { destino: "Sevilla", dias: "3", personas: "2", presupuesto: "1500" };

async function rellenar(page: Page) {
  await page.goto("/criterios");
  await page.getByLabel("Destino o tipo de viaje").fill(CUERPO_ENVIADO.destino);
  await page.getByLabel("Época del año", { exact: true }).fill("primavera");
  await page.getByLabel("Número de días").fill(CUERPO_ENVIADO.dias);
  await page.getByLabel("Presupuesto total (€)").fill(CUERPO_ENVIADO.presupuesto);
  await page.getByRole("button", { name: "+ Añadir persona" }).click();
}

async function sigueEscrito(page: Page) {
  await expect(page.getByLabel("Destino o tipo de viaje")).toHaveValue(CUERPO_ENVIADO.destino);
  await expect(page.getByLabel("Número de días")).toHaveValue(CUERPO_ENVIADO.dias);
  await expect(page.getByLabel("Presupuesto total (€)")).toHaveValue(CUERPO_ENVIADO.presupuesto);
  await expect(page.getByLabel("Persona 2, edad")).toBeVisible();
}

const aviso = (page: Page) => page.getByRole("alert").filter({ hasText: /\S/ });

test("cada fallo al pedir el plan dice qué pasó y qué hacer, conserva lo escrito, y el reintento encola (b7-ac3)", async ({ page }) => {
  await rellenar(page);
  const cuerpos: string[] = [];
  let respuesta: "red" | 429 | 500 | 401 | 202 = "red";
  await page.route("**/api/plan", async (ruta) => {
    cuerpos.push(ruta.request().postData() ?? "");
    if (respuesta === "red") return ruta.abort("failed");
    if (respuesta === 202) return ruta.fulfill({ status: 202, json: { id: "trabajo-b7" } });
    // Cuerpos hostiles: ninguno puede llegar a la pantalla.
    return ruta.fulfill({ status: respuesta, body: `{"message":"PGRST116 relation viajes_planner.trabajos","error":"HTML <b>x</b>"}` });
  });
  const pedir = page.getByRole("button", { name: "Continuar" });

  await pedir.click();
  await expect(aviso(page)).toHaveText("No hemos podido enviar tus criterios. Comprueba la conexión y vuelve a pulsar Continuar.");
  await sigueEscrito(page);
  await page.mouse.move(-1, -1);
  await capturar(page, "b7", "envio-red-360");

  respuesta = 429;
  await pedir.click();
  await expect(aviso(page)).toContainText("límite de viajes por hora");
  await expect(aviso(page)).toContainText("dentro de una hora");
  await expect(aviso(page)).not.toContainText("429");
  await sigueEscrito(page);
  await capturar(page, "b7", "envio-429-360");

  respuesta = 500;
  await pedir.click();
  await expect(aviso(page)).toContainText("fallo nuestro");
  await expect(page.locator("body")).not.toContainText("PGRST116");
  await sigueEscrito(page);
  await capturar(page, "b7", "envio-5xx-360");

  respuesta = 401;
  await pedir.click();
  await expect(page.getByRole("form", { name: "Pedir acceso" })).toBeVisible();
  await capturar(page, "b7", "envio-401-360");
  await page.reload();
  // Con el borrador guardado, tras recargar los criterios siguen ahí.
  await expect(page.getByLabel("Destino o tipo de viaje")).toHaveValue(CUERPO_ENVIADO.destino);

  respuesta = 202;
  await pedir.click();
  await page.waitForURL("**/trabajos/trabajo-b7");
  const enviados = cuerpos.map((c) => JSON.parse(c));
  expect(enviados.length).toBe(5);
  // Cada intento manda los mismos criterios.
  for (const e of enviados) expect(e).toEqual(enviados[0]);
  expect(enviados[0].destino_o_tipo).toBe("Sevilla");
});

test("el error de un campo sale al salir de él o al enviar, nunca al teclear, y se arregla sin perder el resto (b7-ac4, b7-u1)", async ({ page }) => {
  let enviados = 0;
  await page.route("**/api/plan", (ruta) => {
    enviados += 1;
    return ruta.fulfill({ status: 202, json: { id: "trabajo-b7u1" } });
  });
  await rellenar(page);
  await page.getByLabel("Usar fechas concretas").check();
  const ida = page.getByLabel("Fecha de inicio");
  const vuelta = page.getByLabel("Fecha de fin");

  // Entrar en el campo no regaña.
  await ida.focus();
  await expect(ida).not.toHaveAttribute("aria-invalid", "true");

  await ida.fill("2027-05-10");
  await vuelta.fill("2027-05-03");
  await page.getByRole("button", { name: "Continuar" }).click();
  const mensaje = page.locator("#error-fechas");
  await expect(mensaje).toHaveText("La fecha de vuelta tiene que ser posterior a la de ida. Corrígela y vuelve a pulsar Continuar.");
  await expect(ida).toHaveAttribute("aria-invalid", "true");
  await expect(ida).toHaveAttribute("aria-describedby", "error-fechas");
  await expect(ida).toBeFocused();
  expect(enviados).toBe(0);
  await sigueEscrito(page);
  await page.mouse.move(-1, -1);
  await capturar(page, "b7", "fechas-mal-360");

  await vuelta.fill("2027-05-12");
  await page.getByRole("button", { name: "Continuar" }).click();
  await page.waitForURL("**/trabajos/trabajo-b7u1");
  expect(enviados).toBe(1);
});

test("un campo vacío avisa al salir de él, junto al campo (b7-ac4)", async ({ page }) => {
  await page.goto("/criterios");
  const destino = page.getByLabel("Destino o tipo de viaje");
  await destino.focus();
  await page.keyboard.type("Sev");
  await expect(page.locator("#error-destino")).toHaveCount(0);
  await destino.fill("");
  await expect(page.locator("#error-destino")).toHaveCount(0);
  await page.getByLabel("Número de días").focus();
  await expect(page.locator("#error-destino")).toHaveText("Escribe a dónde quieres ir.");
  await expect(destino).toHaveAttribute("aria-invalid", "true");
});
