// @vitest-environment node
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { senalDeTiempo } from "../timeout";

const RAIZ = path.join(import.meta.dirname, "..", "..");

function ficheros(dir: string): string[] {
  return readdirSync(dir).flatMap((nombre) => {
    const ruta = path.join(dir, nombre);
    if (statSync(ruta).isDirectory()) return nombre === "__tests__" || nombre === "__fixtures__" ? [] : ficheros(ruta);
    return /\.tsx?$/.test(nombre) ? [ruta] : [];
  });
}

// Texto de cada llamada `fetch(...)`, hasta su paréntesis de cierre.
function llamadasFetch(codigo: string): string[] {
  const llamadas: string[] = [];
  for (const m of codigo.matchAll(/(?<![\w.])fetch\(/g)) {
    let profundidad = 0;
    for (let i = m.index! + m[0].length - 1; i < codigo.length; i++) {
      if (codigo[i] === "(") profundidad++;
      if (codigo[i] === ")" && --profundidad === 0) {
        llamadas.push(codigo.slice(m.index!, i + 1));
        break;
      }
    }
  }
  return llamadas;
}

describe("fetch con tiempo máximo (cola-ac4)", () => {
  let servidor: Server | undefined;
  afterEach(() => {
    vi.unstubAllEnvs();
    servidor?.closeAllConnections();
    servidor?.close();
  });

  it("contra un servidor que nunca responde, rechaza con TimeoutError en ≤ timeout + 1 s", async () => {
    servidor = createServer(() => undefined);
    await new Promise<void>((ok) => servidor!.listen(0, "127.0.0.1", ok));
    const { port } = servidor.address() as AddressInfo;
    vi.stubEnv("FETCH_TIMEOUT_MS", "500");
    const inicio = Date.now();
    const error = await fetch(`http://127.0.0.1:${port}/`, { signal: senalDeTiempo() }).catch((e: unknown) => e);
    expect((error as Error).name).toBe("TimeoutError");
    expect(Date.now() - inicio).toBeLessThan(1500);
  });

  it("sin FETCH_TIMEOUT_MS el tiempo máximo es de 20 s", () => {
    vi.stubEnv("FETCH_TIMEOUT_MS", "");
    const espiado = vi.spyOn(AbortSignal, "timeout");
    senalDeTiempo();
    expect(espiado).toHaveBeenCalledWith(20_000);
    espiado.mockRestore();
  });

  it("ningún fetch de lugares, guía, alternativas ni eventos carece de signal", () => {
    const sinSignal: string[] = [];
    for (const carpeta of ["lugares", "guia", "alternativas", "eventos"]) {
      for (const fichero of ficheros(path.join(RAIZ, carpeta))) {
        for (const llamada of llamadasFetch(readFileSync(fichero, "utf8"))) {
          if (!/signal/.test(llamada)) sinSignal.push(`${path.relative(RAIZ, fichero)}: ${llamada.slice(0, 60)}`);
        }
      }
    }
    expect(sinSignal).toEqual([]);
  });
});
