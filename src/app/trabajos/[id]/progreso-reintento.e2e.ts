import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// b3 (prog-ac1, 3, 7..12): la pantalla de progreso con la API doblada. La
// atomicidad del reintento y el listado de Mis viajes contra la base real
// están en src/lib/cola/__tests__/reintentar.integration.test.ts.
const TAMANOS = [
  { w: 360, h: 640 },
  { w: 820, h: 1180 },
  { w: 1180, h: 820 },
  // Mismo encuadre que los PNG de los mockups (progreso-fallido, mis-viajes).
  { w: 390, h: 844 },
  { w: 1280, h: 800 },
] as const;

async function capturar(page: Page, bloque: string, id: string) {
  for (const { w, h } of TAMANOS) {
    await page.setViewportSize({ width: w, height: h });
    await page.mouse.move(-1, -1);
    await page.screenshot({ path: `artefactos/capturas/${bloque}-${id}-${w}x${h}.png`, fullPage: true });
  }
}

const NUEVO = "00000000-0000-4000-8000-000000000001";
const MOTIVO_REINTENTABLE = { codigo: "tiempo-agotado", texto: "La preparación ha tardado demasiado y se ha cortado. Vuelve a intentarlo.", reintentable: true };
const MOTIVO_DEFINITIVO = { codigo: "plan-invalido", texto: "El plan que se ha preparado no era válido. Planea un viaje nuevo y revisa los datos.", reintentable: false };

function fallido(extra: Record<string, unknown> = {}) {
  return {
    id: "abc",
    estado: "fallido",
    etapa: "generando el plan",
    porcentaje: 30,
    motivo: MOTIVO_REINTENTABLE,
    falladoEn: "2026-03-10T20:52:00Z",
    reintentadoComo: null,
    intentos: 3,
    reintento_no_antes_de: null,
    plan_id: null,
    destino: "Oporto",
    ...extra,
  };
}

test("prog-ac1: caja de fallo con motivo, hora y paso fallido, sin códigos internos; el botón crea el trabajo nuevo y navega", async ({ page }) => {
  await page.route("**/api/trabajos/abc", (r) => r.fulfill({ json: fallido() }));
  let cuerpoReintento = 0;
  await page.route("**/api/trabajos/abc/reintentar", async (r) => {
    cuerpoReintento++;
    await new Promise((res) => setTimeout(res, 300));
    await r.fulfill({ status: 201, json: { trabajoId: NUEVO } });
  });
  await page.route(`**/api/trabajos/${NUEVO}`, (r) => r.fulfill({ json: { id: NUEVO, estado: "encolado", etapa: null, porcentaje: 0, motivo: null, reintento_no_antes_de: null, plan_id: null, transporte: [] } }));

  await page.goto("/trabajos/abc");
  const caja = page.getByTestId("fallo-trabajo");
  await expect(page.getByRole("heading", { name: "No hemos podido preparar el viaje" })).toBeVisible();
  await expect(caja).toHaveAttribute("role", "alert");
  await expect(caja.locator("svg.lucide-triangle-alert")).toHaveAttribute("aria-hidden", "true");
  await expect(caja).toContainText("ha tardado demasiado");
  await expect(caja).toContainText(/Falló el \d{2}\/\d{2} a las \d{2}:\d{2}/);
  await expect(page.getByTestId("pasos-trabajo")).toContainText("Falló:");
  for (const codigo of ["tiempo-agotado", "plan-invalido", "modelo-fallo", "stderr", "/home"]) await expect(page.locator("body")).not.toContainText(codigo);
  await capturar(page, "b3-13", "fallo-reintentable");

  const boton = page.getByRole("button", { name: "Reintentar la preparación" });
  await boton.click();
  // Mientras dura la petición no se puede volver a tocar: un doble clic no crea dos trabajos.
  await expect(page.getByRole("button", { name: "Reintentando…" })).toBeDisabled();
  await page.waitForURL(`**/trabajos/${NUEVO}`);
  expect(cuerpoReintento).toBe(1);
});

