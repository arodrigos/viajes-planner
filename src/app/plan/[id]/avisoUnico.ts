import { useCallback, useEffect, useRef, useState } from "react";

// Invariante b5-ac2: como mucho un aviso con «Deshacer» a la vez en el plan.
// Orden, arreglos, reservas, preparativos y gastos guardan su aviso en estados
// propios, así que este gestor común es el único sitio que sabe cuál está
// abierto y cierra el anterior cuando otro origen abre el suyo.
let vigente: (() => void) | null = null;

export function abrirAvisoUnico(cerrar: () => void): void {
  const previo = vigente;
  // Se fija antes de cerrar el previo: su cierre llama a liberar y no debe
  // dejar el gestor sin aviso vigente.
  vigente = cerrar;
  if (previo && previo !== cerrar) previo();
}

export function liberarAvisoUnico(cerrar: () => void): void {
  if (vigente === cerrar) vigente = null;
}

// El origen registra su cerrarAviso con `registrar`: se lee al llamarlo, no
// al registrarlo, así la identidad que ve el gestor es estable aunque el origen
// recree su función en cada render (y evita la dependencia circular con mostrarAviso).
export function useAvisoUnico(): { abrir: () => void; soltar: () => void; registrar: (cerrar: () => void) => void } {
  const cierre = useRef<() => void>(() => {});
  const [propio] = useState(() => () => cierre.current());
  useEffect(() => () => liberarAvisoUnico(propio), [propio]);
  const abrir = useCallback(() => abrirAvisoUnico(propio), [propio]);
  const soltar = useCallback(() => liberarAvisoUnico(propio), [propio]);
  const registrar = useCallback((cerrar: () => void) => {
    cierre.current = cerrar;
  }, []);
  return { abrir, soltar, registrar };
}

// Solo para pruebas: cada test parte sin aviso vigente.
export function reiniciarAvisoUnico(): void {
  vigente = null;
}
