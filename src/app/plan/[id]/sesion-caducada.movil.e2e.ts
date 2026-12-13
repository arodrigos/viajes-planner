import { expect, test, type Page } from "@playwright/test";
import { leerCodigo } from "@/lib/auth/__tests__/mailpit";
import { clienteDePrueba } from "@/lib/db/clienteDePrueba";
import { capturar } from "@/test-utils/capturas";

// cli-ac3 y cli-ac4: con la sesión caducada el plan se ve desde la copia
// guardada (o un aviso sin ella), y un día guardado fuera de rango no rompe.
test.use({ viewport: { width: 360, height: 640 }, serviceWorkers: "allow" });
test.setTimeout(120_000);

const TAMANOS = [
  { ancho: 360, alto: 640 },
  { ancho: 820, alto: 1180 },
  { ancho: 1180, alto: 820 },
];

async function enTodosLosTamanos(pagina: Page, nombre: string) {
  for (const t of TAMANOS) {
    await pagina.setViewportSize({ width: t.ancho, height: t.alto });
    await pagina.mouse.move(-1, -1);
    await capturar(pagina, "b8-sesion-caducada", `${nombre}-${t.ancho}x${t.alto}`);
  }
  await pagina.setViewportSize({ width: 360, height: 640 });
}

async function sembrar(email: string) {
  const supabase = clienteDePrueba();
  const { data: usuario, error } = await supabase.auth.admin.createUser({ email, email_confirm: true });
  if (error || !usuario.user) throw new Error(`No se pudo crear el usuario de prueba: ${error?.message}`);
  const planId = `plan-b8s-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  const { error: e1 } = await supabase.from("planes").insert({ id: planId, destino: "Roma" });
  if (e1) throw new Error(`No se pudo sembrar el plan: ${e1.message}`);
  const franjas = [{ id: "manana", etiqueta: "Mañana", hora_inicio: "09:00", hora_fin: "13:00" }];
  const dias = Array.from({ length: 3 }, (_, i) => ({ fecha: `2027-07-0${3 + i}`, franjas }));
  const { error: e2 } = await supabase.from("plan_versiones").insert({ plan_id: planId, version: 1, personas: 2, dias, avisos: [] });
  if (e2) throw new Error(`No se pudo sembrar la versión: ${e2.message}`);
  const criterios = { perfil: "familiar", personas: [{ edad: 30 }, { edad: 31 }], fechas: { modo: "fechas", inicio: "2027-07-03", fin: "2027-07-05" }, dias: 3 };
  const { error: e3 } = await supabase.from("trabajos").insert({ usuario_id: usuario.user.id, tipo: "generacion", criterios, estado: "completado", plan_id: planId });
  if (e3) throw new Error(`No se pudo sembrar el trabajo de prueba: ${e3.message}`);
  return planId;
}

test("con la sesión caducada y copia guardada, el plan se ve con aviso y enlace; un día fuera de rango no rompe (cli-ac3, cli-ac4)", async ({ browser }) => {
  const email = "ci-test-b8-sesion@example.com";
  const planId = await sembrar(email);
  const contexto = await browser.newContext({ serviceWorkers: "allow" });
  expect((await contexto.request.post("/api/acceso/solicitar-codigo", { data: { email } })).ok()).toBe(true);
  expect((await contexto.request.post("/api/acceso/verificar-codigo", { data: { email, codigo: await leerCodigo(email) } })).ok()).toBe(true);
  const pagina = await contexto.newPage();
  const errores: string[] = [];
  pagina.on("pageerror", (e) => errores.push(e.message));
  await pagina.goto(`/plan/${planId}`);
  await expect(pagina.getByRole("heading", { level: 1 })).toBeVisible();
  await pagina.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) await new Promise<void>((r) => navigator.serviceWorker.addEventListener("controllerchange", () => r(), { once: true }));
  });
  // Una segunda lectura deja la copia en la caché del plan.
  await pagina.reload();
  await expect(pagina.getByRole("heading", { level: 1 })).toBeVisible();

  // Sin cookie el servidor contesta 401 de verdad (un route no ve lo que pide el service worker).
  await contexto.clearCookies();
  await pagina.goto(`/plan/${planId}?dia=999`);
  const aviso = pagina.getByTestId("aviso-sesion");
  await expect(aviso).toContainText("Tu sesión ha caducado");
  await expect(aviso).toContainText(/Estás viendo la copia guardada del \d{1,2} de \p{L}+\./u);
  await expect(aviso.getByRole("link", { name: "Entrar de nuevo" })).toBeVisible();
  await expect(pagina.getByRole("heading", { level: 1 })).toBeVisible();
  // cli-ac3: entero en el viewport y entre la cabecera y el carril de días.
  const caja = await aviso.boundingBox();
  const cabecera = await pagina.locator("header.cabecera-plan").boundingBox();
  const carril = await pagina.getByRole("navigation", { name: "Días del viaje" }).boundingBox();
  if (!caja || !cabecera || !carril) throw new Error("falta la caja de la cabecera, el aviso o el carril");
  expect(caja.y).toBeGreaterThanOrEqual(cabecera.y + cabecera.height - 1);
  expect(caja.y + caja.height).toBeLessThanOrEqual(carril.y + 1);
  expect(caja.y + caja.height).toBeLessThanOrEqual(640);
  expect(caja.x).toBeGreaterThanOrEqual(0);
  expect(caja.x + caja.width).toBeLessThanOrEqual(360);
  expect(errores).toEqual([]);
  await enTodosLosTamanos(pagina, "con-copia");
  await contexto.close();
});

test("con la sesión caducada y sin copia, aviso claro y el enlace para entrar de nuevo (cli-ac4)", async ({ browser }) => {
  const contexto = await browser.newContext({ serviceWorkers: "allow" });
  const pagina = await contexto.newPage();
  await pagina.goto("/plan/plan-sin-copia");
  const aviso = pagina.getByTestId("aviso-sesion");
  await expect(aviso).toContainText("Tu sesión ha caducado.");
  await expect(aviso.getByRole("link", { name: "Entrar de nuevo" })).toBeVisible();
  await expect(pagina.getByText("No hemos podido cargar el plan")).toHaveCount(0);
  await enTodosLosTamanos(pagina, "sin-copia");
  await contexto.close();
});
