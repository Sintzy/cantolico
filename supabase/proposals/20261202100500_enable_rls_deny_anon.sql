-- RLS: a chave pública (anon/authenticated) deixa de ter acesso ao schema "public"
-- do Cantólico (SEC-002, ARCH-008, DB-002, DB-003). Só o servidor, com a chave de
-- serviço (que ignora o RLS), lê e escreve. Vive em proposals/: nada o corre sozinho.
-- APLICADA em produção a 2026-12-03 (verificação final: quatro zeros).
--
-- O QUE FAZ
--   * Liga o RLS em todas as tabelas de "public" e apaga as políticas antigas, que
--     eram do login anterior (a aplicação usa o Clerk e não as usa).
--   * Retira a anon/authenticated o acesso a tabelas, vistas e sequências.
--   * Retira a execução das funções SECURITY DEFINER (correm com os poderes do dono).
-- O QUE NÃO TOCA
--   * Outros schemas e o Storage: as políticas lá são de outros sites, e o bucket
--     "songs" já é privado e sem políticas.
--   * Funções normais (triggers incluídos): correm com os poderes de quem chama, e
--     outros sites da mesma base de dados podem depender delas.
--
-- ANTES DE CORRER
--   1. O código que usa a chave de serviço no servidor está em produção.
--   2. Correr rls_capture.sql (mesma pasta) e guardar o resultado.
--   3. Nenhum outro site lê tabelas de "public" com a chave pública.
-- COMO CORRER: SQL Editor da Supabase, ficheiro inteiro. É uma só transação: se
--   algo falhar, nada muda. Pode correr-se mais do que uma vez. O resultado final
--   tem de ser uma linha com zeros.
-- REPOSIÇÃO: os comandos do campo "rollback" da captura, mais as políticas
--   apagadas (docs/audit/rls/reposicao-*.sql, local).
-- FUNÇÕES NOVAS são executáveis por PUBLIC (predefinição do Postgres): cada migração
--   que crie uma tem de fazer REVOKE a PUBLIC, anon e authenticated.

BEGIN;

DO $rls$
DECLARE
  item record;
  definers oid[];
  blockers text;
BEGIN
  SELECT coalesce(array_agg(p.oid), '{}') INTO definers
  FROM pg_proc p
  WHERE p.pronamespace = 'public'::regnamespace AND p.prosecdef
    AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = p.oid AND d.deptype = 'e');

  -- Another schema relying on one of those functions would break: stop and say so.
  SELECT string_agg(DISTINCT pg_describe_object(d.classid, d.objid, d.objsubid), '; ') INTO blockers
  FROM pg_depend d
  LEFT JOIN pg_policy pol ON d.classid = 'pg_policy'::regclass AND pol.oid = d.objid
  LEFT JOIN pg_rewrite rw ON d.classid = 'pg_rewrite'::regclass AND rw.oid = d.objid
  JOIN pg_class c ON c.oid = coalesce(pol.polrelid, rw.ev_class)
  WHERE d.refclassid = 'pg_proc'::regclass AND d.refobjid = ANY (definers)
    AND c.relnamespace <> 'public'::regnamespace;
  IF blockers IS NOT NULL THEN
    RAISE EXCEPTION 'Nada foi alterado. Outros schemas dependem de funções que iam ser fechadas: %', blockers;
  END IF;

  FOR item IN SELECT tablename, policyname FROM pg_policies WHERE schemaname = 'public' LOOP
    EXECUTE format('DROP POLICY %I ON public.%I', item.policyname, item.tablename);
  END LOOP;

  FOR item IN
    SELECT c.relname, c.relkind FROM pg_class c
    WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p', 'v', 'm', 'S')
      AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = c.oid AND d.deptype = 'e')
  LOOP
    IF item.relkind IN ('r', 'p') THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', item.relname);
    END IF;
    EXECUTE format('REVOKE ALL ON %s public.%I FROM PUBLIC, anon, authenticated',
      CASE WHEN item.relkind = 'S' THEN 'SEQUENCE' ELSE 'TABLE' END, item.relname);
  END LOOP;

  FOR item IN SELECT p.oid::regprocedure::text AS signature FROM pg_proc p WHERE p.oid = ANY (definers) LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', item.signature);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', item.signature);
  END LOOP;
END $rls$;

-- Tables, sequences and functions created later in "public" start closed too.
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM anon, authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;

-- Verificação: as quatro colunas têm de ser 0.
SELECT
  (SELECT count(*) FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p') AND NOT c.relrowsecurity) AS tabelas_sem_rls,
  (SELECT count(*) FROM pg_class c CROSS JOIN LATERAL aclexplode(c.relacl) a
    WHERE c.relnamespace = 'public'::regnamespace AND (a.grantee = 0 OR pg_get_userbyid(a.grantee) IN ('anon', 'authenticated'))) AS permissoes_publicas,
  (SELECT count(*) FROM pg_policies WHERE schemaname = 'public') AS politicas_public,
  (SELECT count(*) FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.prosecdef
    AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = p.oid AND d.deptype = 'e')
    AND (has_function_privilege('anon', p.oid, 'EXECUTE') OR has_function_privilege('authenticated', p.oid, 'EXECUTE'))) AS funcoes_privilegiadas_abertas;
