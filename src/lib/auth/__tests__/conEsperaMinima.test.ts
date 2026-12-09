import fc from "fast-check";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { conEsperaMinima } from "@/lib/auth/solicitarCodigo";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

// Mide con el reloj falso: cuánto tarda en liquidarse la promesa devuelta.
async function medir(promesa: Promise<unknown>): Promise<number> {
  const inicio = Date.now();
  let fin = -1;
  void promesa.then(() => (fin = Date.now()), () => (fin = Date.now()));
  await vi.advanceTimersByTimeAsync(10_000);
  return fin - inicio;
}

describe("conEsperaMinima", () => {
  it("no resuelve antes de ms aunque la promesa sea instantánea", async () => {
    expect(await medir(conEsperaMinima(Promise.resolve("ok"), 1200))).toBe(1200);
  });

  it("si la promesa rechaza, rechaza tras ms con el mismo error", async () => {
    const error = new Error("fallo");
    const p = conEsperaMinima(Promise.reject(error), 1200);
    const capturado = p.catch((e) => e);
    expect(await medir(p)).toBe(1200);
    expect(await capturado).toBe(error);
  });

  it("si la promesa tarda más, resuelve cuando ella, sin esperar de más", async () => {
    const lenta = new Promise((r) => setTimeout(() => r("tarde"), 3000));
    expect(await medir(conEsperaMinima(lenta, 1200))).toBe(3000);
  });

  it("invariante: el tiempo total es max(ms, tardanza) para cualquier combinación", async () => {
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: 0, max: 3000 }), fc.integer({ min: 0, max: 3000 }), fc.boolean(), async (ms, tarda, rechaza) => {
        const p = new Promise((res, rej) => setTimeout(() => (rechaza ? rej(new Error("x")) : res(1)), tarda));
        expect(await medir(conEsperaMinima(p, ms))).toBe(Math.max(ms, tarda));
      }),
    );
  });
});
