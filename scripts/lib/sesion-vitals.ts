import type { BrowserContextOptions } from "@playwright/test";

type EstadoSesion = Exclude<BrowserContextOptions["storageState"], string | undefined>;

// La preview de dev está tras la protección de Vercel: sin su cookie el
// navegador mide la página de login de Vercel y no la app. Para «sin sesión» se
// parte de sesion.json y se deja solo lo de Vercel (_vercel*): la sesión de
// Supabase y el almacenamiento local se van.
export function sinSesionDeApp(estado: EstadoSesion): EstadoSesion {
  return { cookies: estado.cookies.filter((c) => c.name.startsWith("_vercel")), origins: [] };
}
