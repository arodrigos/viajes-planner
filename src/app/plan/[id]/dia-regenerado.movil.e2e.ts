import { expect, test } from "@playwright/test";
import { capturar } from "@/test-utils/capturas";

// cli-ac4 (cli-ac4-c1): con el Día 9 elegido, un plan regenerado de 3 días deja
// el Día 3 seleccionado, sin pantalla en blanco ni pageerror. Plan simulado por
// red: no hace falta base ni sesión para ejercitar el ajuste de VistaPlan.
test.use({ viewport: { width: 390, height: 844 } });

function planDe(n: number, version: number) {
  const dias = Array.from({ length: n }, (_, i) => ({
    fecha: `2027-06-${String(8 + i).padStart(2, "0")}`,
    franjas: [{ id: "manana", etiqueta: "Mañana" }],
    paradas: [{ id: `p${i}`, franja_id: "manana", nombre: `Sitio ${i + 1}`, descripcion: "d", coordenadas: { lat: 38.72 + i * 0.01, lon: -9.14 }, procedencia: { fuente: "osm", url: "https://www.openstreetmap.org/way/1" } }],
  }));
  return { id: "plan-regen", version, destino: "Lisboa", personas: 2, dias, avisos: [], recomendaciones: [], regenerando: false, trabajoId: "t", zona: "Europe/Lisbon" };
}

test("con el Día 9 elegido, un plan regenerado de 3 días muestra el Día 3 (cli-ac4)", async ({ page }) => {
  const errores: string[] = [];
  page.on("pageerror", (e) => errores.push(e.message));
  // «Hoy» fuera del viaje: el día por defecto sería Resumen, no el 3.
  await page.clock.install({ time: new Date("2027-01-01T12:00:00Z") });
  let plan = planDe(9, 1);
  // La primera lectura viene de la copia guardada: es el caso en que VistaPlan
  // escucha «online» y la sustituye por el plan regenerado.
  await page.route("**/api/plan/*", (r) => r.fulfill({ json: plan, headers: plan.version === 1 ? { "x-copia-guardada": "1" } : {} }));
  await page.route("**/tiles.openfreemap.org/**", (r) => r.fulfill({ json: { version: 8, sources: {}, layers: [] } }));
  await page.goto("/plan/plan-regen");
  const chips = page.getByRole("navigation", { name: "Días del viaje" }).getByRole("link");
  await chips.filter({ hasText: /^Día 9/ }).click();
  await expect(chips.filter({ hasText: /^Día 9/ })).toHaveAttribute("aria-current", "page");

  plan = planDe(3, 2);
  // Al volver la conexión VistaPlan pide el plan otra vez.
  await page.evaluate(() => window.dispatchEvent(new Event("online")));

  await expect(chips.filter({ hasText: /^Día 3/ })).toHaveAttribute("aria-current", "page");
  await expect(chips.filter({ hasText: /^Día 9/ })).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 2, name: /^Día 3 · / })).toBeVisible();
  await expect(page.getByRole("heading", { level: 4, name: "Sitio 3" })).toBeVisible();
  await expect(page).toHaveURL(/dia=3/);
  // Recarga real con la URL que dejó el Día 9: el día sale de la URL, no de la
  // memoria, y el plan ya solo tiene 3 días: se ve el último, no Resumen.
  await page.goto("/plan/plan-regen?dia=9");
  await expect(page.getByRole("heading", { level: 2, name: /^Día 3 · / })).toBeVisible();
  await expect(chips.filter({ hasText: /^Día 3/ })).toHaveAttribute("aria-current", "page");
  await expect(page).toHaveURL(/dia=3/);
  expect(errores).toEqual([]);
  await page.mouse.move(-1, -1);
  await capturar(page, "b8-dia-regenerado", "dia-3-390x844");
});
