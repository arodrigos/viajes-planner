// Qué le decimos a quien va a imprimir según dónde está. Pura: el componente le
// pasa lo que lee de `navigator` para poder probarla con una tabla de agentes.

export const TEXTO_AYUDA_IOS = "En el diálogo de imprimir toca Compartir para guardarlo en Archivos o enviarlo";
export const TEXTO_PLAN_B = "¿No se abre el diálogo? Toca «Copiar enlace» y ábrelo en Safari";
export const TEXTO_AYUDA_RESTO = "Elige “Guardar como PDF” como impresora";

export interface EntradaAyuda {
  userAgent: string;
  maxTouchPoints: number | undefined;
  standalone: boolean;
}

export interface AyudaImpresion {
  texto: string;
  // Solo iOS con la app instalada: el diálogo de imprimir no siempre se abre
  // desde una PWA, y abrir la hoja en Safari sí lo consigue.
  planB: boolean;
  // La ayuda completa: la base y, solo con plan B, la frase del enlace.
  textoCompleto: string;
}

// iPadOS 13+ se presenta como Macintosh: lo único que lo delata es la pantalla
// táctil, que un Mac no tiene.
function esIos({ userAgent, maxTouchPoints }: Pick<EntradaAyuda, "userAgent" | "maxTouchPoints">): boolean {
  if (/iPhone|iPad|iPod/.test(userAgent)) return true;
  return /Macintosh/.test(userAgent) && (maxTouchPoints ?? 0) > 1;
}

export function ayudaImpresion(entrada: EntradaAyuda): AyudaImpresion {
  const ios = esIos(entrada);
  const texto = ios ? TEXTO_AYUDA_IOS : TEXTO_AYUDA_RESTO;
  const planB = ios && entrada.standalone;
  return { texto, planB, textoCompleto: planB ? `${texto}. ${TEXTO_PLAN_B}` : texto };
}
