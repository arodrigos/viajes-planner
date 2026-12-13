-- Bloque b4: pegar una lista de sitios. Una sola versión nueva con todos los
-- sitios propios, o ninguno: el tope de 20 pendientes se comprueba dentro de la
-- transacción, con el mismo bloqueo del plan que anadir_sitio_propio, así que
-- dos importaciones concurrentes no pueden sumar más de 20.
set search_path = viajes_planner, public, extensions;

create function importar_sitios_propios(p_plan_id text, p_version_base integer, p_dia_index integer, p_nombres text[])
returns table (version integer, plan_version_id uuid, ids_externos text[])
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_origen viajes_planner.plan_versiones%rowtype;
  v_franja text;
  v_nueva_version integer;
  v_nueva_id uuid;
  v_orden integer;
  v_nombre text;
  v_id_externo text;
  v_ids text[] := '{}';
  v_procedencia_id uuid;
begin
  perform 1 from viajes_planner.planes pl where pl.id = p_plan_id for update;
  if not found then
    raise exception 'version-desfasada';
  end if;

  select * into v_origen
    from viajes_planner.plan_versiones pv
   where pv.plan_id = p_plan_id
   order by pv.version desc
   limit 1;
  if not found or v_origen.version <> p_version_base then
    raise exception 'version-desfasada';
  end if;

  if p_dia_index is null or p_dia_index < 0 or p_dia_index >= jsonb_array_length(v_origen.dias) then
    raise exception 'dia-invalido';
  end if;
  select f ->> 'id' into v_franja
    from jsonb_array_elements(v_origen.dias -> p_dia_index -> 'franjas') with ordinality as t(f, n)
   order by n desc
   limit 1;
  if v_franja is null then
    raise exception 'dia-invalido';
  end if;

  if p_nombres is null or coalesce(array_length(p_nombres, 1), 0) = 0 or array_length(p_nombres, 1) > 20 then
    raise exception 'sitio-invalido';
  end if;
  foreach v_nombre in array p_nombres loop
    if v_nombre is null or char_length(v_nombre) not between 2 and 80 or v_nombre ~ '[[:cntrl:]]' then
      raise exception 'sitio-invalido';
    end if;
  end loop;

  if (select count(*) from viajes_planner.paradas pa
       where pa.plan_version_id = v_origen.id and pa.propia and pa.resolucion is null) + array_length(p_nombres, 1) > 20 then
    raise exception 'demasiados-pendientes';
  end if;

  select c.version, c.plan_version_id into v_nueva_version, v_nueva_id
    from viajes_planner.clonar_version_plan(p_plan_id) c;

  -- Mismo criterio que anadir_sitio_propio: las paradas sin orden pasan a
  -- tenerlo antes, para que los sitios nuevos queden los últimos de su día.
  select coalesce(max(pa.orden), -1) into v_orden
    from viajes_planner.paradas pa
   where pa.plan_version_id = v_nueva_id and pa.dia_index = p_dia_index;
  update viajes_planner.paradas pa
     set orden = v_orden + x.n
    from (
      select s.id, row_number() over (order by s.id_externo) as n
        from viajes_planner.paradas s
       where s.plan_version_id = v_nueva_id and s.dia_index = p_dia_index and s.franja_id = v_franja and s.orden is null
    ) x
   where pa.id = x.id;
  select coalesce(max(pa.orden), -1) + 1 into v_orden
    from viajes_planner.paradas pa
   where pa.plan_version_id = v_nueva_id and pa.dia_index = p_dia_index;

  foreach v_nombre in array p_nombres loop
    loop
      v_id_externo := 'propia-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8);
      exit when not exists (
        select 1 from viajes_planner.paradas pa where pa.plan_version_id = v_nueva_id and pa.id_externo = v_id_externo
      );
    end loop;
    v_procedencia_id := gen_random_uuid();
    insert into viajes_planner.procedencias (id, fuente) values (v_procedencia_id, 'propuesto-sin-verificar');
    insert into viajes_planner.paradas
      (id, id_externo, plan_version_id, dia_index, franja_id, nombre, lat, lon, duracion_min, prioridad, procedencia_id,
       descripcion, categoria, resolucion, orden, nota, propia)
    values
      (gen_random_uuid(), v_id_externo, v_nueva_id, p_dia_index, v_franja, v_nombre, null, null, 60, 50, v_procedencia_id,
       '', null, null, v_orden, null, true);
    v_ids := v_ids || v_id_externo;
    v_orden := v_orden + 1;
  end loop;

  return query select v_nueva_version, v_nueva_id, v_ids;
end;
$$;

revoke execute on function viajes_planner.importar_sitios_propios(text, integer, integer, text[]) from public, anon, authenticated;
grant execute on function viajes_planner.importar_sitios_propios(text, integer, integer, text[]) to service_role;
