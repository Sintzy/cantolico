-- Purpose: make multi-step writes atomic (DB-008, BIZ-009, BIZ-018, BIZ-019):
--   playlist reorder, item removal, mass duplication, song deletion, un-hiding a
--   mass moment and replacing liturgical suggestions.
-- Compatibility: purely additive. The application falls back to non-transactional
--   statements while a function is missing. Assumes text ids for Playlist,
--   PlaylistItem and Song and uuid ids for Mass and MassItem, as in production
--   (checked below; the file aborts if not).
-- Locking: creates functions only. At run time each function locks only the
--   affected playlist, mass or rows.
-- Rollback:
--   DROP FUNCTION public.reorder_playlist_items(text, jsonb);
--   DROP FUNCTION public.remove_playlist_item(text, text);
--   DROP FUNCTION public.duplicate_mass(uuid, uuid, integer, text, text);
--   DROP FUNCTION public.unhide_mass_moment(uuid, text);
--   DROP FUNCTION public.delete_song(text, boolean);
--   DROP FUNCTION public.replace_liturgical_suggestions(uuid[], jsonb);
-- Verify:
--   SELECT proname, prosecdef FROM pg_proc WHERE proname IN ('reorder_playlist_items',
--     'remove_playlist_item','duplicate_mass','unhide_mass_moment','delete_song',
--     'replace_liturgical_suggestions');   -- six rows, prosecdef = false

BEGIN;

DO $$
DECLARE bad text;
BEGIN
  SELECT string_agg(table_name || '.' || column_name || ':' || data_type, ', ') INTO bad
  FROM information_schema.columns
  JOIN (VALUES
      ('Playlist','id','text'), ('PlaylistItem','id','text'), ('PlaylistItem','playlistId','text'),
      ('Song','id','text'), ('Mass','id','uuid'), ('MassItem','id','uuid'), ('MassItem','massId','uuid')
    ) AS expected(table_name, column_name, kind) USING (table_name, column_name)
  WHERE table_schema = 'public'
    AND replace(data_type, 'character varying', 'text') <> kind;
  IF bad IS NOT NULL THEN
    RAISE EXCEPTION 'Unexpected id column types, adapt the functions first: %', bad;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.reorder_playlist_items(p_playlist_id text, p_items jsonb)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE
  expected integer := jsonb_array_length(p_items);
  updated integer;
BEGIN
  IF expected > 500 THEN RAISE EXCEPTION 'too many items'; END IF;
  PERFORM 1 FROM "Playlist" WHERE "id" = p_playlist_id FOR UPDATE;
  UPDATE "PlaylistItem" item SET "order" = (entry->>'order')::integer
    FROM jsonb_array_elements(p_items) entry
   WHERE item."id" = entry->>'id' AND item."playlistId" = p_playlist_id;
  GET DIAGNOSTICS updated = ROW_COUNT;
  IF updated <> expected THEN RAISE EXCEPTION 'unknown item ids'; END IF;
END $$;

CREATE OR REPLACE FUNCTION public.remove_playlist_item(p_playlist_id text, p_item_id text)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
BEGIN
  PERFORM 1 FROM "Playlist" WHERE "id" = p_playlist_id FOR UPDATE;
  DELETE FROM "PlaylistItem" WHERE "id" = p_item_id AND "playlistId" = p_playlist_id;
  UPDATE "PlaylistItem" item SET "order" = ranked.position
    FROM (
      SELECT "id", row_number() OVER (ORDER BY "order", "id")::integer AS position
      FROM "PlaylistItem" WHERE "playlistId" = p_playlist_id
    ) ranked
   WHERE item."id" = ranked."id" AND item."order" <> ranked.position;
END $$;

