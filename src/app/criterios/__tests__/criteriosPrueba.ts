import type { CriteriosViaje } from "@/lib/criterios/tipos";

export const CRITERIOS_PRUEBA: CriteriosViaje = {
  destino_o_tipo: "Oporto",
  fechas: { modo: "epoca", epoca: "otoño" },
  dias: 3,
  personas: [{ edad: 30 }, { edad: 30 }, { edad: 6 }],
  perfil: "familiar",
  presupuesto_eur: 1000,
};
