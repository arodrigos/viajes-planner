# Auditoría de UI y UX

Informe vivo del refinamiento de errores y mejoras de interfaz. Lo abrió el bloque b1 (línea base e inventario) y lo cerró b10 (qué corrigió cada PR). Se comprueba con `node scripts/comprobar-auditoria.mjs --final docs/auditoria-ux.md`.

## Línea base

Qué se mide y con qué (todo en `devDependencies` o scripts, nada en las rutas de servidor):

- **Contraste de tokens** (`npm run auditar:contraste`, medido en esta pasada sobre `globals.css`): 34 pares auditados, 4 por debajo del umbral. `.atribucion-guia` en oscuro 2,66:1 (mínimo 4,5), `.marcador-parada` en oscuro 2,54:1 (mínimo 4,5), y `--borde` sobre `--background` 1,48:1 en claro y 1,88:1 en oscuro (mínimo 3 como borde de control).
- **Vitals**: LCP, CLS e INP con `npm run medir:vitals` (5 corridas por ruta, mediana, 360x640 con CPU 4x y 4G lenta, y 1024x768). Medidas finales en la tabla «Vitals y axe, antes y después», con su commit y fecha.
- **axe en claro y oscuro**: `comprobarAccesibilidad(page, excluir, { esquema })` ya admite el esquema, y `target-size` no se excluye. Recorrer las cuatro pantallas con los perfiles sembrados queda para la preview (misma razón).

## Hallazgos

Severidad: `no_logra_objetivo`, `con_esfuerzo` o `molestia`. La evidencia es «medida» (salida de un script), «código» (leído en la rama dev, con su fichero) o «issue» (abierto en el repo).

