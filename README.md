# Bytebook

Loja de ebooks de programação ("Ebook Dev Fullstack") com checkout via **Pix** integrado ao gateway **Juntos Se Faz** (ambiente de staging/sandbox, sem dinheiro real).

## Objetivo

Permitir que um usuário compre um produto digital, gere um Pix e acompanhe o status do pagamento em tempo real. Projeto desenvolvido para o desafio técnico de Desenvolvedor Full Stack Júnior.

## Tecnologias

| Tecnologia | Uso |
|---|---|
| Node.js 20 + Express 5 | API e servidor web |
| EJS | Renderização da página de checkout |
| PostgreSQL 16 + `pg` | Persistência (queries parametrizadas) |
| Axios | Chamadas HTTP ao gateway (com timeout) |
| Zod | Validação dos dados recebidos |
| Helmet | Cabeçalhos de segurança e CSP |
| express-rate-limit | Limite de requisições por IP |
| dotenv | Variáveis de ambiente |
| Docker / Docker Compose | Ambiente reproduzível |
| `node:test` | Testes automatizados |

## Gateway escolhido

**Juntos Se Faz** — https://www.juntosefaz.com.br/gateway (ambiente Staging, API v1).

## Como a integração funciona

Base URL: `https://www.juntosefaz.com.br/gateway/api/v1`, autenticação por `Authorization: Bearer <token>`.

| Ação da aplicação | Chamada ao gateway |
|---|---|
| Criar pagamento Pix | `POST /payments` com `amount` (em reais), `currency: "BRL"`, `method: "pix"`, `reference`, `description`, `name`, `email`. A resposta traz `id`, `status` e `pix_code` |
| Consultar status | `GET /payments/:id` |
| Simular aprovação (só testes) | `POST /payments/:id/approve` |

Fluxo:

1. A página envia **apenas** o `productId` e os dados do cliente para `POST /api/payments`. O preço e o nome do produto vêm do catálogo no servidor (`src/config/products.js`), nunca do navegador.
2. O servidor valida tudo com Zod (inclui validação de CPF pelos dígitos verificadores).
3. A transação é gravada no PostgreSQL como `PENDING` **antes** de chamar o gateway. Se o gateway falhar, ela fica `FAILED`.
4. O servidor cria o pagamento no gateway usando `JUNTOSEFAZ_API_KEY` (a chave existe só no servidor). O valor é convertido de centavos (usados internamente) para reais, que é o que o gateway espera. O CPF não é enviado ao gateway, pois ele não usa esse campo.
5. O id do pagamento, o `pix_code` e o status são salvos e o código Pix é devolvido à página.
6. A página consulta `GET /api/payments/:reference` a cada 5 segundos. Enquanto o status é `PENDING`, o servidor consulta o gateway no máximo a cada 15 s por pagamento (o gateway limita 120 req/min por IP) e atualiza o banco.

Status do gateway → status interno: `approved`/`confirmed`/`captured` → `PAID`; `declined`/`failed` → `FAILED`; `expired` → `EXPIRED`; `cancelled` → `CANCELED`; `pending` e demais → `PENDING`.

### Particularidades do sandbox

O staging é **simulado e não persiste dados**: `GET /payments/:id` responde `pending` para qualquer ID e o `pix_code` retornado não pode ser pago. Por isso, fora de produção a tela exibe o botão **"Simular pagamento aprovado"**, que chama `POST /payments/:id/approve` no gateway e atualiza o status. Com `NODE_ENV=production` o botão some e a rota responde 404.

Com `JUNTOSEFAZ_SANDBOX_MOCK=true` o gateway é simulado localmente (sem chamadas externas): o Pix passa para `PAID` automaticamente após 15 segundos.

### Webhooks

Na referência da API v1, `/webhooks` é apenas mais um recurso simulado do staging (cria uma resposta de exemplo e não grava dados). A documentação não descreve envio de eventos para a aplicação, formato do payload nem assinatura. Por isso não há endpoint receptor de webhook neste projeto, e a atualização de status é feita por consulta periódica (polling), descrita acima.

## Endpoints

| Método | Rota | Descrição |
|---|---|---|
| GET | `/` | Página de vendas do ebook |
| GET | `/checkout` | Página de checkout (formulário e Pix) |
| POST | `/api/payments` | Cria um pagamento Pix. Body: `productId`, `customerName`, `customerEmail`, `customerDocument` |
| GET | `/api/payments/:reference` | Consulta o status de um pagamento |
| POST | `/api/payments/:reference/simulate-approval` | Simula a aprovação (só fora de produção) |
| GET | `/health` | Healthcheck (inclui o banco de dados) |

Erros seguem o formato `{ "success": false, "error": { "code", "message", "details?" } }`.

Status possíveis: `PENDING`, `PAID`, `FAILED`, `EXPIRED`, `CANCELED`.

## Funcionalidades

- Página de vendas do ebook (conteúdo lido do catálogo em `src/config/products.js`)
- Checkout responsivo com máscara e validação de CPF
- Geração de Pix com botão "copiar código"
- Status do pagamento atualizado automaticamente na tela
- Feedback de erro por campo e mensagens visuais (sem `alert`)
- Persistência em PostgreSQL
- Tratamento centralizado de erros
- Modo de simulação do gateway e ferramenta de aprovação para testes
- Documentação da API em OpenAPI: [`docs/openapi.yaml`](docs/openapi.yaml)
- Testes automatizados da API e da integração com o gateway, Docker/Docker Compose e healthcheck

