// Cabecera Server-Timing por fase: el primer byte de las rutas autenticadas
// tiene un suelo de ~1,2 s y esto deja ver desde fuera en qué fase se va
// (sesión, rol, lecturas) sin leer los logs de la función. Solo duraciones.
export function cronometro(ahora: () => number = () => performance.now()) {
  let ultimo = ahora();
  const fases: string[] = [];
  return {
    marcar(nombre: string) {
      const t = ahora();
      fases.push(`${nombre};dur=${(t - ultimo).toFixed(1)}`);
      ultimo = t;
    },
    cabecera: () => fases.join(", "),
  };
}
