import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { comprobarAccesibilidad } from "@/app/axe-e2e";
import { leerCodigo } from "@/lib/auth/__tests__/mailpit";
import { clienteDePrueba } from "@/lib/db/clienteDePrueba";
import { capturar } from "@/test-utils/capturas";
import { contenidoPerfil, type IdPerfil } from "@/test-utils/__fixtures__/perfiles-contenido";

// b2 (u07..u09): hora de salida, contador, tope, errores de importación, vacío y
// borrado con deshacer, sobre los perfiles sembrados (datos inventados).
test.use({ viewport: { width: 360, height: 640 } });

const TAMANOS = [
  { ancho: 360, alto: 640 },
  { ancho: 820, alto: 1180 },
  { ancho: 1180, alto: 820 },
];

async function entrar(contexto: BrowserContext, email: string) {
  expect((await contexto.request.post("/api/acceso/solicitar-codigo", { data: { email } })).ok()).toBe(true);
  expect((await contexto.request.post("/api/acceso/verificar-codigo", { data: { email, codigo: await leerCodigo(email) } })).ok()).toBe(true);
}

// Los repositorios de servidor (`server-only`) no se pueden importar desde
// Playwright, así que se siembra con inserciones directas y el contenido de los
// perfiles de prueba, que sí es puro.
async function sembrar(perfil: IdPerfil, email: string, invitado?: string) {
  const supabase = clienteDePrueba("servicio");
  const { data: usuario, error } = await supabase.auth.admin.createUser({ email, email_confirm: true });
  if (error || !usuario.user) throw new Error(`No se pudo crear el usuario de prueba: ${error?.message}`);
  const planId = `plan-b2-${perfil}-${Date.now()}`;
  const falla = (que: string, e: { message: string } | null) => {
    if (e) throw new Error(`No se pudo sembrar ${que}: ${e.message}`);
  };
  falla("el plan", (await supabase.from("planes").insert({ id: planId, destino: "Roma" })).error);
  const franjas = [{ id: "manana", etiqueta: "Mañana", hora_inicio: "09:00", hora_fin: "13:00" }];
  const dias = ["2027-03-06", "2027-03-07"].map((fecha) => ({ fecha, franjas }));
  falla("la versión", (await supabase.from("plan_versiones").insert({ plan_id: planId, version: 1, personas: 2, dias, avisos: [] })).error);
  falla("el trabajo", (await supabase.from("trabajos").insert({ usuario_id: usuario.user.id, tipo: "generacion", criterios: { perfil: "amigos" }, estado: "completado", plan_id: planId })).error);
  const filas = contenidoPerfil(perfil, "2027-03-06").reservas.map(({ ubicacion, ...r }) => ({ plan_id: planId, ...r, lat: ubicacion?.lat ?? null, lon: ubicacion?.lon ?? null }));
  if (filas.length) falla("las reservas", (await supabase.from("reservas").insert(filas)).error);
  if (invitado) {
    falla("el invitado", (await supabase.auth.admin.createUser({ email: invitado, email_confirm: true })).error);
    falla("la invitación", (await supabase.from("miembros_plan").insert({ plan_id: planId, correo: invitado, invitado_por: usuario.user.id })).error);
  }
  return { email, planId };
}

async function abrirReservas(contexto: BrowserContext, email: string, planId: string) {
  await entrar(contexto, email);
  const pagina = await contexto.newPage();
  await pagina.goto(`/plan/${planId}`);
  await pagina.getByText("Reservas", { exact: true }).click();
  return pagina;
}

async function enTodosLosTamanos(pagina: Page, nombre: string) {
  for (const t of TAMANOS) {
    await pagina.setViewportSize({ width: t.ancho, height: t.alto });
    await capturar(pagina, "b2", `${nombre}-${t.ancho}`);
  }
  await pagina.setViewportSize({ width: 360, height: 640 });
}

