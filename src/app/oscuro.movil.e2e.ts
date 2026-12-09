import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { comprobarAccesibilidad } from "@/app/axe-e2e";
import { leerCodigo } from "@/lib/auth/__tests__/mailpit";
import { clienteDePrueba } from "@/lib/db/clienteDePrueba";
import { capturar } from "@/test-utils/capturas";
import { contenidoPerfil } from "@/test-utils/__fixtures__/perfiles-contenido";
import { ratio } from "../../scripts/lib/contraste";

// b4: modo oscuro coherente, marcadores y atribución del mapa, movimiento
// reducido y meta de tema. Solo datos inventados de los perfiles de prueba.
test.use({ viewport: { width: 360, height: 640 } });

// Compone un color con alfa sobre un fondo opaco: el control de MapLibre usa blancos y negros translúcidos.
const componer = (fg: string, bg: number[]) => {
  const [r, g, b, a = "1"] = fg.match(/[\d.]+/g)!;
  const al = Number(a);
  return [r, g, b].map((x, i) => Math.round(Number(x) * al + bg[i] * (1 - al)));
};
const hexDe = (n: number[]) => `#${n.map((x) => x.toString(16).padStart(2, "0")).join("")}`;
// El minificador del build acorta #ffffff a #fff: se normaliza antes de comparar.
const largo = (h: string) => (/^#[0-9a-f]{3}$/i.test(h) ? `#${[...h.slice(1)].map((x) => x + x).join("")}` : h.toLowerCase());
const hex = (rgb: string) => {
  const n = rgb.match(/\d+(\.\d+)?/g)!.slice(0, 3).map((x) => Math.round(Number(x)));
  return `#${n.map((x) => x.toString(16).padStart(2, "0")).join("")}`;
};

test("b4-ac3: color-scheme light dark y dos theme-color con su media", async ({ page }) => {
  await page.goto("/criterios");
  const metas = await page.locator('meta[name="theme-color"]').evaluateAll((els) => els.map((e) => [e.getAttribute("media"), e.getAttribute("content")]));
  expect(metas).toEqual([
    ["(prefers-color-scheme: light)", "#ffffff"],
    ["(prefers-color-scheme: dark)", "#0a0a0a"],
  ]);
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe("light dark");
});

test("b4-ac6: con movimiento reducido ninguna transición dura más de 0 s", async ({ browser }) => {
  const contexto = await browser.newContext({ reducedMotion: "reduce", viewport: { width: 360, height: 640 } });
  const page = await contexto.newPage();
  await page.goto("/criterios");
  await page.getByRole("heading", { level: 1 }).waitFor();
  const duraciones = await page.evaluate(() =>
    [...document.querySelectorAll("*")].map((e) => getComputedStyle(e)).flatMap((s) => [s.transitionDuration, s.animationDuration]),
  );
  expect(new Set(duraciones.flatMap((d) => d.split(",").map((x) => x.trim())))).toEqual(new Set(["0s"]));
  await contexto.close();
});


async function entrar(contexto: BrowserContext, email: string) {
  expect((await contexto.request.post("/api/acceso/solicitar-codigo", { data: { email } })).ok()).toBe(true);
  expect((await contexto.request.post("/api/acceso/verificar-codigo", { data: { email, codigo: await leerCodigo(email) } })).ok()).toBe(true);
}

// Plan de dos paradas con coordenadas y las reservas del perfil «largo», sembrado
// con inserciones directas porque los repositorios de servidor no se importan aquí.
async function sembrarPlan(email: string) {
  const supabase = clienteDePrueba("servicio");
  const { data: usuario, error } = await supabase.auth.admin.createUser({ email, email_confirm: true });
  if (error || !usuario.user) throw new Error(`No se pudo crear el usuario de prueba: ${error?.message}`);
  const planId = `plan-b4-${email.slice(11, 16)}-${Date.now()}`;
  const falla = (que: string, e: { message: string } | null) => {
    if (e) throw new Error(`No se pudo sembrar ${que}: ${e.message}`);
  };
  falla("el plan", (await supabase.from("planes").insert({ id: planId, destino: "Roma" })).error);
  const franjas = [{ id: "manana", etiqueta: "Mañana", hora_inicio: "09:00", hora_fin: "13:00" }];
  const { data: version, error: errV } = await supabase
    .from("plan_versiones")
    .insert({ plan_id: planId, version: 1, personas: 2, dias: [{ fecha: "2027-03-06", franjas }], avisos: [] })
    .select("id")
    .single();
  if (errV || !version) throw new Error(`No se pudo sembrar la versión: ${errV?.message}`);
  const sitios = [
    { id: "b4-a", nombre: "Sitio inventado uno", lat: 41.8902, lon: 12.4922 },
    { id: "b4-b", nombre: "Sitio inventado dos", lat: 41.9028, lon: 12.4964 },
  ];
  for (const [i, s] of sitios.entries()) {
    const { data: proc, error: errP } = await supabase.from("procedencias").insert({ fuente: "propuesto-sin-verificar" }).select("id").single();
    if (errP || !proc) throw new Error(`No se pudo sembrar la procedencia: ${errP?.message}`);
    falla(
      "la parada",
      (
        await supabase.from("paradas").insert({
          id_externo: s.id, plan_version_id: version.id, dia_index: 0, franja_id: "manana", nombre: s.nombre, descripcion: "Descripción de prueba",
          lat: s.lat, lon: s.lon, duracion_min: 60 + i, prioridad: 50, procedencia_id: proc.id,
          lugar: { fuente: "osm", id: `osm:relation/${i + 1}`, url: "https://www.openstreetmap.org/relation/1", nombre_fuente: s.nombre, etiquetas: {}, resuelto_en: new Date("2026-10-03").toISOString() },
          resolucion: { estado: "resuelta", intentado_en: new Date("2026-10-03").toISOString() },
        })
      ).error,
    );
  }
  falla("el trabajo", (await supabase.from("trabajos").insert({ usuario_id: usuario.user.id, tipo: "generacion", criterios: {}, estado: "completado", plan_id: planId })).error);
  const filas = contenidoPerfil("largo", "2027-03-06").reservas.map(({ ubicacion, ...r }) => ({ plan_id: planId, ...r, lat: ubicacion?.lat ?? null, lon: ubicacion?.lon ?? null }));
  falla("las reservas", (await supabase.from("reservas").insert(filas)).error);
  return planId;
}

async function abrirPlan(contexto: BrowserContext, planId: string): Promise<Page> {
  const page = await contexto.newPage();
  await page.goto(`/plan/${planId}?dia=1`);
  await page.locator(".contenedor-mapa-dia").scrollIntoViewIfNeeded();
  await expect(page.locator(".marcador-parada")).toHaveCount(2, { timeout: 20_000 });
  await page.locator(".contenedor-mapa-dia").scrollIntoViewIfNeeded();
  await expect(page.locator("canvas.maplibregl-canvas")).toBeVisible();
  return page;
}

for (const esquema of ["light", "dark"] as const) {
  test(`b4-ac2, ac5: plan «largo» en ${esquema} (axe, marcadores y atribución)`, async ({ browser }) => {
    const email = `ci-test-b4-${esquema}@example.com`;
    const planId = await sembrarPlan(email);
    const contexto = await browser.newContext({ viewport: { width: 360, height: 640 }, colorScheme: esquema });
    await entrar(contexto, email);
    const page = await abrirPlan(contexto, planId);
    await page.getByText("Reservas", { exact: true }).click();
    await page.mouse.move(-1, -1);

    // b4-ac5: relleno --foco, número --texto-sobre-foco y borde de 2 px --background.
    await page.locator(".contenedor-mapa-dia").scrollIntoViewIfNeeded();
    const marcador = page.locator('.marcador-parada[data-orden="1"]');
    const estilo = await marcador.evaluate((e) => {
      const s = getComputedStyle(e);
      const raiz = getComputedStyle(document.documentElement);
      return { fondo: s.backgroundColor, color: s.color, borde: s.borderTopWidth, colorBorde: s.borderTopColor, foco: raiz.getPropertyValue("--foco").trim(), sobreFoco: raiz.getPropertyValue("--texto-sobre-foco").trim(), background: raiz.getPropertyValue("--background").trim() };
    });
    expect(hex(estilo.fondo)).toBe(largo(estilo.foco));
    expect(hex(estilo.color)).toBe(largo(estilo.sobreFoco));
    expect(estilo.borde).toBe("2px");
    expect(hex(estilo.colorBorde)).toBe(largo(estilo.background));
    expect(ratio(hex(estilo.color), hex(estilo.fondo))).toBeGreaterThanOrEqual(4.5);

    // La atribución va dentro del control de MapLibre, con su fondo claro y texto oscuro en los dos esquemas.
    const atrib = page.locator(".contenedor-mapa-dia .maplibregl-ctrl-attrib");
    await expect(atrib).toContainText("OpenFreeMap");
    await expect(atrib).toContainText("OpenStreetMap");
    const { fondo, texto } = await atrib.evaluate((e) => {
      const s = getComputedStyle(e);
      const t = getComputedStyle(e.querySelector("a") ?? e);
      return { fondo: s.backgroundColor, texto: t.color };
    });
    // El fondo del control es un blanco translúcido: se compone sobre la tesela clara (#f2efe9).
    const bgControl = componer(fondo, [242, 239, 233]);
    expect(ratio(hexDe(componer(texto, bgControl)), hexDe(bgControl))).toBeGreaterThanOrEqual(4.5);
    // Las dos cajas se miden juntas y se reintentan: MapLibre reajusta el contenedor al cargar y una
    // medida a mitad de ese reajuste compara coordenadas de dos layouts distintos.
    await page.locator(".contenedor-mapa-dia").scrollIntoViewIfNeeded();
    await expect
      .poll(async () => {
        const a = (await atrib.boundingBox())!;
        const m = (await page.locator(".contenedor-mapa-dia").boundingBox())!;
        return a.x + a.width > m.x + m.width - 8 && a.y + a.height > m.y + m.height - 8;
      })
      .toBe(true);

    // Marcador frente a la tesela: el borde o el relleno llega a 3:1 (WCAG 1.4.11).
    await page.locator(".contenedor-mapa-dia").scrollIntoViewIfNeeded();
    const caja = (await marcador.boundingBox())!;
    const { PNG } = await import("pngjs");
    const muestra = async () => {
      const png = await page.screenshot({ clip: { x: Math.max(0, caja.x - 4), y: caja.y + caja.height / 2, width: 1, height: 1 } });
      const px = PNG.sync.read(png).data;
      return hex(`rgb(${px[0]}, ${px[1]}, ${px[2]})`);
    };
    // Las teselas llegan después del DOM: se espera sondeando el píxel, no con una pausa fija.
    await expect
      .poll(async () => {
        const tesela = await muestra();
        return Math.max(ratio(hex(estilo.colorBorde), tesela), ratio(hex(estilo.fondo), tesela));
      }, { timeout: 20_000 })
      .toBeGreaterThanOrEqual(3);

    await capturar(page, "b4", `plan-${esquema}-360`);
    // El interior de gmp-place-details es de Google y no se puede corregir.
    await comprobarAccesibilidad(page, ["gmp-place-details"], { esquema });
    await contexto.close();
  });
}
