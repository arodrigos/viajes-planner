// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import fc from "fast-check";
import http from "node:http";
import https from "node:https";
import { extraerDeEnlace } from "../enlaces";

afterEach(() => vi.restoreAllMocks());

describe("extraerDeEnlace (enl-ac2, enl-ac3, enl-ac4)", () => {
  it("enl-ac4: nombre de /maps/place/ decodificado", () => {
    expect(extraerDeEnlace("https://www.google.com/maps/place/Torre+de+Bel%C3%A9m/@38.69,-9.21,17z")).toEqual({ nombre: "Torre de Belém" });
  });

  it("enl-ac1: nombre de la búsqueda ?api=1&query=", () => {
    expect(extraerDeEnlace("https://www.google.com/maps/search/?api=1&query=Miradouro+da+Senhora+do+Monte")).toEqual({
      nombre: "Miradouro da Senhora do Monte",
    });
  });

  it("enl-ac4: solo coordenadas no es un nombre", () => {
    expect(extraerDeEnlace("https://www.google.com/maps/search/?api=1&query=38.7633,-9.0950")).toEqual({ rechazo: "enlace-sin-nombre" });
    expect(extraerDeEnlace("https://www.google.com/maps/search/?api=1&query=38.7633%2C%20-9.0950")).toEqual({ rechazo: "enlace-sin-nombre" });
  });

  it("enlaces cortos de Google dan enlace-corto", () => {
    expect(extraerDeEnlace("https://maps.app.goo.gl/x7Q2")).toEqual({ rechazo: "enlace-corto" });
    expect(extraerDeEnlace("https://goo.gl/maps/abc123")).toEqual({ rechazo: "enlace-corto" });
  });

  it("enl-ac3: esquemas peligrosos y webs ajenas dan enlace-sin-nombre", () => {
    for (const l of ["javascript:alert(1)", "data:text/html,<b>x</b>", "file:///etc/passwd", "ftp://x.org/a", "https://example.com/Museu", "http://"]) {
      const r = extraerDeEnlace(l);
      expect(r, l).toEqual({ rechazo: "enlace-sin-nombre" });
    }
  });

  it("lo que no es un enlace devuelve null", () => {
    for (const l of ["Castelo de São Jorge", "", "Café: el mejor", "a/b"]) expect(extraerDeEnlace(l)).toBeNull();
  });

  it("%-encoding inválido no lanza", () => {
    expect(() => extraerDeEnlace("https://www.google.com/maps/place/%E0%A4%A/@1,2")).not.toThrow();
    expect(extraerDeEnlace("https://www.google.com/maps/search/?api=1&query=%E0%A4%A")).toEqual({ rechazo: "enlace-sin-nombre" });
  });

  it("enl-ac2: no hace ninguna petición con 50 enlaces variados", async () => {
    const f = vi.spyOn(globalThis, "fetch");
    const a = vi.spyOn(http, "request");
    const b = vi.spyOn(https, "request");
    for (let i = 0; i < 50; i++) {
      extraerDeEnlace(`https://www.google.com/maps/place/Sitio+${i}/@1,2`);
      extraerDeEnlace(`https://maps.app.goo.gl/${i}`);
      extraerDeEnlace(`https://example.com/${i}`);
    }
    expect(f).not.toHaveBeenCalled();
    expect(a).not.toHaveBeenCalled();
    expect(b).not.toHaveBeenCalled();
  });

  it("invariantes (property): nunca lanza; si da nombre, 2-80 caracteres, sin :// ni saltos", () => {
    const trozo = fc.constantFrom("https://www.google.com/maps/place/", "https://www.google.com/maps/search/?api=1&query=", "javascript:", "%E0%A4%A", "%C3%A9", "+", "😀", "é", " ", "", "x".repeat(90), "a", "http://", "%0A", "%0d%0a");
    fc.assert(
      fc.property(fc.array(fc.oneof(trozo, fc.string({ maxLength: 30 })), { maxLength: 8 }).map((p) => p.join("")), (s) => {
        const r = extraerDeEnlace(s);
        if (r && "nombre" in r) {
          const n = Array.from(r.nombre).length;
          expect(n).toBeGreaterThanOrEqual(2);
          expect(n).toBeLessThanOrEqual(80);
          expect(r.nombre).not.toContain("://");
          expect(r.nombre).not.toMatch(/[\r\n]/);
        }
      }),
    );
  });
});