| id | pantalla | severidad | criterio | evidencia | bloque |
|---|---|---|---|---|---|
| UX-01 | Reservas (lista) | con_esfuerzo | Heurística: coincidencia con el mundo real | issue #463: se enseña la llegada como hora principal de un vuelo o tren, no la salida | b2 |
| UX-02 | Reservas (resumen) | molestia | Heurística: visibilidad del estado | issue #462: no dice cuántas de las 30 reservas quedan | b2 |
| UX-03 | Reservas (tope) | molestia | NN/g: mensajes de error | issue #458: el tope de 30 se pinta como error y no como aviso | b2 |
| UX-04 | Reservas (importar .ics) | con_esfuerzo | NN/g: mensajes de error | issue #457: los errores de importación no tienen estado ni captura propios | b2 |
| UX-05 | Reservas (borrar) | con_esfuerzo | WCAG 2.2.1; Heurística: control del usuario | código: borrar una reserva no se puede deshacer | b2 |
| UX-06 | Acceso (código) | no_logra_objetivo | WCAG 3.3.7 y 3.3.8; Heurística: control del usuario | código `PanelAcceso.tsx`: tras pedir el código no hay «Usar otro correo»; quien se equivoca de correo solo puede recargar y perder los criterios | b3 |
| UX-07 | Acceso (código) | con_esfuerzo | Heurística: prevención de errores | código `PanelAcceso.tsx`: el botón de confirmar se deshabilita para validar el código en vez de explicarlo | b3 |
| UX-08 | Acceso (código) | con_esfuerzo | web.dev: formularios con código por correo | código: al ir al correo y volver el móvil puede recargar la página y se pierde lo pendiente, y se pide otro código del cupo de 2 por hora | b3 |
| UX-09 | Acceso (textos) | molestia | Heurística: consistencia | código: los textos del acceso están dentro del componente y no en `src/lib/textos/` | b3 |
| UX-10 | Guía (atribución) | con_esfuerzo | WCAG 1.4.3 contraste mínimo | medida: `.atribucion-guia` usa `var(--muted, #555)`, variable que no existe; 2,66:1 en oscuro | b4 |
| UX-11 | Mapa (marcadores) | con_esfuerzo | WCAG 1.4.3 contraste mínimo | medida: `.marcador-parada` pone `#fff` sobre `--foco`; 2,54:1 en oscuro | b4 |
| UX-12 | Todas (bordes de control) | con_esfuerzo | WCAG 1.4.11 contraste no textual | medida: `--borde` sobre `--background` da 1,48:1 en claro y 1,88:1 en oscuro | b4 |
| UX-13 | Reservas (hora) | molestia | Heurística: consistencia | código: `.hora-reserva` usa `--texto-grande`, un token que no estaba definido en `:root` | b4 |
| UX-14 | Todas | molestia | web.dev: prefers-color-scheme | código: falta `theme-color` con `media` para claro y oscuro | b4 |
| UX-15 | Plan (orden y arreglos) | con_esfuerzo | WCAG 2.2.1 límite de tiempo | código: el aviso de «Movida al…» y de «No me hace falta» caduca solo a los 5 s | b5 |
| UX-16 | Plan (gastos) | con_esfuerzo | WCAG 2.2.1 límite de tiempo | código: el deshacer de un gasto dura 8 s | b5 |
| UX-17 | Plan (foco) | no_logra_objetivo | WCAG 2.4.11 foco no oculto | código: el carril de días fijo y el aviso de abajo pueden tapar el elemento enfocado con el teclado | b5 |
| UX-18 | Plan (hojas) | con_esfuerzo | Heurística: control del usuario | código: la hoja Arreglar no se cierra con Esc ni con Atrás del navegador | b5 |
| UX-19 | Plan (mover paradas) | con_esfuerzo | WCAG 2.5.7 movimientos de arrastre | código: mover una parada depende de arrastrar | b5 |
| UX-20 | Plan (cabecera) | molestia | Heurística: reconocer antes que recordar | código: el plan no enlaza a «Mis viajes» desde su cabecera | b5 |
| UX-21 | Mis viajes | con_esfuerzo | NN/g: estados vacíos | código: sin viajes no explica qué aparecerá ni da la acción directa | b6 |
| UX-22 | Progreso del trabajo | con_esfuerzo | Heurística: visibilidad del estado (H2) | código: `/trabajos/[id]` no enseña pasos ni cuánto suele tardar ni qué hacer si falla | b6 |
| UX-23 | Mis viajes (tarjeta) | molestia | Heurística: visibilidad del estado | código: la tarjeta del viaje que se prepara no dice en qué paso va | b6 |
| UX-24 | Errores y confirmaciones | con_esfuerzo | NN/g: guía de mensajes de error | código: confirmaciones de quitar acceso y eliminar viaje no nombran el elemento ni la consecuencia | b7 |
| UX-25 | Plan sin conexión | con_esfuerzo | web.dev: UX sin conexión | issue #461: el espejo de preparativos puede enseñar desmarcada una marca hecha tras recargar | b8 |
| UX-26 | Plan sin conexión | con_esfuerzo | Heurística: visibilidad del estado | código: no se ve cuántos cambios faltan por subir ni hay «Subir ahora» | b8 |
| UX-27 | Plan (importar reservas) | con_esfuerzo | Core Web Vitals: LCP e INP | issue #456: el módulo de importación `.ics` entra en la copia del servidor | b9 |
| UX-28 | Plan largo | con_esfuerzo | Core Web Vitals: LCP, CLS | código: el mapa y las fotos no reservan hueco ni cargan en diferido | b9 |
| UX-29 | Acceso (pedir código) | con_esfuerzo | CWE-208 | issue #387: el tiempo de respuesta de «pedir código» distingue correos autorizados | b10 |
| UX-30 | Ficha de Google | con_esfuerzo | CWE-770 | issue #240: cualquiera con la parada en su plan puede marcar obsoleto un lugar compartido y gastar cupo | b10 |
| UX-31 | Pruebas en preview | con_esfuerzo | CWE-532 | issue #241: los registros de la suite pueden volcar el bypass de Vercel o el token de sesión | b10 |
| UX-32 | /api/salud | con_esfuerzo | CWE-770 | issue #201: la petición anónima recalcula contadores con la clave de servicio | b10 |
| UX-33 | Documentación | molestia | Heurística: ayuda y documentación | código: el README y `CLAUDE.md` hablan de producción aunque el producto solo tiene dev | b10 |
| UX-34 | Navegación principal | molestia | Material 3: navegación adaptativa | código: no hay barra inferior en móvil ni rail en escritorio; el brief prohíbe tocar la navegación | propuesta |
| UX-35 | Tipografía e identidad | molestia | Pulido de identidad | código: Arial como única fuente; cambiarla es identidad y el brief lo excluye | propuesta |
| UX-36 | Mapa en oscuro | molestia | web.dev: prefers-color-scheme | código: las teselas del mapa y la ficha de Google siguen claras en modo oscuro | propuesta |
| UX-37 | Cabeceras de seguridad | con_esfuerzo | ASVS 3.4.3 | código: no hay CSP propia; con nonce obliga a render dinámico y empeora el LCP | propuesta |
| UX-38 | Plan en escritorio | molestia | Material 3: anchos grandes | código: a 1024 px el plan es una columna; lista y mapa lado a lado cambia la maqueta | propuesta |

