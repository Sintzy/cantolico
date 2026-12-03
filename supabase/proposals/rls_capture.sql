-- SÓ LEITURA. Fotografia das permissões antes de ligar o RLS (SEC-002).
-- Correr no SQL Editor da Supabase. Devolve uma linha com um JSON: guardar o
-- resultado completo. O campo "rollback" repõe o que a migração do RLS altera
-- no schema "public" (as políticas do Storage não são alteradas por ela).
WITH relations AS (
  SELECT c.oid, c.relname, c.relkind, c.relrowsecurity, pg_get_userbyid(c.relowner) AS owner, c.relacl
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p', 'v', 'm', 'S')
    AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = c.oid AND d.deptype = 'e')
),
functions AS (
  SELECT p.oid, p.oid::regprocedure::text AS signature, pg_get_userbyid(p.proowner) AS owner,
         p.prosecdef, p.proacl, p.proowner
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = p.oid AND d.deptype = 'e')
),
relation_grants AS (
  SELECT r.relname, r.relkind, pg_get_userbyid(a.grantee) AS grantee,
         string_agg(a.privilege_type, ', ' ORDER BY a.privilege_type) AS privileges
  FROM relations r CROSS JOIN LATERAL aclexplode(r.relacl) a
  WHERE pg_get_userbyid(a.grantee) IN ('anon', 'authenticated')
  GROUP BY 1, 2, 3
),
function_grants AS (
  SELECT f.signature,
         CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END AS grantee
  FROM functions f CROSS JOIN LATERAL aclexplode(coalesce(f.proacl, acldefault('f', f.proowner))) a
  WHERE a.grantee = 0 OR pg_get_userbyid(a.grantee) IN ('anon', 'authenticated')
),
rollback_lines AS (
  SELECT 1 AS step, format('ALTER TABLE public.%I DISABLE ROW LEVEL SECURITY;', relname) AS line
  FROM relations WHERE relkind IN ('r', 'p') AND NOT relrowsecurity
  UNION ALL
  SELECT 2, format('GRANT %s ON %s public.%I TO %I;', privileges, CASE WHEN relkind = 'S' THEN 'SEQUENCE' ELSE 'TABLE' END, relname, grantee)
  FROM relation_grants
  UNION ALL
  SELECT 3, format('GRANT EXECUTE ON FUNCTION %s TO %s;', signature, CASE WHEN grantee = 'PUBLIC' THEN 'PUBLIC' ELSE quote_ident(grantee) END)
  FROM function_grants
)
SELECT jsonb_pretty(jsonb_build_object(
  'corrido_por', current_user,
  'relacoes', (SELECT jsonb_agg(jsonb_build_object('nome', relname, 'tipo', relkind, 'rls', relrowsecurity, 'dono', owner) ORDER BY relname) FROM relations),
  'permissoes_publicas', (SELECT jsonb_agg(jsonb_build_object('nome', relname, 'quem', grantee, 'o_que', privileges) ORDER BY relname, grantee) FROM relation_grants WHERE relkind <> 'S'),
  'funcoes', (SELECT jsonb_agg(jsonb_build_object('nome', signature, 'dono', owner, 'security_definer', prosecdef,
      'publicas', (SELECT jsonb_agg(g.grantee) FROM function_grants g WHERE g.signature = f.signature)) ORDER BY signature) FROM functions f),
  'politicas', (SELECT jsonb_agg(jsonb_build_object('schema', schemaname, 'tabela', tablename, 'nome', policyname, 'papeis', roles, 'comando', cmd, 'usa', qual, 'verifica', with_check) ORDER BY schemaname, tablename, policyname)
      FROM pg_policies WHERE schemaname IN ('public', 'storage')),
  'buckets', (SELECT jsonb_agg(to_jsonb(b) - 'owner' - 'owner_id' ORDER BY b.id) FROM storage.buckets b),
  'rollback', (SELECT jsonb_agg(line ORDER BY step, line) FROM rollback_lines)
)) AS captura;
