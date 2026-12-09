// Fórmula WCAG 2.x de contraste, generalizada del test de las franjas
// (contraste-franjas.test.ts) a todos los pares de globals.css. Solo lee el
// CSS real: nunca una copia de los colores.
export type Modo = "claro" | "oscuro";
export interface FilaContraste {
  par: string;
  modo: Modo;
  texto: string | null;
  fondo: string | null;
  ratio: number | null;
  umbral: number;
  cumple: boolean;
}

export function parsearColor(valor: string): string | null {
  const v = valor.trim().toLowerCase();
  const reserva = v.match(/^var\(\s*--[\w-]+\s*,\s*(#[0-9a-f]{3,6})\s*\)$/);
  const hex = reserva ? reserva[1] : v;
  const m = hex.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/);
  if (!m) return null;
  const c = m[1];
  return c.length === 3 ? `#${[...c].map((x) => x + x).join("")}` : `#${c}`;
}

function lineal(canal: number): number {
  const c = canal / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function luminancia(hex: string): number {
  const h = parsearColor(hex);
  if (!h) throw new Error(`Color no válido: ${hex}`);
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  return 0.2126 * lineal(r) + 0.7152 * lineal(g) + 0.0722 * lineal(b);
}

export function ratio(a: string, b: string): number {
  const [la, lb] = [luminancia(a), luminancia(b)];
  const r = (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  return Math.round(r * 100) / 100;
}

function bloque(css: string, desde: number): string {
  let prof = 0;
  for (let i = css.indexOf("{", desde); i < css.length; i++) {
    if (css[i] === "{") prof++;
    if (css[i] === "}" && --prof === 0) return css.slice(css.indexOf("{", desde) + 1, i);
  }
  return "";
}

function declaraciones(cuerpo: string): Map<string, string> {
  const mapa = new Map<string, string>();
  for (const m of cuerpo.matchAll(/(--[\w-]+|[\w-]+)\s*:\s*([^;{}]+);/g)) mapa.set(m[1], m[2].trim());
  return mapa;
}

function tokensDe(css: string, modo: Modo): Map<string, string> {
  const claro = declaraciones(bloque(css, css.search(/:root\s*\{/)));
  if (modo === "claro") return claro;
  const inicio = css.search(/prefers-color-scheme:\s*dark\)\s*\{/);
  const media = bloque(css, inicio);
  const oscuro = declaraciones(bloque(media, Math.max(0, media.search(/:root\s*\{/))));
  return new Map([...claro, ...oscuro]);
}

function resolver(valor: string | undefined, tokens: Map<string, string>): string | null {
  if (!valor) return null;
  const v = valor.trim();
  const m = v.match(/^var\(\s*(--[\w-]+)\s*(?:,\s*(.+))?\)$/);
  if (m) {
    const t = tokens.get(m[1]);
    if (t !== undefined) return resolver(t, tokens);
    return m[2] ? resolver(m[2], tokens) : null;
  }
  return parsearColor(v);
}

function reglaDe(css: string, selector: string): Map<string, string> {
  const m = css.match(new RegExp(`(?:^|\\n)[ \\t]*${selector.replace(/[.[\]]/g, "\\$&")}\\s*\\{`));
  return m && m.index !== undefined ? declaraciones(bloque(css, m.index)) : new Map();
}

// Texto: 4,5:1. No textual (bordes de control, iconos, anillo de foco): 3:1.
const PARES_TOKENS: Array<[string, string, string, number]> = [
  ["foreground/background", "--foreground", "--background", 4.5],
  ["foreground/superficie", "--foreground", "--superficie", 4.5],
  ["texto-sobre-foco/foco", "--texto-sobre-foco", "--foco", 4.5],
  ["foco/background", "--foco", "--background", 3],
  ["peligro-texto/peligro-fondo", "--peligro-texto", "--peligro-fondo", 4.5],
  ["aviso-texto/aviso-fondo", "--aviso-texto", "--aviso-fondo", 4.5],
  ["preparativos-texto/background", "--preparativos-texto", "--background", 4.5],
  ["preparativos-borde/background", "--preparativos-borde", "--background", 3],
  ["texto-suave/background", "--texto-suave", "--background", 4.5],
  ["texto-suave/superficie", "--texto-suave", "--superficie", 4.5],
  // --borde es decorativo (tokens.json): los controles se distinguen por su texto o relleno, no solo por el borde.
  ...["manana-temprano", "manana", "comida", "tarde", "cena", "noche"].map(
    (f): [string, string, string, number] => [`franja-${f}`, `--franja-${f}-texto`, `--franja-${f}-fondo`, 4.5],
  ),
];

// Pares que salen de una regla concreta: el color del texto y el fondo que
// de verdad tiene (el de la misma regla o, si no declara, --background).
const PARES_SELECTOR = [".atribucion-guia", ".marcador-parada", ".hora-reserva"];

function fila(par: string, modo: Modo, texto: string | null, fondo: string | null, umbral: number): FilaContraste {
  const r = texto && fondo ? ratio(texto, fondo) : null;
  return { par, modo, texto, fondo, ratio: r, umbral, cumple: r !== null && r >= umbral };
}

export function auditarCss(cssConComentarios: string): FilaContraste[] {
  // Un comentario que nombra un token («--foco: blanco…») no es una declaración.
  const css = cssConComentarios.replace(/\/\*[\s\S]*?\*\//g, "");
  const filas: FilaContraste[] = [];
  for (const modo of ["claro", "oscuro"] as const) {
    const tokens = tokensDe(css, modo);
    for (const [par, t, f, umbral] of PARES_TOKENS) {
      // Un token que el CSS aún no define no es un par que auditar.
      if (!tokens.has(t) || !tokens.has(f)) continue;
      filas.push(fila(par, modo, resolver(`var(${t})`, tokens), resolver(`var(${f})`, tokens), umbral));
    }
    for (const selector of PARES_SELECTOR) {
      const regla = reglaDe(css, selector);
      const color = regla.get("color");
      if (!color) continue;
      const fondo = regla.get("background") ?? regla.get("background-color") ?? "var(--background)";
      filas.push(fila(selector, modo, resolver(color, tokens), resolver(fondo, tokens), 4.5));
    }
  }
  return filas;
}
