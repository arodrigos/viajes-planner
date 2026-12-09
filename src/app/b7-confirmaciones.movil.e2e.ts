import { expect, test, type Page, type Request } from "@playwright/test";
import { clienteDePrueba } from "@/lib/db/clienteDePrueba";
import type { Parada, Plan } from "@/lib/plan/tipos";
import { capturar } from "@/test-utils/capturas";
import { FRANJAS, iniciarSesion, parada, sembrarPlanDeUsuario } from "./plan/[id]/orden-e2e";

// b7-ac6, b7-ac7, b7-ac8, b7-u2: confirmaciones que se cancelan sin efecto,
// texto hostil que sale como texto y avisos sin el color del peligro.
test.use({ viewport: { width: 360, height: 640 } });

const DUENYO = "ci-test-b7-duenyo@example.com";
const INVITADO = "ci-test-b7-invitado@example.com";
const HOSTIL = "<img src=x onerror=alert(1)>";
// Largo, con tildes, ñ y emoji: el caso que desborda una confirmación estrecha.
const DESTINO_LARGO = "Granada y la Alpujarra: tapas, ñoquis, áéíóú y paseos al atardecer 😀";
const TAMANOS = [
  [360, 640],
  [820, 1180],
  [1180, 820],
] as const;

async function capturarTres(pagina: Page, nombre: string) {
  const inicial = pagina.viewportSize()!;
  for (const [ancho, alto] of TAMANOS) {
    await pagina.setViewportSize({ width: ancho, height: alto });
    expect(await pagina.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await pagina.mouse.move(-1, -1);
    await capturar(pagina, "b7", `${nombre}-${ancho}`);
  }
  await pagina.setViewportSize(inicial);
}

function contarBorrados(pagina: Page): () => number {
  let borrados = 0;
  pagina.on("request", (r: Request) => {
    if (r.method() === "DELETE") borrados += 1;
  });
  return () => borrados;
}

test("cancelar o Esc en «Eliminar» y «Quitar acceso» no envía nada y devuelve el foco; el texto hostil sale como texto (b7-ac7, b7-ac8, b7-u2)", async ({ browser }) => {
  test.setTimeout(180_000);
  const supabase = clienteDePrueba("servicio");
  const planId = `plan-b7-${Date.now()}`;
  const propia: Parada = {
    ...parada("propia-b7", HOSTIL, "tarde", 3),
    descripcion: "",
    coordenadas: undefined,
    propia: true,
    nota: HOSTIL,
  };
  const plan: Plan = {
    id: planId,
    version: 1,
    destino: DESTINO_LARGO,
    personas: 2,
    dias: [{ fecha: "2027-06-09", franjas: FRANJAS, paradas: [parada("b7a", "Alhambra", "manana", 0), propia] }],
  };
  await sembrarPlanDeUsuario(supabase, DUENYO, plan);
  // Mis viajes titula cada tarjeta con el destino de los criterios, no con el del plan.
  const { error: errorCriterios } = await supabase.from("trabajos").update({ criterios: { destino_o_tipo: DESTINO_LARGO } }).eq("plan_id", planId);
  if (errorCriterios) throw new Error(`No se pudo poner el destino al trabajo: ${errorCriterios.message}`);
  const contexto = await browser.newContext({ viewport: { width: 360, height: 640 } });
  const contextoInvitado = await browser.newContext({ viewport: { width: 360, height: 640 } });
  try {
    await iniciarSesion(contexto, DUENYO);
    await iniciarSesion(contextoInvitado, INVITADO);
    const pagina = await contexto.newPage();
    const borrados = contarBorrados(pagina);
    let dialogos = 0;
    pagina.on("dialog", (d) => {
      dialogos += 1;
      void d.dismiss();
    });

    // Mis viajes: el diálogo de confirmación con el destino largo.
    await pagina.goto("/viajes");
    const eliminar = pagina.getByRole("button", { name: "Eliminar" });
    await eliminar.click();
    const dialogo = pagina.getByRole("alertdialog", { name: new RegExp("Eliminar viaje a") });
    await expect(dialogo).toContainText(DESTINO_LARGO);
    await expect(dialogo.getByRole("button", { name: "Cancelar" })).toBeFocused();
    await capturarTres(pagina, "eliminar-largo");
    await dialogo.getByRole("button", { name: "Cancelar" }).click();
    await expect(dialogo).toHaveCount(0);
    await expect(eliminar).toBeFocused();
    await eliminar.click();
    await pagina.keyboard.press("Escape");
    await expect(dialogo).toHaveCount(0);
    await expect(eliminar).toBeFocused();
    expect(borrados()).toBe(0);

    // El plan: la parada y la nota hostiles son texto, nunca elementos.
    await pagina.goto(`/plan/${planId}`);
    await expect(pagina.getByText(HOSTIL).first()).toBeVisible();
    expect(await pagina.locator("main img[src='x'], img[onerror]").count()).toBe(0);

    // Compartir: invitar y cancelar «Quitar acceso» (u2).
    await pagina.getByText("Compartir", { exact: true }).click();
    await pagina.getByLabel("Correo de la persona").fill(INVITADO);
    await pagina.getByRole("button", { name: "Invitar", exact: true }).click();
    const lista = pagina.getByRole("list", { name: "Con acceso" });
    await expect(lista).toContainText(INVITADO);
    const quitar = lista.getByRole("button", { name: "Quitar acceso", exact: true });
    await quitar.click();
    const confirmacion = lista.getByRole("group", { name: /confirmar/ });
    await expect(confirmacion).toContainText(INVITADO);
    await expect(confirmacion.getByRole("button", { name: "Cancelar" })).toBeFocused();
    await capturarTres(pagina, "quitar-acceso");
    await confirmacion.getByRole("button", { name: "Cancelar" }).click();
    await expect(quitar).toBeFocused();
    await quitar.click();
    await pagina.keyboard.press("Escape");
    await expect(quitar).toBeFocused();
    expect(borrados()).toBe(0);
    await expect(lista).toContainText(INVITADO);
    expect(dialogos).toBe(0);
  } finally {
    await contexto.close();
    await contextoInvitado.close();
  }
});

test("los avisos que no son un peligro no usan el color ni el icono del peligro (b7-ac6)", async ({ page }) => {
  await page.goto("/");
  // Los tres avisos se montan con sus clases reales: lo que comprueba el test
  // es el estilo que la hoja les da, que es lo que decide el color en pantalla.
  const resultado = await page.evaluate(() => {
    const peligro = (() => {
      const sonda = document.createElement("span");
      sonda.style.color = "var(--peligro-texto)";
      document.body.append(sonda);
      const color = getComputedStyle(sonda).color;
      sonda.remove();
      return color;
    })();
    const montar = (etiqueta: string, clase: string, texto: string) => {
      const el = document.createElement(etiqueta);
      el.className = clase;
      el.textContent = texto;
      document.body.append(el);
      return el;
    };
    const avisos = [
      montar("p", "horario-sin-confirmar", "Horario sin confirmar"),
      montar("div", "aviso-orden aviso-orden-info", "El plan ha cambiado en otra pantalla: lo hemos actualizado"),
      montar("span", "marca-aviso", "Falta"),
    ];
    return {
      peligro,
      avisos: avisos.map((el) => {
        const estilo = getComputedStyle(el);
        return { texto: el.textContent, color: estilo.color, borde: estilo.borderTopColor, svg: el.querySelectorAll("svg").length };
      }),
    };
  });
  for (const aviso of resultado.avisos) {
    expect(aviso.color, aviso.texto ?? "").not.toBe(resultado.peligro);
    expect(aviso.borde, aviso.texto ?? "").not.toBe(resultado.peligro);
    expect(aviso.svg).toBe(0);
  }
  await page.mouse.move(-1, -1);
  await capturar(page, "b7", "avisos-no-peligro-360");
});