test("a medias: hora de salida, contador, añadir, borrar y deshacer (b2-ac1, ac2, ac6)", async ({ browser }) => {
  const { email, planId } = await sembrar("a-medias", "ci-test-b2-medias@example.com");
  const contexto = await browser.newContext({ viewport: { width: 360, height: 640 } });
  const borrados: string[] = [];
  contexto.on("request", (r) => {
    if (r.method() === "DELETE" && r.url().includes("/reservas/")) borrados.push(r.url());
  });
  const pagina = await abrirReservas(contexto, email, planId);

  await expect(pagina.getByTestId("reservas-resumen")).toHaveText("5 de 30 · te quedan 25");
  const vuelo = pagina.getByTestId("reserva").filter({ hasText: "MAD → FCO" });
  await expect(vuelo.getByTestId("reserva-hora")).toHaveText("Sale 07:35");
  await expect(vuelo).toContainText("Vuelo de ida · MAD → FCO · llega 10:05");
  await expect(vuelo.locator("svg.lucide-plane")).toHaveAttribute("aria-hidden", "true");
  await expect(pagina.getByTestId("reserva").filter({ hasText: "Florencia" }).locator("svg.lucide-train-front")).toHaveCount(1);
  await expect(pagina.getByTestId("reserva").filter({ hasText: "Trastevere" }).locator("svg.lucide-bed-double")).toHaveCount(1);
  await expect(pagina.getByTestId("reserva").filter({ hasText: "Coliseo" }).locator("svg.lucide-ticket")).toHaveCount(1);
  await expect(pagina.getByRole("heading", { level: 3, name: "Sáb 6 de marzo" })).toBeVisible();

  // Con el resumen arriba del todo, «Añadir reserva» cabe en el viewport sin más scroll.
  await pagina.getByTestId("reservas-resumen").evaluate((el) => el.scrollIntoView({ block: "start" }));
  const caja = await pagina.getByRole("button", { name: "Añadir reserva" }).boundingBox();
  expect(caja && caja.y + caja.height).toBeLessThanOrEqual(640);
  await expect(pagina.getByRole("button", { name: "Importar desde archivo" })).toBeVisible();
  await comprobarAccesibilidad(pagina);
  await enTodosLosTamanos(pagina, "a-medias");

  await pagina.getByRole("button", { name: "Añadir reserva" }).click();
  await pagina.getByLabel("Tipo de reserva").selectOption("tren");
  await pagina.getByLabel("Trayecto").selectOption("ida");
  await pagina.getByLabel("Origen").fill("Roma");
  await pagina.getByLabel("Destino").fill("Nápoles");
  await pagina.getByLabel("Día de salida").fill("2027-03-07");
  await pagina.getByLabel("Hora de salida").fill("09:00");
  await pagina.getByLabel("Día de llegada").fill("2027-03-07");
  await pagina.getByLabel("Hora de llegada").fill("10:10");
  const [alta] = await Promise.all([pagina.waitForResponse((r) => r.url().includes("/reservas") && r.request().method() === "POST"), pagina.getByRole("button", { name: "Guardar" }).click()]);
  expect(alta.status()).toBe(201);
  await expect(pagina.getByTestId("reservas-resumen")).toHaveText("6 de 30 · te quedan 24");
  await pagina.reload();
  await pagina.getByText("Reservas", { exact: true }).click();
  await expect(pagina.getByTestId("reservas-resumen")).toHaveText("6 de 30 · te quedan 24");

  // Borrar y deshacer: no sale ningún DELETE y el contador se recupera.
  const tren = pagina.getByTestId("reserva").filter({ hasText: "Nápoles" });
  await tren.getByRole("button", { name: "Borrar" }).click();
  await expect(tren).toHaveCount(0);
  await expect(pagina.getByTestId("aviso-deshacer")).toContainText("Has borrado tren Roma → Nápoles");
  await enTodosLosTamanos(pagina, "borrado-aviso");
  await pagina.getByRole("button", { name: "Deshacer" }).click();
  await expect(tren).toHaveCount(1);
  await expect(pagina.getByTestId("reservas-resumen")).toHaveText("6 de 30 · te quedan 24");
  expect(borrados).toHaveLength(0);

  // Cerrar el aviso con ✕ envía exactamente un DELETE.
  await tren.getByRole("button", { name: "Borrar" }).click();
  await Promise.all([pagina.waitForResponse((r) => r.request().method() === "DELETE"), pagina.getByRole("button", { name: "Cerrar aviso" }).click()]);
  expect(borrados).toHaveLength(1);
  await pagina.reload();
  await pagina.getByText("Reservas", { exact: true }).click();
  await expect(pagina.getByTestId("reservas-resumen")).toHaveText("5 de 30 · te quedan 25");
  await contexto.close();
});

test("largo: con 30 reservas, aviso ámbar sin botones y al borrar una vuelven (b2-ac3)", async ({ browser }) => {
  const { email, planId } = await sembrar("largo", "ci-test-b2-largo@example.com");
  const contexto = await browser.newContext({ viewport: { width: 360, height: 640 } });
  let altas = 0;
  contexto.on("request", (r) => {
    if (r.method() === "POST" && r.url().includes("/reservas")) altas++;
  });
  const pagina = await abrirReservas(contexto, email, planId);
  await expect(pagina.getByTestId("reservas-resumen")).toHaveText("30 de 30 · no te quedan");
  await expect(pagina.getByTestId("reservas-tope")).toHaveText("Has llegado a 30 reservas. Es el máximo por viaje. Borra una que ya no necesites para añadir otra.");
  await expect(pagina.getByRole("button", { name: "Añadir reserva" })).toHaveCount(0);
  await expect(pagina.getByRole("button", { name: "Importar desde archivo" })).toHaveCount(0);
  await pagina.getByTestId("reservas-resumen").evaluate((el) => el.scrollIntoView({ block: "start" }));
  await expect(pagina.getByTestId("reservas-tope")).toBeInViewport();
  await comprobarAccesibilidad(pagina);
  await enTodosLosTamanos(pagina, "tope");
  await pagina.setViewportSize({ width: 1024, height: 768 });
  await capturar(pagina, "b2", "tope-1024");
  await pagina.getByTestId("reserva").first().getByRole("button", { name: "Borrar" }).click();
  await expect(pagina.getByRole("button", { name: "Añadir reserva" })).toBeVisible();
  expect(altas).toBe(0);
  await contexto.close();
});

