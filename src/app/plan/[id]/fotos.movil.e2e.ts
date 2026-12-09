import { expect, test } from "@playwright/test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { leerCodigo } from "@/lib/auth/__tests__/mailpit";
import { clienteDePrueba } from "@/lib/db/clienteDePrueba";
import { franjasComoArray } from "@/lib/plan/config-franjas";
import { capturar } from "@/test-utils/capturas";

// fot-ac2/fot-ac3: viewport móvil real declarado por el diseño.
test.use({ viewport: { width: 393, height: 851 } });

const EMAIL = "ci-test-fotos@example.com";
const DESTINO = "Madrid";
const RESUELTO_EN = new Date("2026-10-03").toISOString();

const FOTO_SEMBRADA = {
  url: "https://upload.wikimedia.org/wikipedia/commons/thumb/6/68/Foto-sembrada.jpg/640px-Foto-sembrada.jpg",
  fichero: "Foto-sembrada.jpg",
  autor: "Autora De Prueba",
  licencia: "CC BY-SA 4.0",
  licencia_url: "https://creativecommons.org/licenses/by-sa/4.0",
  pagina_url: "https://commons.wikimedia.org/wiki/File:Foto-sembrada.jpg",
  fuente: "commons" as const,
};

interface ParadaSembrada {
  id: string;
  nombre: string;
  descripcion: string;
  categoria: string;
  foto: typeof FOTO_SEMBRADA | null;
}

const PARADAS: ParadaSembrada[] = [
  { id: "p-con-foto", nombre: "Museo del Prado", descripcion: "Pinacoteca.", categoria: "museo", foto: FOTO_SEMBRADA },
  { id: "p-sin-foto", nombre: "Mercado de San Miguel", descripcion: "Mercado gastronómico.", categoria: "comida", foto: null },
];

// Siembra directa con la clave de servicio, sin pasar por guardarPlan
// (server-only): mismo motivo ya documentado en plan-timeline.movil.e2e.ts.
async function sembrarPlanConFotos(supabase: SupabaseClient, planId: string) {
  const { error: errorPlan } = await supabase.from("planes").insert({ id: planId, destino: DESTINO });
  if (errorPlan) throw new Error(`No se pudo sembrar el plan: ${errorPlan.message}`);

  const franjas = franjasComoArray(DESTINO);
  const { data: version, error: errorVersion } = await supabase
    .from("plan_versiones")
    .insert({ plan_id: planId, version: 1, personas: 2, dias: [{ fecha: "2026-11-07", franjas }], avisos: [] })
    .select("id")
    .single();
  if (errorVersion || !version) throw new Error(`No se pudo sembrar la versión del plan: ${errorVersion?.message}`);

  for (const parada of PARADAS) {
    const { data: procedencia, error: errorProcedencia } = await supabase
      .from("procedencias")
      .insert({ fuente: "propuesto-sin-verificar" })
      .select("id")
      .single();
    if (errorProcedencia || !procedencia) throw new Error(`No se pudo sembrar la procedencia: ${errorProcedencia?.message}`);

    const { error: errorParada } = await supabase.from("paradas").insert({
      id_externo: parada.id,
      plan_version_id: version.id,
      dia_index: 0,
      franja_id: "manana",
      nombre: parada.nombre,
      descripcion: parada.descripcion,
      lat: 40.41,
      lon: -3.69,
      duracion_min: 90,
      prioridad: 60,
      procedencia_id: procedencia.id,
      categoria: parada.categoria,
      lugar: { fuente: "osm", id: "osm:relation/1", url: "https://www.openstreetmap.org/relation/1", nombre_fuente: parada.nombre, etiquetas: {}, resuelto_en: RESUELTO_EN },
      resolucion: { estado: "resuelta", intentado_en: RESUELTO_EN },
      foto: parada.foto,
      foto_intentada_en: RESUELTO_EN,
    });
    if (errorParada) throw new Error(`No se pudo sembrar la parada '${parada.id}': ${errorParada.message}`);
  }
}

