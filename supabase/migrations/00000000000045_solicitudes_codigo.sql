-- Límite propio de solicitudes de código por correo (S2 de la auditoría): el
-- cupo de correo de Auth es del proyecto compartido y un script podía
-- agotarlo pidiendo códigos. Aditivo: una tabla y una función nuevas.
set search_path = viajes_planner, public, extensions;

-- Solo el hash del correo (HMAC calculado en la app), nunca la dirección.
create table solicitudes_codigo (
  id uuid primary key default gen_random_uuid(),
  correo_hash text not null check (char_length(correo_hash) = 64),
  creado_en timestamptz not null default now()
);
create index solicitudes_codigo_hash_creado on solicitudes_codigo (correo_hash, creado_en desc);

-- RLS activada y sin políticas: anon y authenticated no leen ni escriben nada.
alter table solicitudes_codigo enable row level security;
grant select, insert, update, delete on solicitudes_codigo to service_role;

-- Registra la solicitud si cabe: 1 cada 60 s y 5 por hora por correo. El
-- bloqueo por hash serializa las peticiones simultáneas del mismo correo.
-- Aprovecha para barrer lo de más de 24 h. Devuelve false si está limitada.
create or replace function registrar_solicitud_codigo(p_correo_hash text)
returns boolean
language plpgsql
as $$
declare
  v_ultima timestamptz;
  v_hora integer;
begin
  perform pg_advisory_xact_lock(hashtext(p_correo_hash));
  delete from solicitudes_codigo where creado_en < now() - interval '24 hours';

  select max(creado_en), count(*) filter (where creado_en >= now() - interval '1 hour')
    into v_ultima, v_hora
  from solicitudes_codigo where correo_hash = p_correo_hash;
  if v_ultima is not null and v_ultima > now() - interval '60 seconds' then return false; end if;
  if v_hora >= 5 then return false; end if;

  insert into solicitudes_codigo (correo_hash) values (p_correo_hash);
  return true;
end;
$$;

revoke execute on function registrar_solicitud_codigo(text) from public, anon, authenticated;
grant execute on function registrar_solicitud_codigo(text) to service_role;
