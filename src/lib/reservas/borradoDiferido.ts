// Borrado con deshacer sin temporizador: la reserva se quita de la pantalla al
// momento, pero el DELETE solo sale cuando el aviso se cierra, llega otra acción
// de cambio o la página se oculta. Un único punto de envío (`cerrar`) garantiza
// que cada reserva borrada genera exactamente un DELETE, y deshacer ninguno.
export interface ColaBorrados {
  borrar(id: string): void;
  deshacer(): string | null;
  cerrar(): void;
  readonly pendiente: string | null;
}

export function crearColaBorrados(enviar: (id: string) => void): ColaBorrados {
  let pendiente: string | null = null;
  const cola: ColaBorrados = {
    borrar(id) {
      // Un solo aviso a la vez: la acción nueva cierra (y envía) la anterior.
      cola.cerrar();
      pendiente = id;
    },
    deshacer() {
      const id = pendiente;
      pendiente = null;
      return id;
    },
    cerrar() {
      if (pendiente === null) return;
      const id = pendiente;
      pendiente = null;
      enviar(id);
    },
    get pendiente() {
      return pendiente;
    },
  };
  return cola;
}
