// Aprovecha el nombre que lleva un enlace de Google Maps pegado, solo leyendo el
// texto: nunca se hace una petición ni se sigue la URL (SSRF, brief de P7). De
// un enlace solo sale el nombre; la URL no se guarda en ningún sitio.
import { NOMBRE_MAX, NOMBRE_MIN, longitud } from "@/lib/plan/sitiosPropios";

export type ResultadoEnlace = { nombre: string } | { rechazo: "enlace-corto" | "enlace-sin-nombre" } | null;

const SIN_NOMBRE = { rechazo: "enlace-sin-nombre" } as const;
// Esquemas que, escritos al principio de la línea, la hacen pasar por enlace:
// así «Museo: Prado» sigue siendo un nombre y «javascript:…» se rechaza.
const ES_ENLACE = /^(https?:\/\/|(javascript|vbscript|data|file|ftp|blob):)/i;
const COORDENADAS = /^-?\d+(\.\d+)?\s*,\s*-?\d+(\.\d+)?$/;
const HOST_GOOGLE = /^(www\.|maps\.)?google\.[a-z]{2,3}(\.[a-z]{2})?$/;

function limpiar(texto: string): string | null {
  let decodificado: string;
  try {
    decodificado = decodeURIComponent(texto.replace(/\+/g, " "));
  } catch {
    return null;
  }
  const nombre = decodificado.replace(/[\u0000-\u001f\u007f-\u009f\s]+/g, " ").trim().normalize("NFC");
  const n = longitud(nombre);
  if (n < NOMBRE_MIN || n > NOMBRE_MAX || nombre.includes("://") || COORDENADAS.test(nombre)) return null;
  return nombre;
}

export function extraerDeEnlace(linea: string): ResultadoEnlace {
  const texto = linea.trim();
  if (!ES_ENLACE.test(texto)) return null;
  let url: URL;
  try {
    url = new URL(texto);
  } catch {
    return SIN_NOMBRE;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return SIN_NOMBRE;
  const host = url.hostname.toLowerCase();
  if (host === "maps.app.goo.gl" || (host === "goo.gl" && url.pathname.startsWith("/maps"))) return { rechazo: "enlace-corto" };
  if (!HOST_GOOGLE.test(host)) return SIN_NOMBRE;

  let candidato: string | undefined;
  if (url.pathname.startsWith("/maps/search")) {
    // Se lee la consulta cruda: URLSearchParams sustituye un %-encoding roto por U+FFFD en vez de avisar.
    candidato = url.search.slice(1).split("&").find((p) => p.startsWith("query="))?.slice("query=".length);
  } else if (url.pathname.startsWith("/maps/place/")) {
    // Interpretación frágil: Google puede cambiar la forma de la ruta; si cambia, cae en «sin nombre».
    candidato = url.pathname.split("/")[3];
  }
  const nombre = candidato ? limpiar(candidato) : null;
  return nombre ? { nombre } : SIN_NOMBRE;
}