test("vacío: estado vacío con su siguiente paso (b2-ac5)", async ({ browser }) => {
  const { email, planId } = await sembrar("vacio", "ci-test-b2-vacio@example.com");
  const contexto = await browser.newContext({ viewport: { width: 360, height: 640 } });
  const pagina = await abrirReservas(contexto, email, planId);
  await expect(pagina.getByTestId("reservas-resumen")).toHaveText("0 de 30 · te quedan 30");
  await expect(pagina.getByTestId("reservas-vacio")).toContainText("Vuelos, trenes, hotel y entradas con hora; salen fijas en su día");
  await expect(pagina.getByRole("button", { name: "Añadir reserva" })).toBeVisible();
  await expect(pagina.getByRole("button", { name: "Importar desde archivo" })).toBeVisible();
  await expect(pagina.getByText(/En iPhone, guárdalo antes en Archivos/)).toBeVisible();
  await comprobarAccesibilidad(pagina);
  await enTodosLosTamanos(pagina, "vacio");

  // b2-ac4: cada fallo de importación, un único alert junto al botón y sin POST.
  let altas = 0;
  contexto.on("request", (r) => {
    if (r.method() === "POST" && r.url().includes("/reservas")) altas++;
  });
  const evento = (i: number) => `BEGIN:VEVENT\r\nUID:e${i}@prueba\r\nDTSTART:20270306T090000Z\r\nSUMMARY:Evento ${i}\r\nEND:VEVENT\r\n`;
  const ics = (n: number) => Buffer.from(`BEGIN:VCALENDAR\r\nVERSION:2.0\r\n${Array.from({ length: n }, (_, i) => evento(i)).join("")}END:VCALENDAR\r\n`);
  const ficheros = [
    { nombre: "reserva.ics", buffer: Buffer.from("%PDF-1.4 no soy un calendario"), mime: "text/calendar", texto: /no es un calendario/ },
    { nombre: "grande.ics", buffer: Buffer.alloc(300 * 1024, "A"), mime: "text/calendar", texto: /demasiado grande/ },
    { nombre: "vacio.ics", buffer: ics(0), mime: "text/calendar", texto: /no trae ninguna reserva/ },
    { nombre: "muchos.ics", buffer: ics(25), mime: "text/calendar", texto: /más de 20 eventos/ },
  ];
  for (const f of ficheros) {
    await pagina.getByTestId("importar-archivo").setInputFiles({ name: f.nombre, mimeType: f.mime, buffer: f.buffer });
    const alerta = pagina.getByTestId("importar-error");
    await expect(alerta).toBeVisible();
    await expect(alerta).toHaveText(f.texto);
    expect(((await alerta.textContent()) ?? "").length).toBeLessThanOrEqual(140);
    // El anunciador de rutas de Next trae un alert vacío: solo cuentan los que tienen texto.
    await expect(pagina.getByRole("alert").filter({ hasText: /\S/ })).toHaveCount(1);
    await capturar(pagina, "b2", `importar-${f.nombre.replace(".ics", "")}`);
  }
  expect(altas).toBe(0);
  await contexto.close();
});

test("invitado: no ve contador, localizador ni botones, y la API de reservas le da 404 (b2-ac7)", async ({ browser }) => {
  const correoInvitado = "ci-test-b2-invitado@example.com";
  const { planId } = await sembrar("largo", "ci-test-b2-duenyo-largo@example.com", correoInvitado);
  const contexto = await browser.newContext({ viewport: { width: 360, height: 640 } });
  await entrar(contexto, correoInvitado);
  const pagina = await contexto.newPage();
  await pagina.goto(`/plan/${planId}`);
  await expect(pagina.getByText("Reservas", { exact: true })).toHaveCount(0);
  const html = await pagina.content();
  expect(html).not.toContain("de 30");
  expect(html).not.toContain("PRUEBA1");
  await expect(pagina.getByRole("button", { name: "Añadir reserva" })).toHaveCount(0);
  expect((await contexto.request.get(`/api/plan/${planId}/reservas`)).status()).toBe(404);
  await contexto.close();
});
