-- =============================================================================
-- Palavras-chave curtas no card do produto (ex.: "Serve 4", "Congelável").
-- Coluna nova com padrão vazio: produtos existentes continuam iguais.
-- As permissões de products (leitura pública dos ativos, escrita só admin) valem para ela.
-- =============================================================================
alter table public.products
  add column tags text[] not null default '{}'
  constraint products_tags_check check (
    cardinality(tags) <= 4 and char_length(array_to_string(tags, '|')) <= 90
  );
