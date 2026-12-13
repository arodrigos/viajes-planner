-- Crear un trabajo con el límite por hora aplicado dentro de la misma
-- transacción (#417): contar y insertar por separado dejaba que dos
-- peticiones simultáneas pasaran las dos. Aditivo: solo una función nueva.
set search_path = viajes_planner, public, extensions;

-- El bloqueo es por usuario: serializa sus peticiones sin frenar a los demás.
-- «ya-reintentado» se comprueba antes que el límite para que la segunda de dos
-- peticiones simultáneas de reintento reciba 409 y no un 429 engañoso; el
-- índice único trabajos_reintento_de_unico sigue siendo la garantía última.
create or replace function crear_trabajo_con_limite(
  p_usuario uuid,
  p_criterios jsonb,
  p_plan uuid,
  p_limite integer,
  p_reintento_de uuid default null
)
returns uuid
language plpgsql
as $$
declare
  v_id uuid;
  v_recientes integer;
begin
  perform pg_advisory_xact_lock(hashtext(p_usuario::text));

  if p_reintento_de is not null and exists (select 1 from trabajos where reintento_de = p_reintento_de) then
    raise exception 'ya-reintentado' using errcode = 'P0001';
  end if;

  select count(*) into v_recientes
  from trabajos
  where usuario_id = p_usuario and creado_en >= now() - interval '1 hour';
  if v_recientes >= p_limite then
    raise exception 'limite-por-hora' using errcode = 'P0001';
  end if;

  begin
    insert into trabajos (usuario_id, tipo, criterios, plan_id, reintento_de)
    values (p_usuario, 'generacion', p_criterios, p_plan, p_reintento_de)
    returning id into v_id;
  exception when unique_violation then
    raise exception 'ya-reintentado' using errcode = 'P0001';
  end;
  return v_id;
end;
$$;

-- Solo service_role: Postgres da EXECUTE a PUBLIC en cada función nueva y
-- anon/authenticated tienen USAGE sobre el esquema.
revoke execute on function crear_trabajo_con_limite(uuid, jsonb, uuid, integer, uuid) from public, anon, authenticated;
grant execute on function crear_trabajo_con_limite(uuid, jsonb, uuid, integer, uuid) to service_role;
