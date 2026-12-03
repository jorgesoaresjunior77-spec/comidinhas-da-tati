# Comidinhas da Tati

Plataforma web responsiva de pedidos com retirada agendada: cardápio digital, carrinho,
escolha de horário, pagamento por **chave Pix copiável** (conferência manual) ou na
retirada, e painel administrativo. Projeto criado e mantido pela Mais Criative.

**Stack:** React + Vite + TypeScript · GitHub Pages (estático) · Supabase (Postgres, Auth, RLS, Storage).

> O Pix é exclusivamente por chave cadastrada para o cliente copiar. Não há gateway,
> API bancária, QR Code dinâmico, webhook nem confirmação automática.

## Estado atual — site publicado com cardápio de exemplo

Endereço: https://jorgesoaresjunior77-spec.github.io/comidinhas-da-tati/

> **Dados de exemplo no ar:** os 29 produtos, preços, descrições e a chave Pix
> (`00000000-0000-4000-8000-000000000000`, favorecido "Chave de exemplo (não pague)") foram
> criados como exemplo a pedido do cliente. Troque pelos reais no painel antes de divulgar.

| Etapa | Escopo | Situação |
|---|---|---|
| 1 | Base React/Vite/TS, rotas, componentes-base, build, README | ✅ |
| 2 | Supabase: esquema, migrations, RLS, Auth admin, Storage | ✅ projeto `comidinhas-da-tati` criado (plano Free, São Paulo) e migrations aplicadas; 1º administrador cadastrado |
| 3 | Página inicial, categorias, cardápio, páginas dos alimentos | ✅ lendo do Supabase; aguardando cadastro dos produtos reais |
| 4 | Carrinho completo, dados do cliente, criação segura de pedidos | ✅ checkout, pedido idempotente e página de acompanhamento |
| 5 | Agenda de retirada, capacidade por horário, validação no backend | ✅ todos os dias, 09:00–11:30 e 14:00–18:30, até 3 pedidos a cada 30 min |
| 6 | Pix por chave copiável + pagamento presencial, conferência manual | ✅ chave de **exemplo**; cadastrar a real em *Painel → Pix* |
| 7 | Painel: produtos, estoque, pedidos, pagamentos, histórico | ✅ |
| 8 | Testes integrados, acessibilidade, publicação | ✅ publicado; anti-spam; axe-core sem falhas WCAG 2 A/AA nas telas principais |

## Rodar localmente

Requisitos: Node 20+ e npm.

```bash
npm install
cp .env.example .env.local   # preencha quando o Supabase existir
npm run dev                  # http://localhost:5173
```

Outros comandos:

```bash
npm test          # testes (Vitest): centavos, carrinho e as migrations do banco (PGlite)
npm run build     # checagem de tipos + build de produção em dist/
npm run preview   # serve o build localmente
```

Sem as variáveis do Supabase o app abre normalmente e mostra um aviso de
"configuração pendente"; o cardápio fica vazio de propósito.

## Estrutura

```
src/
  config/brand.ts          nome, logotipo, capa (pontos de troca da identidade visual)
  styles/theme.css         cores e fontes PROVISÓRIAS (CSS variables)
  styles/global.css        layout mobile-first e componentes
  components/              Layout, EmptyState, PlaceholderImage, SetupNotice
  features/cart/           regras puras do carrinho (+ testes) e contexto React
  features/auth/           sessão do Supabase Auth e guarda das rotas do painel
  features/catalog/        leitura do cardápio, disponibilidade (+ testes) e cartão do produto
  features/checkout/       validação, horários, envio do pedido e erros em português (+ testes)
  features/orders/         pedidos feitos neste aparelho (código + token) e caixa do Pix
  features/admin/          acesso do painel ao banco, regras de status (+ testes), redução de fotos
  lib/money.ts             valores sempre em centavos inteiros (+ testes)
  lib/supabase.ts          cliente Supabase (só URL + chave pública)
  types/domain.ts          tipos de produto, pedido e status de pagamento
  pages/                   telas públicas e admin
supabase/migrations/       esquema, RLS, regras de pedido/agenda/estoque, Storage
supabase/tests/            testes das migrations num Postgres embutido (PGlite)
.github/workflows/deploy.yml   build + publicação no GitHub Pages
```

### Rotas (hash routing)

`/#/` início · `/#/cardapio` · `/#/produto/:id` · `/#/carrinho` · `/#/finalizar` ·
`/#/pedido/:codigo` · `/#/admin/entrar` (login)

Painel (só administradores, carregado sob demanda): `/#/admin` início · `/#/admin/pedidos`
(em andamento, retirada hoje, Pix a conferir, histórico, busca) · `/#/admin/pedidos/:id` ·
`/#/admin/cardapio` (categorias e produtos) · `/#/admin/cardapio/novo` · `/#/admin/cardapio/:id`
(dados, estoque, fotos) · `/#/admin/agenda` (regras, horários, dias fechados) · `/#/admin/pix`

O uso de `HashRouter` + `base: './'` faz o build funcionar em qualquer subcaminho do
GitHub Pages e evita 404 ao recarregar páginas internas.

## Aviso de pedido novo (painel)