test("prog-ac9: la caja de fallo es un alert, el botón se alcanza con Tab con foco visible y no hay violaciones axe", async ({ page }) => {
  await page.route("**/api/trabajos/abc", (r) => r.fulfill({ json: fallido() }));
  await page.goto("/trabajos/abc");
  await expect(page.getByRole("alert").filter({ hasText: "ha tardado demasiado" })).toBeVisible();
  const boton = page.getByRole("button", { name: "Reintentar la preparación" });
  await page.keyboard.press("Tab");
  await expect(boton).toBeFocused();
  const contorno = await boton.evaluate((el) => getComputedStyle(el).outlineStyle);
  expect(contorno).not.toBe("none");
  const resultado = await new AxeBuilder({ page }).analyze();
  expect(resultado.violations.filter((v) => v.impact === "serious" || v.impact === "critical")).toEqual([]);
});

test("prog-ac6: el límite por hora (429) dice a qué hora se puede reintentar y deja el botón deshabilitado", async ({ page }) => {
  await page.route("**/api/trabajos/abc", (r) => r.fulfill({ json: fallido() }));
  await page.route("**/api/trabajos/abc/reintentar", (r) =>
    r.fulfill({ status: 429, json: { error: "limite-por-hora", mensaje: "x", reintentarDesde: "2026-12-12T21:07:00Z" } }),
  );
  await page.goto("/trabajos/abc");
  await page.getByRole("button", { name: "Reintentar la preparación" }).click();
  await expect(page.getByTestId("limite-hora")).toContainText(/Has preparado 5 viajes en la última hora\. Podrás reintentar a las \d{2}:\d{2}\./);
  await expect(page.getByRole("button", { name: "Reintentar la preparación" })).toBeDisabled();
  await capturar(page, "b3-13", "limite");
});