-- jsonb_populate_record copies every column without assuming its type.
CREATE OR REPLACE FUNCTION public.duplicate_mass(
  p_source_id uuid, p_new_id uuid, p_user_id integer, p_name text, p_date text
) RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
BEGIN
  INSERT INTO "Mass"
  SELECT (jsonb_populate_record(source, jsonb_build_object(
    'id', p_new_id, 'name', p_name, 'date', p_date, 'userId', p_user_id,
    'visibility', 'PRIVATE', 'createdAt', now(), 'updatedAt', now()))).*
  FROM "Mass" source WHERE source."id" = p_source_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'mass not found'; END IF;

  INSERT INTO "MassItem"
  SELECT (jsonb_populate_record(item, jsonb_build_object(
    'id', gen_random_uuid(), 'massId', p_new_id, 'addedById', p_user_id,
    'createdAt', now(), 'updatedAt', now()))).*
  FROM "MassItem" item WHERE item."massId" = p_source_id;
END $$;

CREATE OR REPLACE FUNCTION public.unhide_mass_moment(p_mass_id uuid, p_moment text)
RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path = public AS $$
  UPDATE "Mass" SET "hiddenMoments" = array_remove("hiddenMoments", p_moment)
   WHERE "id" = p_mass_id AND p_moment = ANY("hiddenMoments");
$$;

CREATE OR REPLACE FUNCTION public.delete_song(p_song_id text, p_remove_mass_references boolean)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
BEGIN
  PERFORM 1 FROM "Song" WHERE "id" = p_song_id FOR UPDATE;
  IF p_remove_mass_references THEN
    DELETE FROM "MassItem" WHERE "songId" = p_song_id;
    IF to_regclass('public."MassTemplateItem"') IS NOT NULL THEN
      EXECUTE 'DELETE FROM public."MassTemplateItem" WHERE "songId" = $1' USING p_song_id;
    END IF;
  ELSIF EXISTS (SELECT 1 FROM "MassItem" WHERE "songId" = p_song_id) THEN
    RAISE EXCEPTION 'song is used in masses';
  END IF;
  DELETE FROM "PlaylistItem" WHERE "songId" = p_song_id;
  IF to_regclass('public."Favorite"') IS NOT NULL THEN
    EXECUTE 'DELETE FROM public."Favorite" WHERE "songId" = $1' USING p_song_id;
  END IF;
  DELETE FROM "Star" WHERE "songId" = p_song_id;
  UPDATE "Song" SET "currentVersionId" = NULL WHERE "id" = p_song_id;
  DELETE FROM "SongFile" WHERE "songVersionId" IN (SELECT "id" FROM "SongVersion" WHERE "songId" = p_song_id);
  DELETE FROM "SongVersion" WHERE "songId" = p_song_id;
  DELETE FROM "Song" WHERE "id" = p_song_id;
END $$;

CREATE OR REPLACE FUNCTION public.replace_liturgical_suggestions(p_day_ids uuid[], p_rows jsonb)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
BEGIN
  DELETE FROM "LiturgicalSuggestion" WHERE "calendarDayId" = ANY(p_day_ids);
  INSERT INTO "LiturgicalSuggestion"
    ("calendarDayId","celebrationDate","moment","songId","position","score","calendarHash","algorithmVersion")
  SELECT r."calendarDayId", r."celebrationDate", r."moment", r."songId", r."position", r."score", r."calendarHash", r."algorithmVersion"
  FROM jsonb_to_recordset(p_rows) AS r(
    "calendarDayId" uuid, "celebrationDate" date, "moment" text, "songId" text,
    "position" smallint, "score" numeric, "calendarHash" text, "algorithmVersion" integer);
END $$;

DO $$
DECLARE signature text;
BEGIN
  FOREACH signature IN ARRAY ARRAY[
    'public.reorder_playlist_items(text, jsonb)', 'public.remove_playlist_item(text, text)',
    'public.duplicate_mass(uuid, uuid, integer, text, text)', 'public.unhide_mass_moment(uuid, text)',
    'public.delete_song(text, boolean)', 'public.replace_liturgical_suggestions(uuid[], jsonb)']
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', signature);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', signature);
  END LOOP;
END $$;

COMMIT;
