import { test } from "@playwright/test";
import { comprobarAccesibilidad } from "@/app/axe-e2e";

test.use({ viewport: { width: 390, height: 844 } });

// txt-ac3: portada, criterios y progreso no necesitan sesión para pintarse;
// la de progreso recibe su estado de una respuesta interceptada.
test("portada: sin violaciones serious ni critical (txt-ac3)", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("heading", { level: 1 }).waitFor();
  await comprobarAccesibilidad(page);
});

test("criterios: sin violaciones serious ni critical (txt-ac3)", async ({ page }) => {
  await page.goto("/criterios");
  await page.getByRole("heading", { level: 1, name: "Cuéntanos tu viaje" }).waitFor();
  await comprobarAccesibilidad(page);
});

test("progreso: sin violaciones serious ni critical en curso y completado (txt-ac3)", async ({ page }) => {
  let estado: object = {
    id: "trabajo-axe",
    estado: "en-curso",
    etapa: "pensando",
    porcentaje: 40,
    motivo: null,
    reintento_no_antes_de: null,
    plan_id: null,
  };
  await page.route("**/api/trabajos/*", (route) => route.fulfill({ json: estado }));
  await page.goto("/trabajos/trabajo-axe");
  await page.getByRole("heading", { level: 1 }).waitFor();
  await comprobarAccesibilidad(page);

  estado = { ...estado, estado: "completado", etapa: "guardando", porcentaje: 100, plan_id: "plan-axe" };
  await page.reload();
  await page.getByRole("link", { name: "Ver el itinerario" }).waitFor();
  await comprobarAccesibilidad(page);
});

// b1-ac5: las mismas pantallas en modo oscuro. Las que hoy fallan por contraste
// (UX-10, UX-11, UX-12) se corrigen en b4; aquí solo se cubren las que no
// necesitan sesión, porque las del plan requieren los perfiles sembrados.
for (const [nombre, ruta, encabezado] of [
  ["portada", "/", undefined],
  ["criterios", "/criterios", "Cuéntanos tu viaje"],
] as const) {
  test(`${nombre} en oscuro: sin violaciones serious ni critical (b1-ac5)`, async ({ page }) => {
    await page.goto(ruta);
    await page.getByRole("heading", { level: 1, ...(encabezado ? { name: encabezado } : {}) }).waitFor();
    await comprobarAccesibilidad(page, [], { esquema: "dark" });
  });
}