test("prog-ac10: un fallido ya reintentado enseña «Ya se está preparando de nuevo» con «Ver progreso» y sin botón", async ({ page }) => {
  await page.route("**/api/trabajos/abc", (r) => r.fulfill({ json: fallido({ reintentadoComo: NUEVO }) }));
  await page.goto("/trabajos/abc");
  await expect(page.getByRole("heading", { name: "Ya se está preparando de nuevo" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Ver progreso" })).toHaveAttribute("href", `/trabajos/${NUEVO}`);
  await expect(page.getByRole("button", { name: "Reintentar la preparación" })).toHaveCount(0);
  await capturar(page, "b3-13", "ya-reintentado");
});

test("prog-ac11: un motivo definitivo no ofrece reintentar y lleva a planear un viaje nuevo", async ({ page }) => {
  await page.route("**/api/trabajos/abc", (r) => r.fulfill({ json: fallido({ motivo: MOTIVO_DEFINITIVO }) }));
  await page.goto("/trabajos/abc");
  await expect(page.getByRole("heading", { name: "Con estos datos no podemos preparar el viaje" })).toBeVisible();
  await expect(page.getByText("El plan que se ha preparado no era válido")).toBeVisible();
  await expect(page.getByText(/Reintentar daría el mismo resultado/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Reintentar la preparación" })).toHaveCount(0);
  await capturar(page, "b3-13", "definitivo");
  await page.getByRole("link", { name: "Planear un viaje nuevo" }).click();
  await page.waitForURL(/\/criterios$/);
});

// El reloj del navegador es falso: 60 s de sondeo pasan al instante y sin esperas reales.
async function sinConsultasTras(page: Page, estado: number, id: string, textoVisible: string) {
  let consultas = 0;
  await page.clock.install();
  await page.route(`**/api/trabajos/${id}`, (r) => {
    consultas++;
    return r.fulfill({ status: estado, json: { error: "x" } });
  });
  await page.goto(`/trabajos/${id}`);
  await expect(page.getByText(textoVisible)).toBeVisible();
  const antes = consultas;
  await page.clock.runFor(60_000);
  expect(consultas).toBe(antes);
}

test("prog-ac12: un 401 para el sondeo y ofrece entrar de nuevo", async ({ page }) => {
  await sinConsultasTras(page, 401, "abc", "Tu sesión ha caducado.");
  await expect(page.getByRole("link", { name: "Entrar de nuevo" })).toHaveAttribute("href", "/viajes?volver=%2Ftrabajos%2Fabc");
  await capturar(page, "b3-13", "sesion-caducada");
});

test("prog-ac12: un 404 para el sondeo y vuelve a Mis viajes", async ({ page }) => {
  await sinConsultasTras(page, 404, "abc", "Este viaje ya no existe o no es tuyo.");
  await expect(page.getByRole("link", { name: "← Mis viajes" })).toHaveAttribute("href", "/viajes");
  await capturar(page, "b3-13", "no-existe");
});

test("prog-ac12: tres 503 seguidos dicen «El servidor no responde» (no «Sin conexión») y desaparece con la primera respuesta buena", async ({ page }) => {
  let n = 0;
  await page.route("**/api/trabajos/abc", (r) => {
    n++;
    if (n <= 3) return r.fulfill({ status: 503, json: { error: "x" } });
    return r.fulfill({ json: { id: "abc", estado: "en-curso", etapa: "generando el plan", porcentaje: 30, motivo: null, reintento_no_antes_de: null, plan_id: null, transporte: [] } });
  });
  await page.goto("/trabajos/abc");
  const aviso = page.getByTestId("aviso-red");
  await expect(aviso).toContainText("El servidor no responde. Seguimos intentándolo.", { timeout: 20000 });
  await expect(aviso).not.toContainText("Sin conexión");
  await expect(aviso).toBeHidden({ timeout: 20000 });
});

test("prog-ac3: sin red se ve «Sin conexión…» con role=status y al volver desaparece sin recargar", async ({ page, context }) => {
  // Una ruta doblada responde aunque el contexto esté sin red: el corte se simula también en la propia ruta.
  let sinRed = false;
  await page.route("**/api/trabajos/abc", (r) =>
    sinRed
      ? r.abort("internetdisconnected")
      : r.fulfill({ json: { id: "abc", estado: "en-curso", etapa: "generando el plan", porcentaje: 30, motivo: null, reintento_no_antes_de: null, plan_id: null, transporte: [] } }),
  );
  await page.goto("/trabajos/abc");
  await expect(page.getByText("Generando el plan").first()).toBeVisible();
  const origen = await page.evaluate(() => performance.timeOrigin);
  sinRed = true;
  await context.setOffline(true);
  const aviso = page.getByTestId("aviso-red");
  await expect(aviso).toContainText("Sin conexión. Seguimos comprobando en cuanto vuelva la red", { timeout: 15000 });
  await expect(aviso).toHaveAttribute("role", "status");
  await expect(aviso.locator("svg.lucide-wifi-off")).toHaveAttribute("aria-hidden", "true");
  await expect(page.locator("body")).not.toContainText("No se ha podido");
  await capturar(page, "b3-13", "sin-conexion");
  sinRed = false;
  await context.setOffline(false);
  await expect(aviso).toBeHidden({ timeout: 10000 });
  expect(await page.evaluate(() => performance.timeOrigin)).toBe(origen);
});

test("prog-ac7: tras completarse no hay más peticiones al estado del trabajo", async ({ page }) => {
  let consultas = 0;
  await page.route("**/api/trabajos/abc", (r) => {
    consultas++;
    return r.fulfill({ json: { id: "abc", estado: "completado", etapa: null, porcentaje: 100, motivo: null, reintento_no_antes_de: null, plan_id: "plan-1", transporte: [] } });
  });
  await page.clock.install();
  await page.goto("/trabajos/abc");
  await expect(page.getByRole("link", { name: "Ver el plan" })).toHaveAttribute("href", "/plan/plan-1");
  const tras = consultas;
  await page.clock.runFor(30_000);
  expect(consultas).toBe(tras);
});

test("prog-ac8: Mis viajes enseña una fila por viaje y el fallido con icono x, «No se pudo preparar» y «Ver qué ha pasado»", async ({ page }) => {
  const base = { fecha: "otoño", fecha_inicio: null, fecha_fin: null, plan_id: null };
  await page.route("**/api/viajes", (r) =>
    r.fulfill({
      json: {
        correo: "x@example.com",
        viajes: [
          { ...base, id: "t-nuevo", destino: "Oporto", estado: "en-curso" },
          { ...base, id: "t-fallido", destino: "Lisboa", estado: "fallido" },
        ],
      },
    }),
  );
  await page.goto("/viajes");
  await expect(page.getByTestId("tarjeta-preparando")).toHaveCount(1);
  const fallida = page.getByTestId("tarjeta-fallida");
  await expect(fallida).toContainText("No se pudo preparar");
  await expect(fallida.locator("svg.lucide-x")).toBeVisible();
  await expect(page.getByRole("link", { name: "Ver qué ha pasado" })).toHaveAttribute("href", "/trabajos/t-fallido");
  await expect(page.locator("body")).not.toContainText("En curso");
  await capturar(page, "b3-13", "mis-viajes");
});