Com o painel aberto, a cada 30 s ele confere pedidos novos e avisos de Pix. Ao chegar algo:
faixa no topo do painel, contador no título da aba, início e lista de pedidos se atualizam e,
depois de tocar em **Ativar aviso de pedido**, som e notificação do navegador. Não usa serviço
externo; só funciona com o painel aberto (aba pode ficar em segundo plano).

## Primeiro uso do painel

1. Entre em `/#/admin/entrar` com a conta administradora.
2. *Cardápio*: crie as categorias e os produtos (preço, estoque inicial, fotos).
3. *Agenda*: ajuste as regras (duração do horário, antecedência, dias à frente) e cadastre
   as faixas de retirada por dia da semana; feche feriados.
4. *Pix*: cadastre a chave e o nome do favorecido. Sem chave, o cliente só vê "Pagar na retirada".
5. *Pedidos*: confira os Pix no extrato antes de tocar em "Confirmar Pix recebido".

## Identidade visual

Paleta oficial (`Referencias/PDF Paleta de Cores`) em `src/styles/theme.css`; logotipo e foto em
`public/` (versões reduzidas de `Referencias/`); contatos e textos em `src/config/brand.ts`.

Fotos dos produtos: envie pelo painel (*Cardápio → produto → Fotos*). Sem foto, o card mostra o logotipo.

## Configurar o Supabase

1. Projeto atual: `comidinhas-da-tati` (ref `qgmtahqwmugdondmkuhb`), organização Mais Creative,
   plano Free, região São Paulo. No plano Free o projeto **pausa após 7 dias sem uso** e não
   tem backup automático.
2. Em *Project Settings → API*, copie a **Project URL** e a chave **anon/publishable**.
3. Coloque em `.env.local`:
   ```
   VITE_SUPABASE_URL=...
   VITE_SUPABASE_ANON_KEY=...
   ```
4. Aplique as migrations de `supabase/migrations/` **em ordem** (SQL Editor do Supabase ou
   `supabase db push` com a CLI). Elas criam tabelas, RLS, funções e o bucket `product-images`.
   Não inserem produtos, preços, horários nem chave Pix: isso é cadastrado depois.
5. Em *Authentication → Sign In / Providers*, **desative "Allow new users to sign up"**. Crie
   a conta da equipe em *Authentication → Users → Add user*.
6. Torne essa conta administradora no SQL Editor (troque pelo e-mail real):
   ```sql
   insert into public.admins (user_id)
   select id from auth.users where email = 'EMAIL_DA_EQUIPE';
   ```
   Para remover: `delete from public.admins where user_id = '...';`

### Como o banco protege os dados

- Visitantes leem só categorias visíveis, produtos ativos, fotos e a agenda.
- Pedidos são criados apenas pela função `create_order`, que recalcula preços e total no
  banco, trava o estoque e o horário (sem venda acima do estoque nem horário acima da
  capacidade) e é idempotente (clique duplo não duplica o pedido).
- O cliente consulta o próprio pedido com **código + token** (`get_order_public`); ninguém
  lista pedidos de outras pessoas.
- "Já fiz o Pix" (`customer_report_pix_paid`) só muda para *Aguardando conferência do
  pagamento*. Confirmar pagamento é ação manual de um administrador.
- **Comprovante do Pix:** o cliente anexa foto/print na página do pedido. Vai para o bucket
  **privado** `payment-receipts`, na pasta do próprio pedido (até 5 arquivos, 5 MB, só imagem);
  o cliente não lista nem lê arquivos. O painel mostra a imagem no detalhe do pedido por link
  temporário. Anexar também marca *Aguardando conferência*, nunca *Confirmado*.
- Cancelar um pedido devolve o estoque reservado; ajustes manuais ficam no histórico
  (`stock_movements`).

**Limite anti-spam** (`20261203120000_order_rate_limit.sql`): até 5 pedidos/hora por telefone,
10/hora por conexão (IP guardado só como hash, apagado em 1 dia) e 60/hora no total.

**Segurança:** tudo com prefixo `VITE_` vai para o navegador. Só a URL e a chave pública
entram aí, e todo acesso é protegido por RLS. A `service_role` key nunca vai para o
frontend, para o repositório nem para variáveis do GitHub Actions deste build.

## Publicação no GitHub Pages

O workflow `.github/workflows/deploy.yml` roda testes e build a cada push na `main`. A
publicação é manual: *Actions → Deploy GitHub Pages → Run workflow* (ou `gh workflow run deploy.yml`).

1. No repositório: *Settings → Pages → Source: GitHub Actions*.
2. *Settings → Secrets and variables → Actions → Variables*: crie `VITE_SUPABASE_URL` e
   `VITE_SUPABASE_ANON_KEY` (valores públicos).
3. Faça push em `main`. O endereço será `https://<usuario>.github.io/<repositorio>/`.

## Variáveis de ambiente

| Variável | Pública? | Onde |
|---|---|---|
| `VITE_SUPABASE_URL` | sim | `.env.local` e variável do Actions |
| `VITE_SUPABASE_ANON_KEY` | sim (protegida por RLS) | `.env.local` e variável do Actions |
| `VITE_BASE_PATH` | sim, opcional | só se quiser base absoluta (padrão `./`) |
