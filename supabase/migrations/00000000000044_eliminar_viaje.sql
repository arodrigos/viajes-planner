-- Bloque b7 (B9): borrar un viaje es atómico. Antes se borraban reservas,
-- gastos y marcas desde la aplicación y después se marcaba el trabajo: si el
-- marcado fallaba, el viaje seguía vivo pero sin sus datos. Aquí todo va en una
-- sola transacción (el cuerpo de una función plpgsql).
set search_path = viajes_planner, public, extensions;

create function eliminar_viaje(p_trabajo_id uuid, p_usuario_id uuid)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_plan text;
  v_marcado uuid;
begin
  -- El filtro por usuario es la defensa real: la clave de servicio atraviesa RLS.
  select t.plan_id into v_plan
    from viajes_planner.trabajos t
   where t.id = p_trabajo_id and t.usuario_id = p_usuario_id and t.eliminado_en is null
   for update;
  if not found then
    return false;
  end if;
  if v_plan is not null then
    delete from viajes_planner.reservas where plan_id = v_plan;
    delete from viajes_planner.gastos where plan_id = v_plan;
    delete from viajes_planner.preparativos_marcas where plan_id = v_plan;
  end if;
  update viajes_planner.trabajos set eliminado_en = now()
   where id = p_trabajo_id and usuario_id = p_usuario_id and eliminado_en is null
  returning id into v_marcado;
  return v_marcado is not null;
end;
$$;

revoke all on function viajes_planner.eliminar_viaje(uuid, uuid) from public, anon, authenticated;
grant execute on function viajes_planner.eliminar_viaje(uuid, uuid) to service_role;
