import { describe, expect, it } from "vitest";
import { violacionesDeBoton, violacionesDeError } from "../reglas";
import type { Texto } from "../tipos";

// Nombre de 80 caracteres con tildes y emojis: es lo peor que puede entrar en
// una interpolación (un viaje o un correo con nombre largo).
const NOMBRE_LARGO = "Ñandú-Ávila 🎉 ".repeat(8).slice(0, 80);

const modulos = import.meta.glob<Record<string, unknown>>(["../*.ts", "!../index.ts", "!../tipos.ts", "!../reglas.ts"], { eager: true });

interface Cadena {
  ruta: string;
  clave: string;
  texto: string;
  tipo?: Texto["tipo"];
}

function esTexto(v: unknown): v is Texto {
  return typeof v === "object" && v !== null && "tipo" in v && "texto" in v && typeof (v as Texto).texto === "string";
}

function recorrer(valor: unknown, ruta: string, clave: string, salida: Cadena[]) {
  if (typeof valor === "string") salida.push({ ruta, clave, texto: valor });
  else if (esTexto(valor)) salida.push({ ruta, clave, texto: valor.texto, tipo: valor.tipo });
  else if (typeof valor === "function") {
    // Las interpolaciones se comprueban con el peor caso, no con uno cómodo.
    const argumentos = Array.from({ length: valor.length }, () => NOMBRE_LARGO);
    const resultado = valor(...argumentos);
    if (typeof resultado === "string") salida.push({ ruta, clave, texto: resultado });
  } else if (typeof valor === "object" && valor !== null) {
    for (const [k, v] of Object.entries(valor)) recorrer(v, `${ruta}.${k}`, k, salida);
  }
}

const cadenas: Cadena[] = [];
for (const [fichero, modulo] of Object.entries(modulos)) {
  for (const [nombre, valor] of Object.entries(modulo)) recorrer(valor, `${fichero.replace("../", "")}:${nombre}`, nombre, cadenas);
}

const esDeError = (c: Cadena) => c.tipo === "error" || /^(error|fallo)/i.test(c.clave);

describe("guía de estilo sobre todo src/lib/textos", () => {
  it("recorre un catálogo con cuerpo", () => {
    expect(cadenas.length).toBeGreaterThan(150);
    expect(cadenas.filter(esDeError).length).toBeGreaterThan(15);
  });

  it.each(cadenas.filter(esDeError))("$ruta (error) cumple las reglas", (c) => {
    expect(violacionesDeError(c.texto), c.texto).toEqual([]);
  });

  it.each(cadenas.filter((c) => c.tipo === "boton"))("$ruta (botón) empieza por verbo", (c) => {
    expect(violacionesDeBoton(c.texto), c.texto).toEqual([]);
  });
});

// Caso de control: cada regla tiene que saltar con una cadena que la viole.
describe("las reglas detectan lo que prohíben", () => {
  it.each([
    ["x".repeat(141), "pasa de 140"],
    ["Error al guardar. Vuelve a intentarlo.", "«Error»"],
    ["Ha fallado (error 500). Vuelve a intentarlo.", "código HTTP"],
    ["Respuesta 503 del servidor. Prueba luego.", "tres cifras"],
    ["Estás offline. Prueba luego.", "offline"],
    ["Introduzca su correo.", "usted"],
    ["Usted no tiene acceso.", "usted"],
  ])("«%s» falla por %s", (texto) => {
    expect(violacionesDeError(texto).length).toBeGreaterThan(0);
  });

  it("un texto correcto no falla", () => {
    expect(violacionesDeError("No hemos podido enviar tus criterios. Comprueba la conexión y vuelve a intentarlo.")).toEqual([]);
    expect(violacionesDeError("Quedan 250 € y 1.500 días")).toEqual([]);
  });

  it("un botón sin verbo o largo falla", () => {
    expect(violacionesDeBoton("Aceptar").length).toBeGreaterThan(0);
    expect(violacionesDeBoton("Ver " + "x".repeat(40)).length).toBeGreaterThan(0);
    expect(violacionesDeBoton("Ver el itinerario")).toEqual([]);
  });
});
