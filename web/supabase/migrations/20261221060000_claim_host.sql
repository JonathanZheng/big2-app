-- A heartbeat renews presence, never ownership. Serialize all claimants on the room.
create function public.claim_room_host(p_room uuid, p_actor uuid, p_host uuid)
returns boolean language plpgsql set search_path = '' as $$
begin
  perform 1 from public.rooms where id = p_room and host = p_host and status <> 'finished' for update;
  if not found or p_actor = p_host then return false; end if;
  perform 1 from public.room_seats where room_id = p_room order by seat for update;
  if not exists (select 1 from public.room_seats where room_id = p_room and user_id = p_actor
      and not bot and last_seen >= clock_timestamp() - interval '1 minute')
    or not exists (select 1 from public.room_seats where room_id = p_room and user_id = p_host
      and (last_seen is null or last_seen < clock_timestamp() - interval '1 minute'))
  then return false; end if;
  update public.rooms set host = p_actor where id = p_room;
  return true;
end $$;

revoke execute on function public.claim_room_host(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.claim_room_host(uuid,uuid,uuid) to service_role;
