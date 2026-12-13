// @vitest-environment node
import fc from "fast-check";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { validarTiempos } from "../config";
import { crearEjecutorClaudeCode } from "../ejecutorClaudeCode";
import { TiempoAgotadoEjecutor } from "../ejecutorModelo";

const SCRIPT = path.join(import.meta.dirname, "__fixtures__", "ejecutor-colgado.sh");
const carpetas: string[] = [];
afterEach(() => carpetas.splice(0).forEach((c) => rmSync(c, { recursive: true, force: true })));

function vivo(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function hastaQue(cond: () => boolean, ms = 5000) {
  const limite = Date.now() + ms;
  while (!cond() && Date.now() < limite) await new Promise((r) => setTimeout(r, 25));
}

function ejecutorDe(extra: string[], timeoutMs: number, graciaKillMs: number) {
  const dir = mkdtempSync(path.join(tmpdir(), "ejecutor-"));
  carpetas.push(dir);
  const fichero = path.join(dir, "pids");
  const ejecutor = crearEjecutorClaudeCode({
    timeoutMs,
    graciaKillMs,
    construir: () => ({ comando: "bash", argumentos: [SCRIPT, fichero, ...extra], entorno: { PATH: process.env.PATH ?? "" }, cwd: dir }),
  });
  const pids = () => readFileSync(fichero, "utf8").trim().split(" ").map(Number);
  return { ejecutor, pids, dir };
}

describe("ejecutorClaudeCode: timeout (cola-ac1)", () => {
  it("un ejecutor colgado con un nieto: rechaza con TiempoAgotado y no queda ningún pid vivo", async () => {
    const { ejecutor, pids, dir } = ejecutorDe([], 500, 10_000);
    const inicio = Date.now();
    await expect(ejecutor.invocar("x", { directorio: dir, modelo: "m" })).rejects.toBeInstanceOf(TiempoAgotadoEjecutor);
    expect(Date.now() - inicio).toBeLessThan(5000);
    await hastaQue(() => pids().every((p) => !vivo(p)));
    for (const pid of pids()) expect(vivo(pid)).toBe(false);
  });

  it("límite: un hijo que ignora SIGTERM muere por SIGKILL tras la gracia", async () => {
    const { ejecutor, pids, dir } = ejecutorDe(["ignora"], 300, 700);
    const inicio = Date.now();
    await expect(ejecutor.invocar("x", { directorio: dir, modelo: "m" })).rejects.toBeInstanceOf(TiempoAgotadoEjecutor);
    expect(Date.now() - inicio).toBeGreaterThanOrEqual(900);
    await hastaQue(() => pids().every((p) => !vivo(p)));
    for (const pid of pids()) expect(vivo(pid)).toBe(false);
  });
});

// Invariante: el timeout más el margen cabe siempre dentro del arrendamiento
// y del cerrojo; si no, el trabajador no arranca.
describe("validarTiempos (invariante de b2)", () => {
  it("property: acepta exactamente lo que cabe bajo el arrendamiento y el cerrojo", () => {
    fc.assert(
      fc.property(fc.integer({ min: -10, max: 2_000_000 }), fc.integer({ min: 1, max: 30 }), fc.integer({ min: 1, max: 30 }), (ejecutorMs, arrendamientoMin, cerrojoTtlMin) => {
        const motivo = validarTiempos({ ejecutorMs, arrendamientoMin, cerrojoTtlMin });
        const cabe = ejecutorMs > 0 && ejecutorMs + 60_000 < arrendamientoMin * 60_000 && ejecutorMs + 60_000 <= cerrojoTtlMin * 60_000;
        expect(motivo === null).toBe(cabe);
      }),
    );
    expect(validarTiempos({ ejecutorMs: Number.NaN, arrendamientoMin: 10, cerrojoTtlMin: 10 })).not.toBeNull();
  });
});
