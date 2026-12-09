import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { viewport } from "../layout";

const css = readFileSync(join(__dirname, "..", "globals.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

// Cuerpo de la primera regla con ese selector exacto.
function regla(selector: string): string {
  const m = new RegExp(`(?:^|\\})\\s*${selector.replace(/[.]/g, "\\.")}\\s*\\{([^}]*)\\}`, "m").exec(css);
  if (!m) throw new Error(`No hay regla ${selector}`);
  return m[1];
}

describe("b5-ac8: áreas seguras", () => {
  it("el viewport declara viewport-fit=cover", () => {
    expect(viewport.viewportFit).toBe("cover");
  });

  it.each([
    [".aviso-orden-vivo", "bottom", "safe-area-inset-bottom"],
    [".aviso-arreglo-vivo", "bottom", "safe-area-inset-bottom"],
    [".hoja-arreglos", "padding", "safe-area-inset-bottom"],
    [".selector-dias", "top", "safe-area-inset-top"],
    [".contenedor", "padding-left", "safe-area-inset-left"],
    [".contenedor", "padding-right", "safe-area-inset-right"],
  ])("%s suma env(%s) a su %s", (selector, propiedad, env) => {
    const cuerpo = regla(selector);
    const linea = new RegExp(`${propiedad}:[^;]*env\\(${env}`).exec(cuerpo);
    expect(linea, `${selector} ${propiedad}`).not.toBeNull();
  });
});