test("una tarjeta con foto muestra la imagen y su atribución; sin foto, un marcador de posición digno (fot-ac2, fot-ac3)", async ({
  browser,
}) => {
  const supabase = clienteDePrueba("servicio");
  const { data: usuario, error } = await supabase.auth.admin.createUser({ email: EMAIL, email_confirm: true });
  if (error || !usuario.user) throw new Error(`No se pudo crear el usuario de prueba: ${error?.message}`);

  const planId = `plan-fotos-${Date.now()}`;
  await sembrarPlanConFotos(supabase, planId);

  const { error: errorTrabajo } = await supabase
    .from("trabajos")
    .insert({ usuario_id: usuario.user.id, tipo: "generacion", criterios: {}, estado: "completado", plan_id: planId });
  if (errorTrabajo) throw new Error(`No se pudo sembrar el trabajo de prueba: ${errorTrabajo.message}`);

  const contexto = await browser.newContext({ viewport: { width: 393, height: 851 } });
  // Con la foto de verdad sin cargar, la tarjeta pasaría a mostrar el hueco
  // (fsd-ac1) y esta comprobación de imagen y atribución no tendría de dónde
  // colgarse: se sirve un PNG de 1x1 con CORS, como lo hace Commons.
  await contexto.route(/upload\.wikimedia\.org/, (ruta) =>
    ruta.fulfill({
      status: 200,
      contentType: "image/png",
      headers: { "access-control-allow-origin": "*" },
      body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64"),
    }),
  );
  const pagina = await contexto.newPage();

  const respuestaSolicitud = await contexto.request.post("/api/acceso/solicitar-codigo", { data: { email: EMAIL } });
  expect(respuestaSolicitud.ok()).toBe(true);
  const codigo = await leerCodigo(EMAIL);
  const respuestaVerificar = await contexto.request.post("/api/acceso/verificar-codigo", { data: { email: EMAIL, codigo } });
  expect(respuestaVerificar.ok()).toBe(true);

  await pagina.goto(`/plan/${planId}?dia=1`);
  await expect(pagina.getByRole("heading", { name: DESTINO, exact: true })).toBeVisible();

  // (a) la parada con foto: img con los atributos exactos y atribución visible.
  const tarjetaConFoto = pagina.locator(".tarjeta-parada", { hasText: "Museo del Prado" });
  const img = tarjetaConFoto.locator("img");
  await expect(img).toHaveAttribute("src", FOTO_SEMBRADA.url);
  await expect(img).toHaveAttribute("alt", "Museo del Prado");
  // b9-ac3: es la primera foto del día (candidata a LCP): sin diferir, con
  // prioridad alta y con su tamaño declarado para no mover la lista al llegar.
  await expect(img).toHaveAttribute("loading", "eager");
  await expect(img).toHaveAttribute("fetchpriority", "high");
  await expect(img).toHaveAttribute("width", "88");
  await expect(img).toHaveAttribute("height", "88");

  const atribucion = tarjetaConFoto.locator(".atribucion-foto");
  await expect(atribucion).toBeVisible();
  await expect(atribucion).toContainText(FOTO_SEMBRADA.autor);
  await expect(atribucion).toContainText(FOTO_SEMBRADA.licencia);
  const box = await atribucion.boundingBox();
  expect(box?.height).toBeGreaterThan(0);

  const enlaces = atribucion.locator("a");
  await expect(enlaces.nth(0)).toHaveAttribute("href", FOTO_SEMBRADA.pagina_url);
  await expect(enlaces.nth(1)).toHaveAttribute("href", FOTO_SEMBRADA.licencia_url);

  // (b) la parada sin foto: marcador de posición digno, sin imagen rota.
  const tarjetaSinFoto = pagina.locator(".tarjeta-parada", { hasText: "Mercado de San Miguel" });
  await expect(tarjetaSinFoto.locator(".foto-ausente")).toBeVisible();
  await expect(tarjetaSinFoto.getByText("Sin foto")).toBeVisible();
  await expect(tarjetaSinFoto.locator("img")).toHaveCount(0);

  // fot-ac5: capturas claro/oscuro para el juicio visual del gatekeeper
  // -una tarjeta con foto, otra sin-.
  await pagina.emulateMedia({ colorScheme: "light" });
  await pagina.screenshot({ path: "artefactos/capturas/plan-fotos-claro.png" });
  await pagina.emulateMedia({ colorScheme: "dark" });
  await pagina.screenshot({ path: "artefactos/capturas/plan-fotos-oscuro.png" });

  await contexto.close();
});

// fsd-ac1: cobertura sin datos. navigator.onLine sigue en true y Commons no
// responde: la foto que nunca se vio es un hueco con texto, no un icono roto.
test("con cobertura pero sin datos, la foto que nunca se vio es un hueco con texto y sin atribución (fsd-ac1)", async ({ browser }) => {
  const supabase = clienteDePrueba("servicio");
  const correo = "ci-test-fotos-liefi@example.com";
  const { data: usuario, error } = await supabase.auth.admin.createUser({ email: correo, email_confirm: true });
  if (error || !usuario.user) throw new Error(`No se pudo crear el usuario de prueba: ${error?.message}`);
  const planId = `plan-fotos-liefi-${Date.now()}`;
  await sembrarPlanConFotos(supabase, planId);
  const { error: errorTrabajo } = await supabase
    .from("trabajos")
    .insert({ usuario_id: usuario.user.id, tipo: "generacion", criterios: {}, estado: "completado", plan_id: planId });
  if (errorTrabajo) throw new Error(`No se pudo sembrar el trabajo de prueba: ${errorTrabajo.message}`);

  const contexto = await browser.newContext({ viewport: { width: 360, height: 640 } });
  await contexto.route(/upload\.wikimedia\.org/, (ruta) => ruta.abort("internetdisconnected"));
  const pagina = await contexto.newPage();
  const solicitud = await contexto.request.post("/api/acceso/solicitar-codigo", { data: { email: correo } });
  expect(solicitud.ok()).toBe(true);
  const codigo = await leerCodigo(correo);
  const verificacion = await contexto.request.post("/api/acceso/verificar-codigo", { data: { email: correo, codigo } });
  expect(verificacion.ok()).toBe(true);

  await pagina.goto(`/plan/${planId}?dia=1`);
  const tarjeta = pagina.locator(".tarjeta-parada", { hasText: "Museo del Prado" });
  const hueco = tarjeta.locator("[data-foto-estado=no-disponible]");
  await expect(hueco).toContainText("Foto no disponible sin conexión");
  await expect(hueco).toHaveAttribute("role", "img");
  await expect(tarjeta.locator("img")).toHaveCount(0);
  await expect(tarjeta.locator(".atribucion-foto")).toHaveCount(0);
  expect(await pagina.evaluate(() => navigator.onLine)).toBe(true);
  await capturar(pagina, "fotos-sin-datos", "hueco-liefi");

  await contexto.close();
});
