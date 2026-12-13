// Reglas de docs/guia-de-estilo.md que se pueden comprobar sin leer a una
// persona. Las usa el test del catálogo y su caso de control: una regla que
// nunca ha visto una violación no demuestra que funcione.
export const MAX_ERROR = 140;

// Lista cerrada de verbos con los que puede empezar un botón. Ampliarla es una
// decisión, no un descuido.
export const VERBOS_BOTON = ["Cuéntanos", "Pedir", "Reintentar", "Cerrar", "Eliminar", "Cancelar", "Continuar", "Guardar", "Añadir", "Regenerar", "Marcar", "Usar", "Entrar", "Ver", "Abrir", "Descargar", "Ir", "Planificar", "Cambiar", "Quitar", "Invitar", "Arreglar", "Dejar", "Pasar", "Llevar", "Deshacer", "Subir", "Imprimir", "Copiar", "Planear"];

const PROHIBIDAS_ERROR: Array<[RegExp, string]> = [
  [/\bError\b/, "contiene «Error»"],
  [/error\s*[45]\d\d/i, "nombra un código HTTP («error 4xx/5xx»)"],
  [/(?<![\d.,:/-])[45]\d\d(?![\d.,:/-])/, "lleva un número de tres cifras que parece un código HTTP"],
  [/offline/i, "usa «offline»"],
  [/\busted(es)?\b/i, "trata de usted"],
  [/\bintroduzca|\bpulse\b|\bescriba\b/i, "trata de usted (imperativo formal)"],
];

export function violacionesDeError(texto: string): string[] {
  const fallos: string[] = [];
  if ([...texto].length > MAX_ERROR) fallos.push(`pasa de ${MAX_ERROR} caracteres`);
  for (const [regla, motivo] of PROHIBIDAS_ERROR) if (regla.test(texto)) fallos.push(motivo);
  return fallos;
}

export function violacionesDeBoton(texto: string): string[] {
  const fallos: string[] = [];
  if (!VERBOS_BOTON.some((v) => texto.startsWith(v))) fallos.push("no empieza por un verbo de la lista");
  if ([...texto].length > 40) fallos.push("pasa de 40 caracteres");
  return fallos;
}
