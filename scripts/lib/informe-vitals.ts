// Informe de medir:vitals. Va en una librería aparte para poder probar sin
// navegador que nunca lleva credenciales: ni las cabeceras, ni las cookies, ni
// el bypass de Vercel que viaja en la URL de la preview.
export type Viewport = "360x640" | "1024x768";
export interface Corrida {
  lcp_ms: number | null;
  cls: number | null;
  inp_ms: number | null;
  lcp_elemento?: string;
  inp_interaccion?: string;
  cls_origen?: string;
}
export interface Medida {
  ruta: string;
  perfil: string;
  viewport: Viewport;
  corridas: Corrida[];
}
export interface MedidaInforme {
  ruta: string;
  perfil: string;
  viewport: Viewport;
  corridas: number;
  mediana: { lcp_ms: number | null; cls: number | null; inp_ms: number | null };
  atribucion: { lcp_elemento?: string; inp_interaccion?: string; cls_origen?: string };
}
export interface InformeVitals {
  url_base: string;
  commit: string;
  fecha: string;
  medidas: MedidaInforme[];
}

export function mediana(valores: Array<number | null>): number | null {
  const v = valores.filter((x): x is number => typeof x === "number" && Number.isFinite(x)).sort((a, b) => a - b);
  if (v.length === 0) return null;
  const m = v.length >> 1;
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

export function origenDe(url: string): string {
  try {
    return new URL(url).origin;
  } catch {
    return "origen-no-valido";
  }
}

// Una sola pasada basta: el marcador no contiene ningún patrón, así que quitar
// un trozo no puede formar otro nuevo. «sb-» y «-auth-token» se quitan por
// separado: el JSON no puede tener la primera antes de la segunda ni en campos distintos.
const SECRETOS = /_vercel_jwt|x-vercel-protection-bypass|sb-|-auth-token|cookie|authorization/gi;
export const limpiar = (texto: string): string => texto.replace(SECRETOS, "[omitido]");

export function construirInforme(entrada: { urlBase: string; commit: string; medidas: Medida[]; ahora?: Date }): InformeVitals {
  const texto = (v: string | undefined) => (v === undefined ? undefined : limpiar(v));
  return {
    url_base: limpiar(origenDe(entrada.urlBase)),
    commit: limpiar(entrada.commit),
    fecha: (entrada.ahora ?? new Date()).toISOString(),
    medidas: entrada.medidas.map((m) => {
      const ultima = m.corridas.at(-1);
      const atribucion: MedidaInforme["atribucion"] = {};
      if (ultima?.lcp_elemento) atribucion.lcp_elemento = texto(ultima.lcp_elemento);
      if (ultima?.inp_interaccion) atribucion.inp_interaccion = texto(ultima.inp_interaccion);
      if (ultima?.cls_origen) atribucion.cls_origen = texto(ultima.cls_origen);
      return {
        ruta: limpiar(m.ruta),
        perfil: limpiar(m.perfil),
        viewport: m.viewport,
        corridas: m.corridas.length,
        mediana: { lcp_ms: mediana(m.corridas.map((c) => c.lcp_ms)), cls: mediana(m.corridas.map((c) => c.cls)), inp_ms: mediana(m.corridas.map((c) => c.inp_ms)) },
        atribucion,
      };
    }),
  };
}
