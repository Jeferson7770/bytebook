# Bytebook

Loja de ebooks de programação ("Ebook Dev Fullstack") com checkout via **Pix** integrado ao gateway **Juntos Se Faz** (ambiente de staging/sandbox, sem dinheiro real), com **login de usuários** e **histórico de compras**.

**Aplicação hospedada:** <https://bytebook.onrender.com/> (Render + PostgreSQL no Neon, gateway em staging)

## Sumário

- [Objetivo](#objetivo)
- [Requisitos do desafio](#requisitos-do-desafio)
- [Funcionalidades](#funcionalidades)
- [Tecnologias](#tecnologias)
- [Gateway escolhido e integração](#gateway-escolhido-e-integração)
- [Autenticação e histórico](#autenticação-e-histórico)
- [Endpoints](#endpoints)
- [Estrutura do projeto](#estrutura-do-projeto)
- [Banco de dados](#banco-de-dados)
- [Variáveis de ambiente](#variáveis-de-ambiente)
- [Executando](#executando)
- [Testando manualmente](#testando-manualmente)
- [Testes automatizados](#testes-automatizados)
- [Segurança](#segurança)
- [Decisões técnicas e limitações](#decisões-técnicas-e-limitações)
- [Deploy](#deploy)
- [Uso de Inteligência Artificial](#uso-de-inteligência-artificial)
- [Aplicação hospedada](#aplicação-hospedada)

## Objetivo

Permitir que um usuário cadastrado compre um produto digital, gere um Pix e acompanhe o status do pagamento em tempo real, e consulte o histórico das suas compras. Projeto desenvolvido para o desafio técnico de Desenvolvedor Full Stack Júnior.

## Requisitos do desafio

| Requisito | Onde está atendido |
|---|---|
| Pagamento integrado ao gateway (staging/sandbox) | [Gateway escolhido e integração](#gateway-escolhido-e-integração), `src/gateways/juntosefazGateway.js` |
| README com nome, descrição, objetivo, tecnologias | Início deste arquivo, [Objetivo](#objetivo) e [Tecnologias](#tecnologias) |
| Como rodar o projeto | [Executando](#executando) (Docker e sem Docker) e [Testando manualmente](#testando-manualmente) |
| Variáveis de ambiente e `.env.example` | [Variáveis de ambiente](#variáveis-de-ambiente) e arquivo `.env.example` (sem segredos) |
| Gateway escolhido e explicação da integração | [Gateway escolhido e integração](#gateway-escolhido-e-integração) |
| Funcionalidades | [Funcionalidades](#funcionalidades) |
| Explicação do uso de IA | [Uso de Inteligência Artificial](#uso-de-inteligência-artificial) |
| Link da aplicação hospedada | [Aplicação hospedada](#aplicação-hospedada) |
| Repositório próprio (não é fork) | https://github.com/Jeferson7770/bytebook |

Diferenciais:

| Diferencial | Situação |
|---|---|
| Autenticação | Feito: cadastro, login e logout com sessão em cookie `HttpOnly` ([Autenticação e histórico](#autenticação-e-histórico)) |
| Histórico de transações | Feito: página "Meus pedidos" e `GET /api/me/payments` |
| Webhooks | Não implementado: a documentação da API v1 não descreve envio de eventos; o status é atualizado por consulta periódica ([Webhooks](#webhooks)) |
| Testes | Feito: 52 testes automatizados ([Testes automatizados](#testes-automatizados)) |
| Docker | Feito: `Dockerfile` e `docker-compose.yml` com healthcheck |
| Deploy | Feito: Render (aplicação) e Neon (PostgreSQL) ([Deploy](#deploy)) |
| Segurança | Feito ([Segurança](#segurança)) |
| Documentação da API | Feito: OpenAPI em [`docs/openapi.yaml`](docs/openapi.yaml) |

## Funcionalidades

- **Página de vendas** do ebook, com o conteúdo lido do catálogo em `src/config/products.js`.
- **Checkout responsivo** com máscara e validação de CPF, geração de Pix e botão "copiar código".
- **Status do pagamento** atualizado automaticamente na tela, com feedback de erro por campo (sem `alert`).
- **Autenticação de usuários:** cadastro, login e logout com sessão em cookie `HttpOnly`.
- **Histórico de transações:** página "Meus pedidos" e endpoint `GET /api/me/payments`.
- **Compra com conta, como em um e-commerce comum:** ao clicar em Comprar, quem não está logado é levado para entrar ou criar conta e volta ao checkout. Nome e e-mail do pedido vêm do cadastro; no checkout só se informa o CPF.
- **Persistência** em PostgreSQL e **tratamento centralizado de erros**.
- **Modo de simulação** do gateway e ferramenta de aprovação para testes.
- **Documentação da API** em OpenAPI: [`docs/openapi.yaml`](docs/openapi.yaml).
- **Testes automatizados** da API, da autenticação e da integração com o gateway.
- **Docker e Docker Compose**, com healthcheck.

## Tecnologias

| Tecnologia | Uso |
|---|---|
| Node.js 20 + Express 5 | API e servidor web |
| EJS | Renderização das páginas (vendas, checkout, conta, pedidos) |
| PostgreSQL 16 + `pg` | Persistência (queries parametrizadas) |
| Axios | Chamadas HTTP ao gateway (com timeout) |
| Zod | Validação dos dados recebidos |
| `crypto` (scrypt) do Node | Hash de senhas, sem dependências extras |
| Helmet | Cabeçalhos de segurança e CSP |
| express-rate-limit | Limite de requisições por IP |
| dotenv | Variáveis de ambiente |
| Docker / Docker Compose | Ambiente reproduzível |
| Render | Hospedagem da aplicação (Web Service com Docker) |
| Neon | PostgreSQL gerenciado usado na versão hospedada |
| `node:test` | Testes automatizados |

## Gateway escolhido e integração

**Juntos Se Faz** — https://www.juntosefaz.com.br/gateway (ambiente Staging, API v1).

Base URL: `https://www.juntosefaz.com.br/gateway/api/v1`, autenticação por `Authorization: Bearer <token>`.

| Ação da aplicação | Chamada ao gateway |
|---|---|
| Criar pagamento Pix | `POST /payments` com `amount` (em reais), `currency: "BRL"`, `method: "pix"`, `reference`, `description`, `name`, `email`. A resposta traz `id`, `status` e `pix_code` |
| Consultar status | `GET /payments/:id` |
| Simular aprovação (só testes) | `POST /payments/:id/approve` |

Fluxo de uma compra:

1. A página envia **apenas** o `productId` e os dados do cliente para `POST /api/payments`. O preço e o nome do produto vêm do catálogo no servidor, nunca do navegador.
2. O servidor valida tudo com Zod (inclui validação de CPF pelos dígitos verificadores).
3. A transação é gravada no PostgreSQL como `PENDING` **antes** de chamar o gateway. Se o gateway falhar, ela fica `FAILED`.
4. O servidor cria o pagamento no gateway usando `JUNTOSEFAZ_API_KEY` (a chave existe só no servidor). O valor é convertido de centavos (usados internamente) para reais, que é o que o gateway espera. O CPF não é enviado ao gateway, pois ele não usa esse campo.
5. O id do pagamento, o `pix_code` e o status são salvos e o código Pix é devolvido à página.
6. A página consulta `GET /api/payments/:reference` a cada 5 segundos. Enquanto o status é `PENDING`, o servidor consulta o gateway no máximo a cada 15 s por pagamento (o gateway limita 120 req/min por IP) e atualiza o banco.
7. Quando o pagamento é confirmado, a tela mostra a confirmação e apaga nome, e-mail e CPF do formulário.

Status do gateway → status interno: `approved`/`confirmed`/`captured` → `PAID`; `declined`/`failed` → `FAILED`; `expired` → `EXPIRED`; `cancelled` → `CANCELED`; `pending` e demais → `PENDING`. Um status final nunca é sobrescrito.

### Particularidades do sandbox

O staging é **simulado e não persiste dados**: `GET /payments/:id` responde `pending` para qualquer ID e o `pix_code` retornado não pode ser pago. Por isso, fora de produção a tela exibe o botão **"Simular pagamento aprovado"**, que chama `POST /payments/:id/approve` no gateway e atualiza o status. Com `NODE_ENV=production` o botão some e a rota responde 404.

Com `JUNTOSEFAZ_SANDBOX_MOCK=true` o gateway é simulado localmente (sem chamadas externas): o Pix passa para `PAID` automaticamente após 15 segundos. Serve para testar sem token; a integração real fica ativa com o mock desligado.

### Webhooks

Na referência da API v1, `/webhooks` é apenas mais um recurso simulado do staging (cria uma resposta de exemplo e não grava dados). A documentação não descreve envio de eventos para a aplicação, formato do payload nem assinatura. Por isso não há endpoint receptor de webhook neste projeto, e a atualização de status é feita por consulta periódica (polling), descrita acima.

## Autenticação e histórico

- **Cadastro e login** com nome, e-mail e senha (mínimo de 8 e máximo de 128 caracteres).
- **Senhas** guardadas apenas como hash **scrypt** com sal único (`src/utils/password.js`), comparado em tempo constante.
- **Sessão no servidor:** o login gera um token aleatório de 256 bits, enviado em um cookie `sid` (`HttpOnly`, `SameSite=Lax` e `Secure` em produção). No banco fica só o **hash SHA-256** do token, então um vazamento do banco não entrega sessões válidas. A sessão dura 7 dias e é apagada no logout.
- **Login sem vazar informação:** e-mail inexistente e senha errada têm a mesma resposta e levam o mesmo tempo.
- **Rate limit** nas rotas de login e cadastro (20 tentativas a cada 15 minutos por IP).
- **Histórico:** `GET /api/me/payments` e a página `/pedidos` listam só as compras do usuário logado, da mais recente para a mais antiga. O código Pix só aparece enquanto o pagamento está pendente. Pedidos pendentes têm o botão "Verificar status".
- **Dono do pedido:** o vínculo da compra com o usuário vem da **sessão**, nunca do corpo da requisição. Nome e e-mail do pedido também vêm da conta; se o corpo trouxer outros, são ignorados.

## Endpoints

| Método | Rota | Descrição |
|---|---|---|
| GET | `/` | Página de vendas do ebook |
| GET | `/checkout` | Página de checkout (exige login; sem sessão redireciona para `/entrar?next=/checkout`) |
| GET | `/entrar`, `/cadastro` | Páginas de login e cadastro |
| GET | `/pedidos` | Histórico de compras (exige login; sem sessão redireciona para `/entrar`) |
| POST | `/api/auth/register` | Cria a conta e abre a sessão. Body: `name`, `email`, `password` |
| POST | `/api/auth/login` | Abre a sessão. Body: `email`, `password` |
| POST | `/api/auth/logout` | Encerra a sessão |
| GET | `/api/auth/me` | Usuário logado (401 sem sessão) |
| POST | `/api/payments` | Cria um pagamento Pix (**exige login**, 401 sem sessão). Body: `productId`, `customerDocument`. Nome e e-mail vêm da conta |
| GET | `/api/payments/:reference` | Consulta o status de um pagamento |
| GET | `/api/me/payments` | Histórico do usuário logado (401 sem sessão) |
| POST | `/api/payments/:reference/simulate-approval` | Simula a aprovação (só fora de produção) |
| GET | `/health` | Healthcheck (inclui o banco de dados) |

Erros seguem o formato `{ "success": false, "error": { "code", "message", "details?" } }`. Status de pagamento possíveis: `PENDING`, `PAID`, `FAILED`, `EXPIRED`, `CANCELED`. Detalhes de cada rota em [`docs/openapi.yaml`](docs/openapi.yaml).

## Estrutura do projeto

```
src/
  app.js                  servidor Express, segurança e registro das rotas
  config/                 env.js, db.js (tabelas), products.js (catálogo)
  routes/                 paymentRoutes.js, authRoutes.js
  controllers/            paymentController.js, authController.js
  middlewares/            validateCheckout, validateAuth, session, errorHandler
  services/               checkoutService.js, authService.js (regras de negócio)
  repositories/           transactionRepository, userRepository, sessionRepository (SQL)
  gateways/               juntosefazGateway.js (única parte que fala com o gateway)
  utils/                  cpf, password, paymentStatus, AppError, safeError
  views/                  landing, index (checkout), login, register, orders, partials
public/                   css/ e js/ (main.js, auth.js, orders.js)
tests/                    testes automatizados e helpers/fakes.js
docs/openapi.yaml         documentação da API
neon.ts                   configuração do Neon CLI (opcional; o app não depende dele)
```

Fluxo interno: rota → validação → controller → service (regras) → repository (banco) ou gateway (serviço externo).

## Banco de dados

As tabelas são criadas automaticamente na primeira execução (`src/config/db.js`). Bancos criados antes do login ganham a nova coluna sem perder dados.

| Tabela | Conteúdo |
|---|---|
| `users` | `id`, `name`, `email` (único), `password_hash`, `created_at` |
| `sessions` | `token_hash` (chave), `user_id`, `expires_at`, `created_at` |
| `transactions` | `reference` (único), `user_id` (dono da compra), produto, `amount_cents`, dados do cliente, `gateway_transaction_id`, `status`, `pix_code`, datas |

O valor é guardado em **centavos** (inteiro), e o status só aceita os 5 valores válidos (`CHECK`).

## Variáveis de ambiente

Copie `.env.example` para `.env` e preencha:

| Variável | Descrição |
|---|---|
| `PORT` | Porta da aplicação (padrão 3000) |
| `NODE_ENV` | `development` ou `production` (em `production` a simulação de aprovação é desativada e o cookie de sessão fica `Secure`) |
| `DATABASE_URL` | Conexão do PostgreSQL: local (`postgres://usuario:senha@localhost:5432/banco`) ou Neon (URL com `?sslmode=require`) |
| `DATABASE_URL_UNPOOLED` | Opcional. URL direta (sem pooler) do Neon, útil para migrações; o app não a utiliza |
| `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` | Credenciais do banco criado pelo Docker Compose |
| `DB_PORT` | Porta do banco exposta no seu computador (padrão 5433) |
| `JUNTOSEFAZ_BASE_URL` | URL base da API do gateway (staging) |
| `JUNTOSEFAZ_API_KEY` | Token do painel do gateway (**não commitar**). Obrigatório, a menos que o mock esteja ligado |
| `JUNTOSEFAZ_SANDBOX_MOCK` | `true` para simular o gateway localmente |
| `ENABLE_SANDBOX_TOOLS` | `true` mantém o botão "Simular pagamento aprovado" também com `NODE_ENV=production` (demo hospedada no staging) |

O `.env` está no `.gitignore`; só o `.env.example` é versionado. A senha do banco só é aplicada na **primeira** criação do volume: para trocá-la depois, use `docker compose down -v` (apaga os dados) ou `ALTER USER` dentro do banco.

## Executando

### Com Docker (recomendado)

```bash
cp .env.example .env      # edite: coloque seu token de staging ou ligue o mock
docker compose up --build
```

Acesse http://localhost:3000. Para parar: `Ctrl+C` e `docker compose down`.

### Sem Docker

```bash
cp .env.example .env
npm install
npm start                 # ou: npm run dev
```

Requer Node 20+ e um PostgreSQL acessível em `DATABASE_URL` (pode ser um banco local ou um banco do Neon).

## Testando manualmente

1. Abra http://localhost:3000 e clique em **Comprar**.
2. Você será levado para **Entrar**; clique em **Criar conta** e cadastre nome, e-mail e senha (dados fictícios). Ao concluir, volta ao checkout.
3. O checkout mostra seu nome e e-mail da conta; informe só o CPF. CPF de teste válido: `529.982.247-25`.
4. Clique em **Gerar Pagamento Pix**. Com o gateway real, o código começa com `SIMULATED_PIX_NOT_PAYABLE_payments_`.
5. Clique em **Simular pagamento aprovado**: o status muda para **Pago** e os dados do formulário são apagados.
6. Logado, abra **Meus pedidos** para ver a compra no histórico.
7. Para ver o banco: `docker exec -it juntosefaz_db psql -U postgres -d juntosefaz_store -c "SELECT id, reference, status, user_id FROM transactions ORDER BY id DESC;"`

## Testes automatizados

```bash
npm test
```

São 52 testes (`node:test`), sem precisar de PostgreSQL nem de rede:

| Arquivo | O que cobre |
|---|---|
| `tests/cpf.test.js` | Validação do CPF pelos dígitos verificadores |
| `tests/paymentStatus.test.js` | Tradução dos status do gateway para os status internos |
| `tests/products.test.js` | Catálogo de produtos no servidor |
| `tests/password.test.js` | Hash scrypt: sal único, verificação correta e hashes malformados |
| `tests/api.test.js` | **API:** páginas, cabeçalhos de segurança, `/health`, criação e consulta de pagamentos, preço enviado pelo cliente ignorado, validação (400), JSON inválido, corpo grande (413), 404 padronizado e aprovação simulada |
| `tests/auth.test.js` | **Autenticação e histórico:** cadastro, e-mail repetido (409), validação, login sem vazar se o e-mail existe, cookie `HttpOnly`/`SameSite`, sessão expirada, logout, histórico isolado por usuário, `userId` do corpo ignorado, visitante sem permissão para comprar e páginas protegidas |
| `tests/auth.ratelimit.test.js` | Bloqueio (429) após muitas tentativas de login |
| `tests/gateway.integration.test.js` | **Integração com o gateway:** um servidor HTTP local faz o papel do Juntos Se Faz e os testes conferem o que o app envia (`Bearer`, valor em reais, sem CPF), a mudança para `PAID`, o limite de consultas, o `approve` e o tratamento de falha (502 e status `FAILED`) |

Nos testes de API, o banco é substituído por uma versão em memória (`tests/helpers/fakes.js`); o restante do código roda de verdade.

## Segurança

- Credenciais só em variáveis de ambiente; `.env` fora do Git e da imagem Docker.
- Preço definido no servidor (o cliente não consegue alterar o valor).
- Referências de pagamento aleatórias (UUID) e resposta pública sem dados pessoais do cliente.
- Minimização de dados: o CPF não é enviado ao gateway.
- Senhas com scrypt e sal único; sessões com token aleatório guardado só como hash; cookie `HttpOnly`, `SameSite=Lax` e `Secure` em produção.
- Validação de entradas no servidor (Zod) e queries SQL parametrizadas.
- Logs de erro sem cabeçalhos de autenticação.
- Helmet (CSP, sem scripts inline), rate limiting (pagamentos, login e consulta) e limite de tamanho do corpo.
- Container como usuário não-root; banco do Docker Compose exposto apenas em `127.0.0.1`.
- Em produção, a conexão com o banco do Neon usa SSL (`sslmode=require` na `DATABASE_URL`).

## Decisões técnicas e limitações

- **Polling em vez de webhook:** a documentação do gateway não descreve envio de eventos para a aplicação.
- **Preço no servidor e valores em centavos:** evita adulteração pelo cliente e erros de arredondamento.
- **Sessão no banco em vez de JWT:** permite encerrar a sessão de verdade no logout e não expõe segredos no cookie.
- **Compra exige conta:** como em um e-commerce comum, o cadastro acontece na hora de comprar e o pedido usa o nome e o e-mail da conta. Isso dá histórico a todas as compras e evita pedidos anônimos.
- **Sem recuperação de senha e sem confirmação de e-mail:** fora do escopo do desafio.
- **Staging simulado:** o pagamento só chega a "Pago" pelo botão de aprovação simulada (ou pelo mock).
- **Entrega do ebook:** o projeto não envia o arquivo após o pagamento; o foco é o fluxo de pagamento.

## Deploy

A versão hospedada usa **Render** (aplicação, com o `Dockerfile`) e **Neon** (PostgreSQL gerenciado). Endereço: <https://bytebook.onrender.com/>.

Como foi publicado:

1. **Banco:** projeto criado no Neon; a string de conexão (`DATABASE_URL`, com `sslmode=require`) foi copiada para o Render. As tabelas são criadas sozinhas na primeira inicialização.
2. **Aplicação:** *Web Service* no Render a partir do repositório do GitHub, ambiente **Docker**, branch `main`, health check em `/health`.
3. **Variáveis de ambiente no Render** (os valores ficam só no painel, nunca no Git):

| Variável | Valor |
|---|---|
| `DATABASE_URL` | URL de conexão do Neon |
| `JUNTOSEFAZ_API_KEY` | Token do gateway (staging) |
| `JUNTOSEFAZ_BASE_URL` | `https://www.juntosefaz.com.br/gateway/api/v1` |
| `JUNTOSEFAZ_SANDBOX_MOCK` | `false` |
| `NODE_ENV` | `production` |
| `ENABLE_SANDBOX_TOOLS` | `true` (mantém o botão "Simular pagamento aprovado" na demo; use `false` com pagamentos reais) |

4. A cada `git push` na branch `main`, o Render reconstrói e publica a aplicação.

Em produção o app confia no proxy HTTPS (`trust proxy`), o que permite marcar o cookie de sessão como `Secure`. Com `NODE_ENV=production` a simulação de aprovação fica desativada, a menos que `ENABLE_SANDBOX_TOOLS=true`.

O projeto roda em qualquer serviço que execute Docker e ofereça PostgreSQL; Render e Neon foram a escolha por terem plano gratuito.

## Uso de Inteligência Artificial

- **Ferramenta:** Claude (Anthropic), usado como aliado de desenvolvimento e revisão.
- **Como trabalhei:** estudei a documentação do gateway Juntos Se Faz e, com a IA, desenvolvi o projeto por partes, de forma separada e organizada (configuração, banco de dados, validação, integração com o gateway, serviço de checkout, autenticação, histórico, front-end, Docker, testes e documentação). Participei da análise, da verificação e da checagem do código em cada etapa.
- **Etapas e trechos com apoio de IA:** análise do projeto contra o enunciado do desafio e a documentação do gateway; correções de segurança (preço definido no servidor, referências aleatórias, resposta sem dados pessoais, rate limit, cabeçalhos de segurança); organização em camadas (rotas, controller, service, repository, gateway); validação com Zod e CPF; autenticação (cadastro, login, sessões) e histórico de compras; polling de status no front-end; Dockerfile e Docker Compose; testes automatizados; páginas de venda, checkout, conta e pedidos; README e documentação OpenAPI.
- **Finalidade:** acelerar a escrita do código, apontar falhas e inconsistências (por exemplo, valor enviado em centavos a um gateway que espera reais) e alinhar a integração à documentação oficial.
- **Minha participação:** forneci a documentação do gateway, conferi o que foi proposto, executei o projeto com Docker, diagnostiquei problemas de ambiente que surgiram (porta ocupada, variáveis de ambiente, senha do banco), testei o fluxo completo (geração do Pix, consulta de status e aprovação simulada) contra o ambiente de staging do gateway com o meu token, criei o banco no Neon, publiquei a aplicação no Render e validei o fluxo no site hospedado.
- **Revisão e validação:** o código foi revisado por mim a cada etapa e validado na prática com a execução em Docker e os testes contra o staging; os testes automatizados cobrem validação de CPF, normalização de status, catálogo de produtos, autenticação, histórico, os endpoints da API e a integração com o gateway.

## Aplicação hospedada

<https://bytebook.onrender.com/>

Como testar na versão hospedada (gateway em staging, sem dinheiro real):

1. Abra o link e clique em **Comprar**; crie uma conta com dados fictícios.
2. No checkout informe o CPF de teste `529.982.247-25` e clique em **Gerar Pagamento Pix**.
3. Clique em **Simular pagamento aprovado**: o status muda para **Pago**.
4. Abra **Meus pedidos** (menu da conta) para ver o histórico.

Observação: no plano gratuito do Render a aplicação "dorme" após 15 minutos sem acessos, e o primeiro acesso depois disso pode levar cerca de 1 minuto para responder.
