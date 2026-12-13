import "server-only";
import { crearLimitador, relojReal, type Limitador, type Reloj } from "./limitador";
import { cacheSitiosMemoria, claveDestino, claveNominatim, esFalloDeCache, claveCacheSitio, normalizarClaveNombre, type CacheSitios } from "./cacheSitios";
import { normalizarNombre } from "./normalizar";
import { FalloRedCiudad, PresupuestoAgotado, type ZonaGeocodificada, type CajaDelimitadora, type CandidatoLugar, type FuenteCiudad, type FuenteLugares, type PresupuestoPeticiones } from "./tipos";
import { VERSION_RESOLUTOR_ACTUAL } from "./ciudad";
import { senalDeTiempo } from "@/lib/red/timeout";

// lug-ac3: identifica la APLICACIÓN y el repo, nunca a una persona ni a la
// familia. La versión viene del propio package.json en build; en local o
// en un entorno sin esa variable cae a "0.0.0", que sigue siendo un UA
// válido y honesto (no inventa un número).
// Exportado para que fotos.ts use el mismo User-Agent honesto (fot-ac4
// exige "el mismo User-Agent" que el resto de las fuentes abiertas).
export function userAgent(): string {
  const version = process.env.npm_package_version ?? "0.0.0";
  return `viajes-planner/${version} (+https://github.com/arodrigos/viajes-planner)`;
}

const NOMINATIM_URL = "https://nominatim.openstreetmap.org/search";
const WIKIPEDIA_SEARCH_URL = "https://es.wikipedia.org/w/api.php";

export interface OpcionesFuenteAbierta {
  fetch?: typeof fetch;
  reloj?: Reloj;
  cache?: CacheSitios;
  intervaloMinMs?: number;
  // Solo para conPresupuesto: la vista con presupuesto tiene que compartir el
  // MISMO limitador (una sola petición en vuelo y 1.100 ms entre ellas).
  limitador?: Limitador;
}

interface ResultadoNominatim {
  osm_type: string;
  osm_id: number;
  lat: string;
  lon: string;
  category?: string;
  class?: string;
  type: string;
  addresstype?: string;
  name?: string;
  display_name: string;
  namedetails?: Record<string, string>;
  extratags?: Record<string, string>;
  address?: {
    road?: string;
    house_number?: string;
    postcode?: string;
    city?: string;
    town?: string;
    village?: string;
    municipality?: string;
    state_district?: string;
    county?: string;
    borough?: string;
    city_district?: string;
    suburb?: string;
    state?: string;
    region?: string;
    country_code?: string;
  };
  boundingbox: [string, string, string, string];
}

// Solo se guarda lo que parece una fecha ISO (parcial): el campo es texto
// libre de un mapa colaborativo y acaba pintado en la tarjeta.
const FECHA_ISO_PARCIAL = /^\d{4}(-\d{2}(-\d{2})?)?$/;

function fechaComprobacion(extratags: Record<string, string> | undefined): { check_date_opening_hours?: string } {
  const valor = extratags?.["check_date:opening_hours"] ?? extratags?.check_date;
  return valor && FECHA_ISO_PARCIAL.test(valor) ? { check_date_opening_hours: valor } : {};
}

// Dirección y teléfono para la hoja de impresión: texto libre de un mapa
// colaborativo, así que se recorta y se descarta lo que no es una cadena.
function textoCorto(v: unknown, max: number): string | undefined {
  return typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined;
}

function contactoImprimible(r: ResultadoNominatim): { direccion?: string; telefono?: string } {
  const a = r.address;
  const calle = [textoCorto(a?.road, 120), textoCorto(a?.house_number, 20)].filter(Boolean).join(" ");
  const poblacion = [textoCorto(a?.postcode, 20), textoCorto(a?.city ?? a?.town ?? a?.village ?? a?.municipality, 80)].filter(Boolean).join(" ");
  const direccion = [calle, poblacion].filter(Boolean).join(", ");
  const telefono = textoCorto(r.extratags?.phone ?? r.extratags?.["contact:phone"], 40);
  return { ...(direccion ? { direccion } : {}), ...(telefono ? { telefono } : {}) };
}

