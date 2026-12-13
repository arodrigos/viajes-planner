-- B5: guardar_gasto descartaba en silencio una edición con el reloj del cliente
-- atrasado y el manejador contestaba 200, así que la cola la daba por subida.
-- La función nueva devuelve si aplicó el cambio para que la ruta pueda
-- responder 409. Solo aditiva: la 038 queda como estaba (sin llamadores).
-- `<=` y no `<`: repetir el mismo PUT (reintento tras un corte) sigue siendo
-- idempotente y no se confunde con una edición vieja.
set search_path = viajes_planner, public, extensions;

create function viajes_planner.guardar_gasto_aplicado(
  p_plan_id text,
  p_id uuid,
  p_importe integer,
  p_fecha date,
  p_categoria text,
  p_concepto text,
  p_actualizado timestamptz
) returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_filas integer;
begin
  if exists (select 1 from viajes_planner.gastos g where g.id = p_id and g.plan_id <> p_plan_id) then
    raise exception 'gasto-de-otro-plan';
  end if;
  insert into viajes_planner.gastos as g (id, plan_id, importe_centimos, fecha, categoria, concepto, actualizado_cliente)
  values (p_id, p_plan_id, p_importe, p_fecha, p_categoria, p_concepto, p_actualizado)
  on conflict (id) do update
    set importe_centimos = excluded.importe_centimos,
        fecha = excluded.fecha,
        categoria = excluded.categoria,
        concepto = excluded.concepto,
        actualizado_cliente = excluded.actualizado_cliente
    where g.plan_id = p_plan_id and g.actualizado_cliente <= p_actualizado;
  get diagnostics v_filas = row_count;
  return v_filas > 0;
end;
$$;

revoke execute on function viajes_planner.guardar_gasto_aplicado(text, uuid, integer, date, text, text, timestamptz) from public, anon, authenticated;
grant execute on function viajes_planner.guardar_gasto_aplicado(text, uuid, integer, date, text, text, timestamptz) to service_role;
