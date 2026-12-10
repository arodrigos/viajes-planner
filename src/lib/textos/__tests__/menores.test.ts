import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// b10-ac7: ningún texto del producto invita a dar de alta o invitar a un menor
// con su correo; los menores no tienen cuenta.
const INVITA_A_MENORES = /invita(r|s)?\s+a\s+(tus|vuestros|los)\s+(hij|niñ|menor)|añade\s+(el\s+)?correo\s+de\s+(tu|un)\s+(hij|niñ|menor)|da\s+de\s+alta\s+a\s+(tus|un)\s+(hij|niñ|menor)/i;

describe("textos sin invitación a menores", () => {
  it("el detector reconoce las frases que prohíbe y deja pasar las neutras", () => {
    expect(INVITA_A_MENORES.test("Invita a tus hijos con su correo")).toBe(true);
    expect(INVITA_A_MENORES.test("Añade el correo de tu hijo")).toBe(true);
    expect(INVITA_A_MENORES.test("Las edades de los niños las introduce un adulto")).toBe(false);
  });

  it("src/lib/textos y la página de privacidad no contienen ninguna", () => {
    const dir = join(__dirname, "..");
    const ficheros = readdirSync(dir).filter((f) => f.endsWith(".ts"));
    for (const f of ficheros) expect(readFileSync(join(dir, f), "utf8"), f).not.toMatch(INVITA_A_MENORES);
    expect(readFileSync("src/app/privacidad/page.tsx", "utf8")).not.toMatch(INVITA_A_MENORES);
  });
});
