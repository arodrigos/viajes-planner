import "server-only";
import { spawn } from "node:child_process";
import { EJECUTOR_GRACIA_KILL_MS, EJECUTOR_TIMEOUT_MS } from "./config";
import { construirInvocacion, type Invocacion, type OpcionesInvocacion } from "./invocacion";
import { LimiteDeUsoAlcanzado, TiempoAgotadoEjecutor, type EjecutorModelo, type ResultadoInvocacion } from "./ejecutorModelo";

// trabajador-ac4 (b), incertidumbre declarada (ver entregable,
// desviaciones): la documentación de Claude Code confirma el tipo
// SessionRateLimit (kind, percentUsed, resetsAt) para sesiones
// interactivas, pero no un formato estable para esta señal en modo no
// interactivo ('-p --output-format json'). Sin esa confirmación, reconoce
// el límite por el texto del mensaje Y por una hora de reinicio ISO-8601
// explícita en él; si falta cualquiera de las dos, no arriesga a inventar
// una hora de reinicio y cae al camino de error genérico de abajo — el
// trabajo queda 'fallido' con motivo, no perdido en silencio.
const PATRON_LIMITE_DE_USO = /usage limit|rate limit|límite de uso/i;
const PATRON_HORA_ISO = /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z/;

function limiteDeUsoDesde(texto: string): LimiteDeUsoAlcanzado | null {
  if (!PATRON_LIMITE_DE_USO.test(texto)) return null;
  const horaReinicio = texto.match(PATRON_HORA_ISO)?.[0];
  // trabajador-ac5: null explícito, no un porcentaje inventado — este
  // camino (parseo de la salida de `claude -p`) nunca ha tenido de dónde
  // sacar el consumido real.
  return horaReinicio ? new LimiteDeUsoAlcanzado(horaReinicio, null) : null;
}

export interface OpcionesEjecutor {
  timeoutMs?: number;
  graciaKillMs?: number;
  // Señal de apagado del trabajador: mata igual que el timeout.
  apagado?: AbortSignal;
  // Solo para tests: sustituye al binario `claude` por un script.
  construir?: (prompt: string, opciones: OpcionesInvocacion) => Invocacion;
}

// Implementación real, para la máquina del trabajador: ejecuta `claude -p`
// en modo no interactivo bajo la sesión de su cuenta (Claude Code — Non-interactive
// mode, verificado por Diseño). '--output-format json' devuelve un único
// objeto con el campo 'result' cuando la ejecución termina con éxito.
//
// El proceso va en su propio grupo (detached) para poder matar también a sus
// nietos: matar solo al hijo los dejaba huérfanos gastando CPU y cuota. Al
// vencer el timeout: SIGTERM al grupo y, si algo sigue vivo a los
// graciaKillMs, SIGKILL. La promesa se liquida una sola vez, con el grupo ya
// muerto, para que el tick no siga con procesos vivos de fondo.
export function crearEjecutorClaudeCode(config: OpcionesEjecutor = {}): EjecutorModelo {
  return {
    invocar(prompt, opciones: OpcionesInvocacion): Promise<ResultadoInvocacion> {
      const timeoutMs = config.timeoutMs ?? EJECUTOR_TIMEOUT_MS;
      const graciaMs = config.graciaKillMs ?? EJECUTOR_GRACIA_KILL_MS;
      const invocacion = (config.construir ?? construirInvocacion)(prompt, opciones);

      return new Promise((resolve, reject) => {
        const proceso = spawn(invocacion.comando, invocacion.argumentos, {
          cwd: invocacion.cwd,
          // El entorno restringido es deliberadamente más estrecho que
          // NodeJS.ProcessEnv (nada de NODE_ENV ni demás ruido); en runtime
          // es un objeto de strings válido para spawn.
          env: invocacion.entorno as NodeJS.ProcessEnv,
          stdio: ["ignore", "pipe", "pipe"],
          detached: true,
        });

        let liquidado = false;
        let vencido = false;
        let temporizadorKill: NodeJS.Timeout | undefined;
        const senal = AbortSignal.any([AbortSignal.timeout(timeoutMs), ...(config.apagado ? [config.apagado] : [])]);

        const matarGrupo = (como: NodeJS.Signals) => {
          if (proceso.pid === undefined) return;
          try {
            process.kill(-proceso.pid, como);
          } catch {
            // ESRCH: el grupo ya no existe.
          }
        };
        const liquidar = (accion: () => void) => {
          if (liquidado) return;
          liquidado = true;
          clearTimeout(temporizadorKill);
          senal.removeEventListener("abort", alVencer);
          accion();
        };
        function alVencer() {
          if (liquidado || vencido) return;
          vencido = true;
          matarGrupo("SIGTERM");
          temporizadorKill = setTimeout(() => {
            matarGrupo("SIGKILL");
            liquidar(() => reject(new TiempoAgotadoEjecutor(timeoutMs)));
          }, graciaMs);
        }
        if (senal.aborted) alVencer();
        else senal.addEventListener("abort", alVencer, { once: true });

        let salida = "";
        let salidaError = "";
        proceso.stdout?.on("data", (fragmento: Buffer) => (salida += fragmento));
        proceso.stderr?.on("data", (fragmento: Buffer) => (salidaError += fragmento));

        proceso.on("error", (error) => liquidar(() => reject(error)));
        // El hijo ya murió tras el SIGTERM: lo que quede del grupo (nietos
        // que ignoran la señal) se remata sin esperar la gracia, y no hay que
        // esperar a 'close', que no llega mientras un nieto tenga el pipe.
        proceso.on("exit", () => {
          if (!vencido) return;
          matarGrupo("SIGKILL");
          liquidar(() => reject(new TiempoAgotadoEjecutor(timeoutMs)));
        });
        proceso.on("close", (codigo) => {
          if (vencido) return;
          liquidar(() => {
            const limite = limiteDeUsoDesde(`${salida}\n${salidaError}`);
            if (limite) {
              reject(limite);
              return;
            }
            if (codigo !== 0) {
              reject(new Error(`claude terminó con código ${codigo}: ${salidaError || salida}`));
              return;
            }
            try {
              const objeto = JSON.parse(salida) as { result?: string };
              if (typeof objeto.result !== "string") {
                reject(new Error("La respuesta de claude no trae el campo 'result'"));
                return;
              }
              resolve({ texto: objeto.result });
            } catch {
              reject(new Error("La salida de claude no es JSON válido"));
            }
          });
        });
      });
    },
  };
}

export const ejecutorClaudeCode: EjecutorModelo = crearEjecutorClaudeCode();
