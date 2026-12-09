import { expect, test, type Page } from "@playwright/test";

// b6: capturas de los estados de espera, vacío, carga y error con la API simulada,
// en los tres tamaños que se revisan (móvil, tableta vertical y horizontal).
const TAMANOS = [
  { w: 360, h: 640 },
  { w: 820, h: 1180 },
  { w: 1180, h: 820 },
  // Mismo encuadre que los PNG de los mockups (viajes-vacio, trabajo-progreso).
  { w: 390, h: 844 },
  { w: 1280, h: 800 },
] as const;

async function capturar(page: Page, id: string) {
  for (const { w, h } of TAMANOS) {
    await page.setViewportSize({ width: w, height: h });
    await page.mouse.move(-1, -1);
    await page.screenshot({ path: `artefactos/capturas/b6-${id}-${w}x${h}.png`, fullPage: true });
  }
}

const VIAJE = { id: "t1", destino: "Oporto", fecha: "otoño", fecha_inicio: null, fecha_fin: null, plan_id: null };
const PLAN = {
  id: "plan-b6",
  destino: "Sevilla",
  dias: [{ fecha: "2030-05-01", paradas: [] }],
  avisos: [],
  presupuesto: { total_eur: 100, total_estimado_eur: 100, total_de_fuente_eur: 0, tu_presupuesto_eur: 500, por_dia: [{ fecha: "2030-05-01", total_eur: 100 }] },
};

test("b6-ac1: estado vacío de Mis viajes", async ({ page }) => {
  await page.route("**/api/viajes", (r) => r.fulfill({ json: { correo: "x@example.com", viajes: [] } }));
  await page.goto("/viajes");
  await expect(page.getByText("Aún no tienes viajes")).toBeVisible();
  await expect(page.getByRole("link", { name: "Planificar un viaje" })).toHaveAttribute("href", "/criterios");
  await capturar(page, "ac1-viajes-vacio");
});

test("b6-ac2: pantalla de espera con pasos", async ({ page }) => {
  await page.route("**/api/trabajos/*", (r) =>
    r.fulfill({ json: { id: "roma", estado: "en-curso", etapa: "generando el plan", porcentaje: 40, motivo: null, reintento_no_antes_de: null, plan_id: null, destino: "Roma" } }),
  );
  await page.goto("/trabajos/roma");
  await expect(page.getByTestId("pasos-trabajo")).toBeVisible();
  await capturar(page, "ac2-espera");
});

test("b6-ac3: Gastos sin gastos explica qué hay y ofrece añadir", async ({ page }) => {
  await page.route("**/api/plan/**", (r) => r.fulfill({ json: [] }));
  await page.route("**/api/plan/plan-b6", (r) => r.fulfill({ json: PLAN }));
  await page.goto("/plan/plan-b6");
  await page.getByText("Gastos", { exact: true }).click();
  await expect(page.getByTestId("gastos-vacio")).toBeVisible();
  await capturar(page, "ac3-gastos-vacio");
});

test("b6-ac4: esqueletos de carga de Mis viajes y del plan", async ({ page }) => {
  await page.route("**/api/viajes", async (r) => {
    await new Promise((f) => setTimeout(f, 4000));
    await r.fulfill({ json: { correo: "x@example.com", viajes: [] } });
  });
  await page.goto("/viajes");
  await expect(page.getByTestId("esqueleto-viajes")).toBeVisible();
  await capturar(page, "ac4-esqueleto-viajes");
  await page.route("**/api/plan/plan-b6", async (r) => {
    await new Promise((f) => setTimeout(f, 4000));
    await r.fulfill({ json: PLAN });
  });
  await page.goto("/plan/plan-b6");
  await expect(page.getByTestId("esqueleto-plan")).toBeVisible();
  await capturar(page, "ac4-esqueleto-plan");
});

test("b6-ac5: error de carga con Reintentar", async ({ page }) => {
  await page.route("**/api/viajes", (r) => r.fulfill({ status: 500, json: { error: "x" } }));
  await page.goto("/viajes");
  await expect(page.getByRole("button", { name: "Reintentar" })).toBeVisible();
  await capturar(page, "ac5-error-carga");
});

test("b6-ac6: viaje preparándose y viaje fallido en Mis viajes", async ({ page }) => {
  await page.route("**/api/viajes", (r) =>
    r.fulfill({ json: { correo: "x@example.com", viajes: [{ ...VIAJE, estado: "en-curso" }, { ...VIAJE, id: "t2", destino: "Lisboa", estado: "fallido" }] } }),
  );
  await page.goto("/viajes");
  await expect(page.getByTestId("tarjeta-preparando")).toBeVisible();
  await expect(page.getByTestId("tarjeta-fallida")).toBeVisible();
  await capturar(page, "ac6-tarjetas");
});
