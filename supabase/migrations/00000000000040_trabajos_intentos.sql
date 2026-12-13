-- Que un trabajo nunca se quede «en curso» para siempre (#416, #417, #419).
-- Todo es aditivo: columnas nuevas con valor por defecto, CHECK solo sobre
-- columnas nuevas y funciones nuevas o `create or replace`. No hay tablas
-- nuevas, así que no cambian ni la RLS ni los GRANT de `trabajos`.
set search_path = viajes_planner, public, extensions;

alter table trabajos
  add column intentos integer not null default 0,
  add column max_intentos integer not null default 3,
  add column motivo_fallo text null check (
    motivo_fallo in ('tiempo-agotado', 'servicio-externo', 'modelo-fallo', 'plan-invalido', 'intentos-agotados', 'datos-invalidos')
  ),
  add column ultimo_error text null check (char_length(ultimo_error) <= 500),
  add column fallado_en timestamptz null,
  add column reintento_de uuid null references trabajos (id) on delete set null;

-- Un trabajo fallido se reintenta como mucho una vez: dos peticiones
-- simultáneas de «reintentar» crean un solo trabajo y la otra choca aquí.
create unique index trabajos_reintento_de_unico on trabajos (reintento_de) where reintento_de is not null;

-- La toma cuenta el intento (no el fallo): un proceso que muere sin marcar
-- nada también gasta intento. Si encuentra un trabajo cuyo arrendamiento ha
-- vencido y que ya agotó sus intentos, lo da por fallido en la misma
-- transacción en vez de tomarlo, y sigue con el siguiente.
create or replace function tomar_siguiente_trabajo(p_tomado_por text, p_arrendamiento_min integer)
returns setof trabajos
language plpgsql
as $$
declare
  v_id uuid;
  v_intentos integer;
  v_max integer;
begin
  loop
    v_id := null;
    select id, intentos, max_intentos into v_id, v_intentos, v_max
    from trabajos
    where estado not in ('completado', 'fallido', 'caducado')
      and (reintento_no_antes_de is null or reintento_no_antes_de <= now())
      and (tomado_hasta is null or tomado_hasta < now())
    order by prioridad desc, creado_en asc
    for update skip locked
    limit 1;

    if v_id is null then
      return;
    end if;

    if v_intentos >= v_max then
      update trabajos
      set estado = 'fallido',
          motivo_fallo = 'intentos-agotados',
          ultimo_error = 'El trabajo agotó sus intentos sin terminar (el trabajador se detuvo antes de marcarlo).',
          fallado_en = now(),
          tomado_por = null,
          tomado_hasta = null,
          actualizado_en = now()
      where id = v_id;
      continue;
    end if;

    return query
    update trabajos
    set estado = 'en-curso',
        intentos = intentos + 1,
        tomado_por = p_tomado_por,
        tomado_hasta = now() + (p_arrendamiento_min || ' minutes')::interval,
        actualizado_en = now()
    where id = v_id
    returning *;
    return;
  end loop;
end;
$$;

-- Renueva el arrendamiento solo si el trabajo sigue siendo de quien lo pide:
-- si otro trabajador lo recogió tras un vencimiento, devuelve false y el
-- primero deja de escribir.
create or replace function renovar_arrendamiento(p_id uuid, p_tomado_por text, p_arrendamiento_min integer default 10)
returns boolean
language plpgsql
as $$
declare
  v_renovado boolean;
begin
  update trabajos
  set tomado_hasta = now() + (p_arrendamiento_min || ' minutes')::interval,
      actualizado_en = now()
  where id = p_id and tomado_por = p_tomado_por and estado = 'en-curso'
  returning true into v_renovado;
  return coalesce(v_renovado, false);
end;
$$;

-- Lo mismo para el cerrojo del trabajador, que si no vence a mitad de un
-- plan largo y deja entrar a un segundo tick.
create or replace function renovar_cerrojo_trabajador(p_tomado_por text, p_ttl_min integer)
returns boolean
language plpgsql
as $$
declare
  v_renovado boolean;
begin
  update cerrojo_trabajador
  set tomado_hasta = now() + (p_ttl_min || ' minutes')::interval
  where id = 1 and tomado_por = p_tomado_por
  returning true into v_renovado;
  return coalesce(v_renovado, false);
end;
$$;

-- Solo service_role: Postgres da EXECUTE a PUBLIC por defecto en cada función
-- nueva, y anon/authenticated tienen USAGE sobre el esquema.
revoke execute on function renovar_arrendamiento(uuid, text, integer) from public, anon, authenticated;
revoke execute on function renovar_cerrojo_trabajador(text, integer) from public, anon, authenticated;
revoke execute on function tomar_siguiente_trabajo(text, integer) from public, anon, authenticated;
grant execute on function renovar_arrendamiento(uuid, text, integer) to service_role;
grant execute on function renovar_cerrojo_trabajador(text, integer) to service_role;
grant execute on function tomar_siguiente_trabajo(text, integer) to service_role;
