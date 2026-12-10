// #241: el repo es público y los logs de Playwright o de los scripts de medida
// pueden volcar cabeceras. Esta es la única definición de «qué es una fuga».
const PATRONES: ReadonlyArray<[string, RegExp]> = [
  ["vercel-jwt", /_vercel_jwt=/i],
  ["vercel-bypass", /x-vercel-protection-bypass/i],
  // El ref del proyecto Supabase varía por entorno; «auth-token» suelto no cuenta.
  ["sb-auth-token", /sb-[a-z0-9]+-auth-token/i],
];

function decodificar(texto: string): string {
  let t = texto;
  for (let i = 0; i < 3; i++) {
    const sinEscapes = t.replace(/\\u([0-9a-f]{4})/gi, (_m, h: string) => String.fromCharCode(parseInt(h, 16)));
    try {
      t = decodeURIComponent(sinEscapes);
    } catch {
      // Un «%» suelto no es una codificación: se sigue con lo que hay.
      t = sinEscapes;
    }
  }
  return t;
}

// Los logs de Playwright parten las líneas largas con «\n  - »: se unen antes de
// buscar, tanto los saltos reales como los escapados en un JSON.
function unirLineas(texto: string): string {
  return texto.replace(/(?:\\r|\\n|\r|\n)(?:[ \t]*-[ \t]+|[ \t]+)?/g, "");
}

export function detectarFugas(texto: string): string[] {
  const normalizado = unirLineas(decodificar(texto));
  return PATRONES.filter(([, patron]) => patron.test(normalizado)).map(([nombre]) => nombre);
}

// El mensaje nombra el tipo de fuga y nunca copia el valor.
export function asegurarSinFugas(texto: string, origen: string): void {
  const fugas = detectarFugas(texto);
  if (fugas.length > 0) throw new Error(`Fuga de credenciales en ${origen}: ${fugas.join(", ")}`);
}
