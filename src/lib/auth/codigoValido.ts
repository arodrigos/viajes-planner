// El nº de dígitos del código de acceso lo decide Supabase Auth (ajuste del
// proyecto), no este producto -- caso real de una incidencia anterior: el
// proyecto DEV real emite 8, la documentación de Supabase (y esta pila local)
// cita 6 como valor por defecto. Un solo sitio de verdad para cliente y
// servidor, en vez de dos regex iguales que alguien puede dejar de sincronizar.
export const CODIGO_VALIDO = /^\d{6,10}$/;

// Se acepta pegar «48 21 39» o «482-139\n» tal como lo copia el correo. Solo
// dígitos ASCII (\d no casa con los de ancho completo) y tope igual al del
// campo, para que un texto pegado de 500 caracteres no llegue al servidor.
export function normalizarCodigo(texto: string): string {
  return texto.replace(/\D/g, "").slice(0, 10);
}
