import { expect, test, type Page } from "@playwright/test";

// b9-ac4: el pie del layout no debe saltar cuando el esqueleto de /viajes y del
// plan deja paso al contenido (CLS < 0,1) en móvil y en escritorio, con una
// lista corta, con varios viajes y con algunos «Preparando…». La API se
// simula con retraso: lo que se mide es el movimiento de la página, no la
// base de datos.
const LIMITE_CLS = 0.1;
const TAMANOS = [
  { nombre: "móvil", ancho: 360, alto: 640 },
  { nombre: "escritorio", ancho: 1024, alto: 768 },
];

const REGISTRO_CLS = `window.__cls = 0;
new PerformanceObserver((lista) => {
  for (const e of lista.getEntries()) if (!e.hadRecentInput) window.__cls += e.value;
}).observe({ type: "layout-shift", buffered: true });`;

function viajes(n: number) {
  return Array.from({ length: n }, (_, i) => ({
    id: `v${i}`,
    destino: `Destino ${i}`,
    fecha: "2027-05-10",
    fecha_inicio: "2027-05-10",
    fecha_fin: "2027-05-15",
    estado: i === 0 ? "completado" : "en-curso",
    plan_id: i === 0 ? "plan-cls" : null,
  }));
}

const FRANJAS = [
  { id: "manana", etiqueta: "Mañana" },
  { id: "comida", etiqueta: "Comida" },
  { id: "tarde", etiqueta: "Tarde" },
  { id: "noche", etiqueta: "Noche" },
];
const PLAN_LARGO = {
  id: "plan-cls",
  version: 1,
  destino: "Londres",
  personas: 2,
  dias: Array.from({ length: 7 }, (_, d) => ({
    fecha: `2027-03-${String(5 + d).padStart(2, "0")}`,
    franjas: FRANJAS,
    paradas: FRANJAS.map((f, p) => ({
      id: `p-${d}-${p}`,
      franja_id: f.id,
      nombre: `Sitio ${d}-${p}`,
      descripcion: "Una visita tranquila con algo de texto para que la tarjeta ocupe varias líneas.",
      coordenadas: { lat: 51.5 + p * 0.003, lon: -0.12 + d * 0.001 },
      duracion_min: 60,
      prioridad: 50,
      procedencia: { fuente: "propuesto-sin-verificar" },
      categoria: "monumento",
      alternativas: [],
    })),
  })),
  avisos: [],
  recomendaciones: [],
  regenerando: false,
  trabajoId: "",
};

// Espera dos frames tras la carga para que cualquier salto ya esté registrado:
// es el estado de la página, no un sleep.
async function clsFinal(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      new Promise<number>((resolver) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolver((window as unknown as { __cls: number }).__cls))),
      ),
  );
}

for (const t of TAMANOS) {
  test.describe(`CLS del esqueleto, ${t.nombre} ${t.ancho}x${t.alto}`, () => {
    test.use({ viewport: { width: t.ancho, height: t.alto } });

    for (const n of [1, 4]) {
      test(`/viajes con ${n} viaje(s)${n > 1 ? ", varios «Preparando…»" : ""}: CLS < ${LIMITE_CLS} y el pie aparece al cargar`, async ({ page }) => {
        await page.addInitScript(REGISTRO_CLS);
        await page.route("**/api/viajes", async (ruta) => {
          await new Promise((r) => setTimeout(r, 700));
          await ruta.fulfill({ json: { correo: "cls-simulado@example.com", viajes: viajes(n) } });
        });
        await page.goto("/viajes");
        await expect(page.getByTestId("esqueleto-viajes")).toBeVisible();
        await expect(page.locator("footer")).toBeHidden();
        await expect(page.getByRole("heading", { name: "Próximos", exact: true })).toBeVisible();
        await expect(page.locator("footer")).toBeVisible();
        expect(await clsFinal(page)).toBeLessThan(LIMITE_CLS);
      });
    }

    test(`/plan de 7 días: CLS < ${LIMITE_CLS} al cargar y al bajar al mapa`, async ({ page }) => {
      await page.addInitScript(REGISTRO_CLS);
      await page.route("**/tiles.openfreemap.org/**", (ruta) => ruta.abort());
      await page.route("**/api/plan/plan-cls**", async (ruta) => {
        if (ruta.request().url().includes("/reservas")) return ruta.fulfill({ json: [] });
        await new Promise((r) => setTimeout(r, 700));
        await ruta.fulfill({ json: PLAN_LARGO });
      });
      await page.goto("/plan/plan-cls");
      await expect(page.getByTestId("esqueleto-plan")).toBeVisible();
      await expect(page.locator("footer")).toBeHidden();
      await expect(page.getByTestId("esqueleto-plan")).toBeHidden();
      await expect(page.locator("footer")).toBeVisible();
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      expect(await clsFinal(page)).toBeLessThan(LIMITE_CLS);
    });
  });
}