function aCandidatoNominatim(r: ResultadoNominatim): CandidatoLugar {
  const nombresAlternativos = Object.entries(r.namedetails ?? {})
    .filter(([clave]) => clave.startsWith("name") || clave === "alt_name" || clave === "official_name")
    .map(([, valor]) => valor);
  return {
    fuente: "osm",
    id: `osm:${r.osm_type}/${r.osm_id}`,
    url: `https://www.openstreetmap.org/${r.osm_type}/${r.osm_id}`,
    nombreFuente: r.namedetails?.name ?? r.name ?? r.display_name,
    nombresAlternativos,
    lat: Number(r.lat),
    lon: Number(r.lon),
    // Nominatim llamaba a este campo "class"; las respuestas recientes lo
    // devuelven como "category" -- se acepta cualquiera de los dos.
    categoriaOsm: r.category ?? r.class,
    tipoOsm: r.type,
    etiquetas: {
      opening_hours: r.extratags?.opening_hours,
      ...fechaComprobacion(r.extratags),
      wikipedia: r.extratags?.wikipedia,
      wikidata: r.extratags?.wikidata,
      website: r.extratags?.website,
      ...(r.address?.country_code ? { codigo_pais: r.address.country_code.toLowerCase() } : {}),
      ...contactoImprimible(r),
      ...((r.category ?? r.class) && r.type ? { clasificacion_osm: `${r.category ?? r.class}=${r.type}` } : {}),
    },
    ...(r.address ? { direccion: { ...r.address } } : {}),
  };
}

interface ResultadoBusquedaWikipedia {
  query?: {
    search?: Array<{ title: string; pageid: number }>;
  };
}

interface ResultadoCoordenadasWikipedia {
  query?: {
    pages?: Record<string, { coordinates?: Array<{ lat: number; lon: number }> }>;
  };
}