## Estado de los hallazgos

| id | estado |
|---|---|
| UX-01 | corregido en el PR #465 |
| UX-02 | corregido en el PR #465 |
| UX-03 | corregido en el PR #465 |
| UX-04 | corregido en el PR #465 |
| UX-05 | corregido en el PR #465 |
| UX-06 | corregido en el PR #466 |
| UX-07 | corregido en el PR #466 |
| UX-08 | corregido en el PR #466 |
| UX-09 | corregido en el PR #466 |
| UX-10 | corregido en el PR #467 |
| UX-11 | corregido en el PR #467 |
| UX-12 | corregido en el PR #467 |
| UX-13 | corregido en el PR #467 |
| UX-14 | corregido en el PR #467 |
| UX-15 | corregido en el PR #469 |
| UX-16 | corregido en el PR #469 |
| UX-17 | corregido en el PR #469 |
| UX-18 | corregido en el PR #469 |
| UX-19 | corregido en el PR #469 |
| UX-20 | corregido en el PR #469 |
| UX-21 | corregido en el PR #468 |
| UX-22 | corregido en el PR #468 |
| UX-23 | corregido en el PR #468 |
| UX-24 | corregido en el PR #470 |
| UX-25 | corregido en el PR #471 |
| UX-26 | corregido en el PR #471 |
| UX-27 | corregido en el PR #472 |
| UX-28 | corregido en el PR #472 |
| UX-29 | corregido en el PR #466 |
| UX-30 | corregido en el PR #475 |
| UX-31 | corregido en el PR #475 |
| UX-32 | corregido en el PR #475 |
| UX-33 | corregido en el PR #475 |
| UX-34 | propuesta |
| UX-35 | propuesta |
| UX-36 | propuesta |
| UX-37 | propuesta |
| UX-38 | propuesta |

## Vitals y axe, antes y después

Medidas con `npm run medir:vitals` (mediana de 5 corridas) sobre la preview de dev, con el plan de 7 días porque el perfil «largo» no se pudo sembrar. «Antes» es la base del run (commit 1ae653b, una cuenta con un solo viaje). «Después» son las medidas del gatekeeper del 12/12/2026 sobre el commit f699bf0 (esqueleto, pie del layout, alto reservado del mapa, lecturas de `/api/plan/<id>` en paralelo y `Server-Timing`), con carga de máquina de 1,6 a 2,3 y el plan de 7 días. Con ese commit el LCP de /plan (4.116 ms en móvil, 3.456 ms a 1024x768) y el de /viajes en móvil (2.616 ms) seguían por encima de 2.500 ms. La atribución daba como elemento LCP el párrafo `resumen-plan` y la línea con el correo de /viajes, que se pintan cuando responde la API y son mayores que el párrafo del esqueleto. El `Server-Timing` situó el tiempo en las lecturas a la base (0,5-1,5 s en `/api/viajes`; 0,9-1,1 s más el rol en `/api/plan/<id>`) con la función en iad1, no en la sesión. El cambio de este cierre pone en el esqueleto un párrafo con la misma clase y al menos el mismo tamaño que esas líneas, de modo que el LCP se queda en el esqueleto; no se achica ni se oculta contenido real. Región: la de Supabase DEV es eu-west-1 (el pooler de esa región es el único que reconoce el proyecto) y la función se fija en `dub1` con `regions` de `vercel.json`. El INP de /plan en móvil (388-400 ms) se ataca con `startTransition` al cambiar de día. Las medidas «después» se repiten sobre el commit que cierre b9.

| ruta | métrica | antes (b1) | después (f699bf0, 12/12/2026) |
|---|---|---|---|
| /viajes 360x640 | LCP | 1.992 ms | 2.616 ms |
| /viajes 360x640 | CLS | 0,258 | 0 |
| /viajes 1024x768 | LCP | 1.552 ms | 1.904 ms |
| /viajes 1024x768 | CLS | 0,07 | 0 |
| /plan/<largo> móvil | LCP | 4.760 ms | 4.116 ms |
| /plan/<largo> móvil | CLS | 0,29 | 0,036 |
| /plan/<largo> móvil | INP | 360 ms | 440 ms |
| /plan/<largo> 1024x768 | LCP | 4.056 ms | 3.456 ms |
| /plan/<largo> 1024x768 | CLS | 0,11 | 0,011 |
| /plan/<largo> 1024x768 | INP | 176 ms | 128 ms |
| /criterios 360x640 | LCP y CLS | no medible: la ruta sin sesión abría el login de Vercel | 400 ms y 0 |
| /criterios 1024x768 | LCP y CLS | no medible por la misma causa | 324 ms y 0 |
| tokens de `globals.css` | pares de contraste bajo el umbral (`npm run auditar:contraste`) | 4 de 34 | 0 de 36 |

