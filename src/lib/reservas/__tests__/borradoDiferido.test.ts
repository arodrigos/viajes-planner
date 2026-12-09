import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { crearColaBorrados } from "../borradoDiferido";

describe("crearColaBorrados (b2-ac6)", () => {
  it("borrar y deshacer no envía nada; cerrar tras borrar envía exactamente un DELETE", () => {
    const enviados: string[] = [];
    const cola = crearColaBorrados((id) => enviados.push(id));
    cola.borrar("a");
    expect(cola.deshacer()).toBe("a");
    cola.cerrar();
    expect(enviados).toEqual([]);
    cola.borrar("b");
    cola.cerrar();
    cola.cerrar();
    expect(enviados).toEqual(["b"]);
  });
  it("un segundo borrado envía antes el del primero", () => {
    const enviados: string[] = [];
    const cola = crearColaBorrados((id) => enviados.push(id));
    cola.borrar("a");
    cola.borrar("b");
    expect(enviados).toEqual(["a"]);
    expect(cola.pendiente).toBe("b");
  });

  it("invariante: en cualquier secuencia, cada reserva borrada y no deshecha envía 1 DELETE, las deshechas 0 y ninguna otra", () => {
    const accion = fc.oneof(
      fc.record({ t: fc.constant("borrar" as const), id: fc.constantFrom("a", "b", "c") }),
      fc.record({ t: fc.constant("deshacer" as const) }),
      fc.record({ t: fc.constant("cerrar" as const) }),
    );
    fc.assert(
      fc.property(fc.array(accion, { maxLength: 30 }), (acciones) => {
        const enviados: string[] = [];
        const cola = crearColaBorrados((id) => enviados.push(id));
        // La pantalla no deja borrar dos veces la misma reserva a la vez: cada borrado usa un id nuevo.
        let n = 0;
        const borrados: string[] = [];
        const deshechos = new Set<string>();
        for (const a of acciones) {
          if (a.t === "borrar") {
            const id = `${a.id}${n++}`;
            borrados.push(id);
            cola.borrar(id);
          } else if (a.t === "deshacer") {
            const id = cola.deshacer();
            if (id) deshechos.add(id);
          } else cola.cerrar();
        }
        cola.cerrar(); // ocultar la página
        expect([...enviados].sort()).toEqual(borrados.filter((id) => !deshechos.has(id)).sort());
      }),
    );
  });
});
