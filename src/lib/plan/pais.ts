// Los festivos (PH/SH) dependen del país. El resolutor guarda el código ISO que
// devuelve Nominatim en cada sitio; el del día es el más repetido entre sus
// paradas, para las que no lo traen (sitios propios, planes anteriores).
export function paisDelDia(paradas: readonly { lugar?: { etiquetas: { codigo_pais?: string } } }[]): string | undefined {
  const cuenta = new Map<string, number>();
  for (const p of paradas) {
    const c = p.lugar?.etiquetas.codigo_pais?.trim().toLowerCase();
    if (c) cuenta.set(c, (cuenta.get(c) ?? 0) + 1);
  }
  // En empate gana el primero que apareció: el resultado no depende del azar.
  let mejor: string | undefined;
  for (const [c, n] of cuenta) if (mejor === undefined || n > (cuenta.get(mejor) ?? 0)) mejor = c;
  return mejor;
}