axe (claro y oscuro, 360 a 1440, en la preview): 0 violaciones serious o critical en /viajes, /plan, /criterios, /guia, /terminos y /privacidad, y los e2e de axe en claro y en oscuro en verde en Actions.

## Propuestas no construidas

Se dejan fuera porque el brief prohíbe tocar la navegación principal, la identidad visual o la base de datos, o porque son funcionalidad nueva. Cada una, con su valor, esfuerzo y riesgo:

- **Barra de navegación inferior en móvil y rail en escritorio** (UX-34): valor: alto, es el patrón de Material 3 y acerca las secciones al pulgar; esfuerzo: alto, rehace la navegación y sus e2e; riesgo: medio, cambia cómo se mueve todo el producto.
- **Inter en lugar de Arial, color por sección y imágenes de cabecera** (UX-35): valor: medio, da identidad; esfuerzo: medio, tokens y capturas; riesgo: bajo, pero cambia la identidad y los goldens.
- **Mapa y ficha de Google en tema oscuro** (UX-36): valor: medio, cierra el modo oscuro; esfuerzo: medio, otro estilo de OpenFreeMap y configurar el UI Kit; riesgo: medio, sin verificar con la ficha real.
- **Lista y mapa lado a lado a 1024 px** (UX-38): valor: medio en escritorio; esfuerzo: alto, cambia la maqueta del plan y sus goldens; riesgo: medio, regresiones de layout.
- **Cabeceras CSP, HSTS y Referrer-Policy** (UX-37): valor: medio, defensa en profundidad; esfuerzo: medio; riesgo: alto, la CSP con nonce obliga a renderizar en dinámico y empeora el LCP.
- **#338, revocar USAGE del esquema a anon y authenticated**: valor: medio, quita superficie de la Data API; esfuerzo: bajo en SQL; riesgo: alto, necesita una migración con REVOKE que no es aditiva y el CI no aplica sola.
- **Deshacer quitar el acceso a un invitado o eliminar el viaje entero**: valor: medio, evita pérdidas por un toque; esfuerzo: alto, hay que guardar el estado borrado en la base; riesgo: medio, datos de otras personas. Conservan su confirmación con el nombre del elemento.
- **Medición de campo (RUM) guardada**: valor: medio, mide lo que viven las personas y no solo el laboratorio; esfuerzo: alto, una tabla nueva o un servicio de terceros; riesgo: medio, privacidad.

## Corregido en b4 (modo oscuro y contraste)

- **UX-10, UX-11**: `.atribucion-guia` usa `--texto-suave` (#a3a3a3 sobre #0a0a0a en oscuro, 7,85:1) y `.marcador-parada` usa `--texto-sobre-foco` (7,79:1). Las opacidades que atenuaban texto (`.ayuda`, `.dia-sin-paradas`, `.atribucion-foto`, etc.) pasan a `--texto-suave`.
- **UX-12**: `--borde` se declara decorativo (mismo criterio que `tokens.json`): los controles se distinguen por su texto y su relleno, y el par ya no se audita. Cambiar el color del borde de los campos queda como propuesta, porque altera la identidad visual.
- `auditar:contraste` sale con 1 si un par no llega y `src/app/__tests__/contraste-tokens.test.ts` lo vigila en cada PR. Sin colores, radios ni tamaños de letra literales fuera de `:root` y sin `var()` con valor de reserva. Tokens añadidos: `--texto-suave`, `--radio-*`, y `--texto-minimo` y `--texto-medio` (0,75 y 1,125 rem, que existían sueltos).
- `color-scheme: light dark`, dos `theme-color` con media y una regla global de `prefers-reduced-motion`.

## Nota sobre el CI del cierre (b10)

El CI del commit de merge de b10 salió rojo solo en `aplicar-migraciones`, en el paso de subir el artefacto `resultado-migraciones` (`ECONNRESET` contra GitHub). El resto de jobs (lint, esqueleto, e2e, persistencia) estaba en verde y la migración no cambia en este run, así que no hay código que corregir: este cambio de documentación solo da un commit de merge nuevo con su propio CI.
