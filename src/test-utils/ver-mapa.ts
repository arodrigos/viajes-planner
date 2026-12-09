import { expect, type Page } from "@playwright/test";

// El hueco del mapa se sustituye por el mapa real al entrar en pantalla:
// scrollIntoViewIfNeeded sobre el nodo viejo falla con «not attached», así
// que el scroll va por DOM y no sujeta ningún nodo.
export async function verMapa(pagina: Page): Promise<void> {
  await expect(pagina.locator(".contenedor-mapa-dia")).toBeAttached();
  await pagina.evaluate(() => document.querySelector(".contenedor-mapa-dia")?.scrollIntoView({ block: "center" }));
}
