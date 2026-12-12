// @vitest-environment node
import { describe, expect, it } from "vitest";
import { cronometro } from "../serverTiming";

describe("cronometro (Server-Timing)", () => {
  it("emite una métrica por fase en orden, con duración en ms y sin decimales largos", () => {
    let ahora = 1000;
    const c = cronometro(() => ahora);
    ahora = 1012.34;
    c.marcar("sesion");
    ahora = 1112.9;
    c.marcar("lectura");
    expect(c.cabecera()).toBe("sesion;dur=12.3, lectura;dur=100.6");
  });

  it("sin fases marcadas la cabecera queda vacía", () => {
    expect(cronometro(() => 0).cabecera()).toBe("");
  });
});
