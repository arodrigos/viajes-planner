import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { chromium, type BrowserContext, type Page } from "@playwright/test";
import { asegurarSinFugas } from "../src/verificacion/fugas";
import { construirInforme, type Corrida, type Medida, type Viewport } from "./lib/informe-vitals";
import { sinSesionDeApp } from "./lib/sesion-vitals";

// Mide LCP, CLS e INP en la preview con emulación móvil (CPU 4x, 4G lenta) y
// de escritorio. web-vitals se inyecta desde node_modules con addInitScript:
// no entra en el bundle de la app ni en ninguna función de Vercel.
// Entorno: URL_OBJETIVO, VERIFICACION_DIR (con sesion.json y perfiles.json de
// sembrar:perfiles), COMMIT_OBJETIVO opcional y MEDIDAS_SALIDA opcional.
const CORRIDAS = 5;
const DIR = process.env.VERIFICACION_DIR ?? "artefactos/verificacion";
const url = process.env.URL_OBJETIVO;
if (!url) throw new Error("Falta la variable de entorno URL_OBJETIVO");

const SESION = join(DIR, "sesion.json");
const perfiles = JSON.parse(readFileSync(join(DIR, "perfiles.json"), "utf8")) as Record<string, string>;
const RUTAS: Array<{ ruta: string; perfil: string; interacciones: boolean }> = [
  { ruta: "/viajes", perfil: "largo", interacciones: false },
  { ruta: "/criterios", perfil: "sin-sesion", interacciones: false },
  { ruta: `/plan/${perfiles.largo}`, perfil: "largo", interacciones: true },
];
const VIEWPORTS: Array<{ nombre: Viewport; ancho: number; alto: number; movil: boolean }> = [
  { nombre: "360x640", ancho: 360, alto: 640, movil: true },
  { nombre: "1024x768", ancho: 1024, alto: 768, movil: false },
];

const ATRIBUCION = readFileSync(join(import.meta.dirname, "..", "node_modules", "web-vitals", "dist", "web-vitals.attribution.iife.js"), "utf8");
const REGISTRO = `${ATRIBUCION};
window.__vitals = { lcp: null, cls: null, inp: null, lcp_elemento: null, inp_interaccion: null, cls_origen: null };
webVitals.onLCP((m) => { window.__vitals.lcp = m.value; window.__vitals.lcp_elemento = m.attribution.target || null; }, { reportAllChanges: true });
webVitals.onCLS((m) => { window.__vitals.cls = m.value; window.__vitals.cls_origen = m.attribution.largestShiftTarget || null; }, { reportAllChanges: true });
webVitals.onINP((m) => { window.__vitals.inp = m.value; window.__vitals.inp_interaccion = m.attribution.interactionTarget || null; }, { reportAllChanges: true });`;

// Interacciones guionizadas del plan largo: las que dan el INP.
async function interactuar(page: Page): Promise<void> {
  const pasos: Array<() => Promise<unknown>> = [
    () => page.getByRole("button", { name: /día 2/i }).first().click({ timeout: 3000 }),
    () => page.getByRole("checkbox").first().click({ timeout: 3000 }),
    () => page.getByRole("button", { name: /arreglar/i }).first().click({ timeout: 3000 }),
  ];
  for (const paso of pasos) {
    await paso().catch(() => undefined); // una interacción ausente en un perfil no tumba la corrida
    await page.waitForTimeout(400);
  }
}

async function corrida(contexto: BrowserContext, ruta: string, interacciones: boolean, movil: boolean): Promise<Corrida> {
  const page = await contexto.newPage();
  try {
    if (movil) {
      const cdp = await contexto.newCDPSession(page);
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
      // 4G lenta (perfil de Lighthouse): 1,6 Mbit/s y 150 ms.
      await cdp.send("Network.enable");
      await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });
    }
    await page.addInitScript(REGISTRO);
    await page.goto(ruta, { waitUntil: "load" });
    await page.waitForTimeout(2500);
    if (interacciones) await interactuar(page);
    // INP, CLS y LCP definitivos se emiten al ocultar la página.
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    const v = (await page.evaluate(() => (window as unknown as { __vitals: Record<string, number | string | null> }).__vitals)) as Record<string, number | string | null>;
    return {
      lcp_ms: (v.lcp as number | null) ?? null,
      cls: (v.cls as number | null) ?? null,
      inp_ms: (v.inp as number | null) ?? null,
      lcp_elemento: (v.lcp_elemento as string | null) ?? undefined,
      inp_interaccion: (v.inp_interaccion as string | null) ?? undefined,
      cls_origen: (v.cls_origen as string | null) ?? undefined,
    };
  } finally {
    await page.close();
  }
}

async function main(): Promise<void> {
  const navegador = await chromium.launch();
  const medidas: Medida[] = [];
  try {
    for (const vp of VIEWPORTS) {
      for (const r of RUTAS) {
        const contexto = await navegador.newContext({
          baseURL: url,
          viewport: { width: vp.ancho, height: vp.alto },
          isMobile: vp.movil,
          hasTouch: vp.movil,
          storageState: r.perfil === "sin-sesion" ? sinSesionDeApp(JSON.parse(readFileSync(SESION, "utf8"))) : SESION,
        });
        const corridas: Corrida[] = [];
        try {
          for (let i = 0; i < CORRIDAS; i++) corridas.push(await corrida(contexto, r.ruta, r.interacciones, vp.movil));
        } catch (fallo) {
          // Una corrida fallida no vuelca nada: solo el tipo de error.
          console.error(`Corrida fallida en ${r.ruta} (${vp.nombre}): ${fallo instanceof Error ? fallo.name : "error"}`);
        } finally {
          await contexto.close();
        }
        medidas.push({ ruta: r.ruta, perfil: r.perfil, viewport: vp.nombre, corridas });
      }
    }
  } finally {
    await navegador.close();
  }
  const informe = construirInforme({ urlBase: url!, commit: process.env.COMMIT_OBJETIVO ?? "desconocido", medidas });
  const salida = process.env.MEDIDAS_SALIDA ?? join(DIR, "vitals.json");
  mkdirSync(dirname(salida), { recursive: true });
  const texto = `${JSON.stringify(informe, null, 2)}\n`;
  // Segunda red tras limpiar(): si algo se cuela, no se escribe el fichero (#241).
  asegurarSinFugas(texto, "las medidas de vitals");
  writeFileSync(salida, texto);
  console.log(`Medidas escritas en ${salida}`);
}

main().catch((fallo: unknown) => {
  console.error(fallo instanceof Error ? fallo.message : "error desconocido");
  process.exitCode = 1;
});