export function crearFuenteAbierta(opciones: OpcionesFuenteAbierta = {}, presupuesto?: PresupuestoPeticiones): FuenteLugares & FuenteCiudad {
  const fetchImpl = opciones.fetch ?? fetch;
  const reloj = opciones.reloj ?? relojReal;
  const cache = opciones.cache ?? cacheSitiosMemoria();
  // El límite de ritmo cubre Nominatim; Wikipedia no tiene la misma
  // política estricta de 1 req/s, pero comparte el mismo User-Agent
  // honesto y el mismo único reintento ante 429/5xx (lug-ac3).
  const limitarNominatim = opciones.limitador ?? crearLimitador(opciones.intervaloMinMs ?? 1100, reloj);

  // cpn-ac1: se llama justo antes de limitarNominatim, es decir, DESPUÉS de
  // mirar la caché -- así lo servido desde cache_sitios no gasta presupuesto.
  function reservarPeticion(): void {
    if (presupuesto && !presupuesto.consumir()) throw new PresupuestoAgotado("presupuesto de peticiones a Nominatim agotado");
  }

  async function peticionConReintento(url: string): Promise<Response | null> {
    const hacer = () => fetchImpl(url, { headers: { "User-Agent": userAgent() }, signal: senalDeTiempo() });
    try {
      let respuesta = await hacer();
      if (respuesta.status === 429 || respuesta.status >= 500) {
        await reloj.dormir(30_000);
        respuesta = await hacer();
      }
      return respuesta.ok ? respuesta : null;
    } catch {
      return null;
    }
  }

  async function geocodificarDestino(texto: string): Promise<CajaDelimitadora | null> {
    // cpn-ac1: sin caché, cada reintento de un plan repetía esta petición y
    // se comía presupuesto sin aportar nada. Solo se cachea una respuesta
    // real (con o sin resultado), nunca un fallo de red. Esta clave (espacio
    // `claveDestino`) es la del texto geocodificado, distinta de las claves
    // por ciudad efectiva que vigila ciu-ac3; el parámetro se llama `texto`
    // para que esa vigilancia siga buscando solo claves por ciudad.
    const clave = claveDestino(`v${VERSION_RESOLUTOR_ACTUAL}:${claveCacheSitio(texto)}`);
    const enCache = await cache.obtener(clave);
    if (!esFalloDeCache(enCache)) return enCache as CajaDelimitadora | null;

    const url = `${NOMINATIM_URL}?q=${encodeURIComponent(texto)}&format=jsonv2&limit=1`;
    reservarPeticion();
    const respuesta = await limitarNominatim(() => peticionConReintento(url));
    if (!respuesta) return null;
    const datos = (await respuesta.json()) as ResultadoNominatim[];
    const primero = datos[0];
    let resultado: CajaDelimitadora | null = null;
    if (primero) {
      const [minLat, maxLat, minLon, maxLon] = primero.boundingbox.map(Number);
      resultado = { minLat, maxLat, minLon, maxLon };
    }
    await cache.guardar(clave, resultado);
    return resultado;
  }

  // bar-ac4 (feedback del gatekeeper, 2026-10-04): un fallo de red (429/5xx
  // persistente o excepción) NO es una respuesta negativa legítima y no se
  // cachea -- lanzar FalloRedCiudad hace que resolverNombre deje la parada
  // en `error` (se reintenta en el siguiente tick) en vez de en
  // `no-resuelta` (congelada 30 días). Mismo trato que ya tenían
  // buscarLibre y geocodificarCiudad; reutiliza la misma clase porque el
  // significado es idéntico: "no se pudo preguntar", no "ciudad".
  async function buscarNominatim(nombre: string, cualificador: string, bbox: CajaDelimitadora): Promise<CandidatoLugar[]> {
    const clave = claveNominatim(claveCacheSitio(cualificador), normalizarClaveNombre(nombre), bbox);
    const enCache = await cache.obtener(clave);
    if (!esFalloDeCache(enCache)) return enCache as CandidatoLugar[];

    // viewbox = izquierda,arriba,derecha,abajo (lon_min,lat_max,lon_max,lat_min).
    const viewbox = `${bbox.minLon},${bbox.maxLat},${bbox.maxLon},${bbox.minLat}`;
    const url =
      `${NOMINATIM_URL}?q=${encodeURIComponent(`${nombre}, ${cualificador}`)}&format=jsonv2&limit=5` +
      `&viewbox=${viewbox}&bounded=1&extratags=1&namedetails=1&addressdetails=1&accept-language=es`;
    reservarPeticion();
    const respuesta = await limitarNominatim(() => peticionConReintento(url));
    if (!respuesta) throw new FalloRedCiudad(`no se pudo buscar «${nombre}, ${cualificador}»`);
    const candidatos = ((await respuesta.json()) as ResultadoNominatim[]).map(aCandidatoNominatim);
    await cache.guardar(clave, candidatos);
    return candidatos;
  }

  // bbox no acota la búsqueda en Wikipedia (su API de búsqueda de texto no
  // acepta una caja): el filtrado por el cualificador lo hace evaluarCandidato
  // después, con las coordenadas que sí trae cada resultado.
  async function buscarWikipedia(nombre: string, cualificador: string): Promise<CandidatoLugar[]> {
    const clave = `wikipedia:${claveCacheSitio(cualificador)}:${normalizarClaveNombre(nombre)}`;
    const enCache = await cache.obtener(clave);
    if (!esFalloDeCache(enCache)) return enCache as CandidatoLugar[];

    const urlBusqueda =
      `${WIKIPEDIA_SEARCH_URL}?action=query&list=search&format=json&srsearch=${encodeURIComponent(`${nombre} ${cualificador}`)}&srlimit=3`;
    const respuestaBusqueda = await peticionConReintento(urlBusqueda);
    const resultadosBusqueda = respuestaBusqueda ? ((await respuestaBusqueda.json()) as ResultadoBusquedaWikipedia) : null;
    const titulos = resultadosBusqueda?.query?.search?.map((r) => r.title) ?? [];
    if (titulos.length === 0) {
      await cache.guardar(clave, []);
      return [];
    }

    const urlCoordenadas =
      `${WIKIPEDIA_SEARCH_URL}?action=query&prop=coordinates&format=json&titles=${encodeURIComponent(titulos.join("|"))}`;
    const respuestaCoordenadas = await peticionConReintento(urlCoordenadas);
    const datosCoordenadas = respuestaCoordenadas ? ((await respuestaCoordenadas.json()) as ResultadoCoordenadasWikipedia) : null;
    const paginas = Object.values(datosCoordenadas?.query?.pages ?? {});

    const candidatos: CandidatoLugar[] = [];
    titulos.forEach((titulo, indice) => {
      const coordenadas = paginas[indice]?.coordinates?.[0];
      if (!coordenadas) return;
      candidatos.push({
        fuente: "wikipedia",
        id: `wikipedia:es:${titulo}`,
        url: `https://es.wikipedia.org/wiki/${encodeURIComponent(titulo.replace(/ /g, "_"))}`,
        nombreFuente: titulo,
        nombresAlternativos: [],
        lat: coordenadas.lat,
        lon: coordenadas.lon,
        etiquetas: {},
      });
    });
    await cache.guardar(clave, candidatos);
    return candidatos;
  }

  // ciu-ac1/ciu-ac2: búsqueda libre, sin viewbox -- se usa para deducir la
  // ciudad por las paradas cuando la del destino no resolvió nada.
  // ciu-ac7: un fallo de red (reintentado y agotado) lanza FalloRedCiudad
  // en vez de devolver [] -- [] es una respuesta negativa legítima
  // (Nominatim contestó "no hay nada"), que es una conclusión muy distinta
  // de "no se pudo preguntar".
  async function buscarLibre(nombre: string): Promise<CandidatoLugar[]> {
    // bar-ac4 (feedback del gatekeeper, 2026-10-04): la clave de caché lleva
    // la versión del resolutor -- sin esto, un reintento en la versión 4
    // podía leer el [] negativo que escribió la lógica rota de la versión 1
    // o 2, y el plan se volvía a sellar sin haber preguntado nada de verdad.
    const clave = `libre:v${VERSION_RESOLUTOR_ACTUAL}:${normalizarClaveNombre(nombre)}`;
    const enCache = await cache.obtener(clave);
    if (!esFalloDeCache(enCache)) return enCache as CandidatoLugar[];

    const url =
      `${NOMINATIM_URL}?q=${encodeURIComponent(nombre)}&format=jsonv2&limit=3` +
      `&addressdetails=1&accept-language=es`;
    reservarPeticion();
    const respuesta = await limitarNominatim(() => peticionConReintento(url));
    if (!respuesta) throw new FalloRedCiudad(`no se pudo buscar libremente «${nombre}»`);
    const candidatos = ((await respuesta.json()) as ResultadoNominatim[]).map(aCandidatoNominatim);
    await cache.guardar(clave, candidatos);
    return candidatos;
  }

  // ciu-ac2: la caja de un candidato a ciudad, para la verificación
  // geográfica del nivel que gana la votación (span y contención de las
  // paradas votantes). Mismo trato de fallo de red que buscarLibre.
  async function geocodificarCiudad(nombre: string): Promise<CajaDelimitadora | null> {
    // bar-ac4: misma razón que en buscarLibre -- la clave lleva la versión
    // del resolutor para que un reintento en una versión nueva no lea un
    // null cacheado por la lógica de una versión anterior.
    const clave = `ciudad:v${VERSION_RESOLUTOR_ACTUAL}:${normalizarClaveNombre(nombre)}`;
    const enCache = await cache.obtener(clave);
    if (!esFalloDeCache(enCache)) return enCache as CajaDelimitadora | null;

    // bar-ac4: alineado con buscarLibre -- sin accept-language=es, Nominatim
    // podía devolver un nombre en otro idioma que luego no empataba con el
    // texto del destino al verificar la caja.
    const url = `${NOMINATIM_URL}?q=${encodeURIComponent(nombre)}&format=jsonv2&limit=1&featureType=settlement&accept-language=es`;
    reservarPeticion();
    const respuesta = await limitarNominatim(() => peticionConReintento(url));
    if (!respuesta) throw new FalloRedCiudad(`no se pudo geocodificar la ciudad candidata «${nombre}»`);
    const datos = (await respuesta.json()) as ResultadoNominatim[];
    const primero = datos[0];
    const resultado = primero
      ? { minLat: Number(primero.boundingbox[0]), maxLat: Number(primero.boundingbox[1]), minLon: Number(primero.boundingbox[2]), maxLon: Number(primero.boundingbox[3]) }
      : null;
    await cache.guardar(clave, resultado);
    return resultado;
  }

  // dmc-ac1: el texto entero del destino, con tipo, país y caja, para saber
  // si es un país o una región. Mismo trato de fallo de red que
  // geocodificarCiudad: nunca se cachea.
  async function geocodificarZona(texto: string): Promise<ZonaGeocodificada | null> {
    const clave = `zona:v${VERSION_RESOLUTOR_ACTUAL}:${normalizarClaveNombre(texto)}`;
    const enCache = await cache.obtener(clave);
    if (!esFalloDeCache(enCache)) return enCache as ZonaGeocodificada | null;

    const url = `${NOMINATIM_URL}?q=${encodeURIComponent(texto)}&format=jsonv2&limit=1&addressdetails=1&accept-language=es`;
    reservarPeticion();
    const respuesta = await limitarNominatim(() => peticionConReintento(url));
    if (!respuesta) throw new FalloRedCiudad(`no se pudo clasificar el destino «${texto}»`);
    const primero = ((await respuesta.json()) as ResultadoNominatim[])[0];
    const resultado: ZonaGeocodificada | null = primero
      ? {
          nombre: primero.name ?? primero.display_name.split(",")[0].trim(),
          tipo: primero.addresstype ?? primero.type,
          codigo_pais: primero.address?.country_code ?? null,
          caja: {
            minLat: Number(primero.boundingbox[0]),
            maxLat: Number(primero.boundingbox[1]),
            minLon: Number(primero.boundingbox[2]),
            maxLon: Number(primero.boundingbox[3]),
          },
          punto: { lat: Number(primero.lat), lon: Number(primero.lon) },
        }
      : null;
    await cache.guardar(clave, resultado);
    return resultado;
  }

  const conPresupuesto = (nuevo: PresupuestoPeticiones) =>
    crearFuenteAbierta({ ...opciones, fetch: fetchImpl, reloj, cache, limitador: limitarNominatim }, nuevo);
  return { geocodificarDestino, buscarNominatim, buscarWikipedia, buscarLibre, geocodificarCiudad, geocodificarZona, conPresupuesto };
}

// Expuesto para que resolverPlan y los tests puedan derivar la clave de
// caché exactamente como aquí (un solo sitio que normaliza).
export { normalizarNombre };