> Não implementado: autenticação e histórico de transações. Sem login, uma listagem exporia dados de clientes; por isso a consulta é feita apenas pela referência UUID de cada pagamento.

## Variáveis de ambiente

Copie `.env.example` para `.env` e preencha:

| Variável | Descrição |
|---|---|
| `PORT` | Porta da aplicação (padrão 3000) |
| `NODE_ENV` | `development` ou `production` (em `production` a simulação de aprovação é desativada) |
| `DATABASE_URL` | Conexão do PostgreSQL (execução local) |
| `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` | Credenciais do banco criado pelo Docker Compose |
| `JUNTOSEFAZ_BASE_URL` | URL base da API do gateway (staging) |
| `JUNTOSEFAZ_API_KEY` | Token do painel do gateway (**não commitar**). Obrigatório, a menos que o mock esteja ligado |
| `JUNTOSEFAZ_SANDBOX_MOCK` | `true` para simular o gateway localmente |

O `.env` está no `.gitignore`; só o `.env.example` é versionado.

## Executando

### Com Docker (recomendado)

```bash
cp .env.example .env      # edite e coloque seu token de staging
docker compose up --build
```

Acesse http://localhost:3000. A tabela é criada automaticamente na primeira execução.

### Sem Docker

```bash
cp .env.example .env
npm install
npm start                 # ou: npm run dev
```

Requer Node 20+ e um PostgreSQL acessível em `DATABASE_URL`.

### Testes

```bash
npm test
```

São 29 testes automatizados (`node:test`), sem precisar de PostgreSQL nem de rede:

| Arquivo | O que cobre |
|---|---|
| `tests/cpf.test.js` | Validação do CPF pelos dígitos verificadores |
| `tests/paymentStatus.test.js` | Tradução dos status do gateway para os status internos |
| `tests/products.test.js` | Catálogo de produtos no servidor |
| `tests/api.test.js` | **API:** páginas, cabeçalhos de segurança, `/health`, criação e consulta de pagamentos, preço enviado pelo cliente ignorado, validação (400), JSON inválido, corpo grande (413), 404 padronizado e aprovação simulada |
| `tests/gateway.integration.test.js` | **Integração com o gateway:** um servidor HTTP local faz o papel do Juntos Se Faz e os testes conferem o que o app envia (`Bearer`, valor em reais, sem CPF), a mudança para `PAID`, o limite de consultas, o `approve` e o tratamento de falha (502 e status `FAILED`) |

Nos testes de API, o banco é substituído por uma versão em memória (`tests/helpers/fakes.js`); o restante do código roda de verdade.

## Segurança

- Credenciais só em variáveis de ambiente; `.env` fora do Git e da imagem Docker.
- Preço definido no servidor (o cliente não consegue alterar o valor).
- Referências de pagamento aleatórias (UUID) e resposta pública sem dados pessoais do cliente.
- Minimização de dados: o CPF não é enviado ao gateway.
- Validação de entradas no servidor (Zod) e queries SQL parametrizadas.
- Logs de erro sem cabeçalhos de autenticação.
- Helmet (CSP, sem scripts inline), rate limiting e limite de tamanho do corpo.
- Container como usuário não-root; banco exposto apenas em `127.0.0.1`.

## Uso de Inteligência Artificial

- **Ferramenta:** Claude (Anthropic), usado como aliado de desenvolvimento e revisão.
- **Como trabalhei:** estudei a documentação do gateway Juntos Se Faz e, com a IA, desenvolvi o projeto por partes, de forma separada e organizada (configuração, banco de dados, validação, integração com o gateway, serviço de checkout, front-end, Docker, testes e documentação). Participei da análise, da verificação e da checagem do código em cada etapa.
- **Etapas e trechos com apoio de IA:** análise do projeto contra o enunciado do desafio e a documentação do gateway; correções de segurança (preço definido no servidor, referências aleatórias, resposta sem dados pessoais, rate limit, cabeçalhos de segurança); organização em camadas (rotas, controller, service, repository, gateway); validação com Zod e CPF; polling de status no front-end; Dockerfile e Docker Compose; testes automatizados; páginas de venda e de checkout; README e documentação OpenAPI.
- **Finalidade:** acelerar a escrita do código, apontar falhas e inconsistências (por exemplo, valor enviado em centavos a um gateway que espera reais) e alinhar a integração à documentação oficial.
- **Minha participação:** forneci a documentação do gateway, conferi o que foi proposto, executei o projeto com Docker, diagnostiquei problemas de ambiente que surgiram (porta ocupada, variáveis de ambiente, senha do banco) e testei o fluxo completo (geração do Pix, consulta de status e aprovação simulada) contra o ambiente de staging do gateway com o meu token.
- **Revisão e validação:** o código foi revisado por mim a cada etapa e validado na prática com a execução em Docker e os testes contra o staging; os testes automatizados cobrem validação de CPF, normalização de status, catálogo de produtos, os endpoints da API e a integração com o gateway.

## Aplicação hospedada

[]
