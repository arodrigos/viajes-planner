// Máquina de estados del sondeo de /trabajos/[id]. No toca el DOM ni `fetch`:
// el componente le pasa la consulta y los eventos (visibilidad, red), y el
// reloj se inyecta para probarla sin esperas reales.

export type ResultadoConsulta =
  | { tipo: "ok"; estado: string }
  | { tipo: "http"; status: number }
  | { tipo: "red" };

export type AvisoSondeo = "sin-conexion" | "servidor" | null;
// Por qué se dejó de consultar: un estado terminal del trabajo o 401/404.
export type MotivoParada = "completado" | "fallido" | "caducado" | "sesion-caducada" | "no-existe";

export interface RelojSondeo {
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export interface OpcionesSondeo {
  consultar: () => Promise<ResultadoConsulta>;
  reloj: RelojSondeo;
  alTerminar: (motivo: MotivoParada) => void;
  alCambiarAviso?: (aviso: AvisoSondeo) => void;
  // [0, 1): inyectable para que el jitter sea determinista en los tests.
  aleatorio?: () => number;
}

export const ESPERA_NORMAL_MS = 3000;
// Tras el error número k (k ≥ 1) se espera ESPERAS_ERROR_MS[min(k, 5) - 1].
export const ESPERAS_ERROR_MS = [3000, 6000, 12000, 24000, 30000] as const;
export const JITTER = 0.2;
// A partir de tres 5xx seguidos el aviso deja de ser «sin conexión»: la red va bien y falla el servidor.
export const SEGUIDOS_PARA_AVISO_SERVIDOR = 3;

const TERMINALES = new Set(["completado", "fallido", "caducado"]);

export interface Sondeo {
  iniciar(): void;
  detener(): void;
  visibilidad(visible: boolean): void;
  enLinea(): void;
  aviso(): AvisoSondeo;
}

export function crearSondeo(opciones: OpcionesSondeo): Sondeo {
  const { consultar, reloj, alTerminar, alCambiarAviso } = opciones;
  const aleatorio = opciones.aleatorio ?? Math.random;
  let temporizador: unknown = null;
  let enVuelo = false;
  let parado = true;
  let visible = true;
  let errores = 0;
  let cincoXXSeguidos = 0;
  let aviso: AvisoSondeo = null;

  function ponerAviso(nuevo: AvisoSondeo) {
    if (nuevo === aviso) return;
    aviso = nuevo;
    alCambiarAviso?.(nuevo);
  }

  function esperaMs(): number {
    const base = errores === 0 ? ESPERA_NORMAL_MS : ESPERAS_ERROR_MS[Math.min(errores, ESPERAS_ERROR_MS.length) - 1];
    return Math.round(base * (1 - JITTER + 2 * JITTER * aleatorio()));
  }

  function cancelar() {
    if (temporizador !== null) reloj.clearTimeout(temporizador);
    temporizador = null;
  }

  function programar(ms: number) {
    cancelar();
    if (parado || !visible) return;
    temporizador = reloj.setTimeout(() => {
      temporizador = null;
      void ronda();
    }, ms);
  }

  function parar(motivo: MotivoParada) {
    parado = true;
    cancelar();
    ponerAviso(null);
    alTerminar(motivo);
  }

  async function ronda() {
    if (parado || !visible || enVuelo) return;
    enVuelo = true;
    let r: ResultadoConsulta;
    try {
      r = await consultar();
    } catch {
      r = { tipo: "red" };
    } finally {
      enVuelo = false;
    }
    if (parado) return;
    if (r.tipo === "ok") {
      errores = 0;
      cincoXXSeguidos = 0;
      ponerAviso(null);
      if (TERMINALES.has(r.estado)) return parar(r.estado as MotivoParada);
    } else if (r.tipo === "http" && r.status === 401) {
      return parar("sesion-caducada");
    } else if (r.tipo === "http" && r.status === 404) {
      return parar("no-existe");
    } else if (r.tipo === "red") {
      errores++;
      cincoXXSeguidos = 0;
      ponerAviso("sin-conexion");
    } else {
      errores++;
      cincoXXSeguidos++;
      ponerAviso(cincoXXSeguidos >= SEGUIDOS_PARA_AVISO_SERVIDOR ? "servidor" : null);
    }
    programar(esperaMs());
  }

  // Consulta «enseguida»: 0 ms de reloj, no una llamada directa, para que
  // dos eventos juntos (visible + online) se fundan en una sola consulta.
  function ahora() {
    if (parado || !visible || enVuelo) return;
    programar(0);
  }

  return {
    iniciar() {
      parado = false;
      ahora();
    },
    detener() {
      parado = true;
      cancelar();
    },
    visibilidad(v) {
      visible = v;
      if (v) ahora();
      else cancelar();
    },
    enLinea: ahora,
    aviso: () => aviso,
  };
}
