-- Lets the liturgical suggestions include Glória, Salmo and Ação de graças.
-- The application works without it: those three moments are then not stored.
--
-- Rollback:
--   DELETE FROM public."LiturgicalSuggestion" WHERE "moment" IN ('GLORIA', 'SALMO', 'ACAO_DE_GRACAS');
--   then recreate the constraint with the eight original values.
ALTER TABLE public."LiturgicalSuggestion" DROP CONSTRAINT IF EXISTS "LiturgicalSuggestion_moment_check";
ALTER TABLE public."LiturgicalSuggestion" ADD CONSTRAINT "LiturgicalSuggestion_moment_check" CHECK ("moment" IN (
  'ENTRADA', 'ATO_PENITENCIAL', 'GLORIA', 'SALMO', 'ACLAMACAO_EVANGELHO', 'OFERENDAS',
  'SANTO', 'CORDEIRO_DEUS', 'COMUNHAO', 'ACAO_DE_GRACAS', 'FINAL'
));
