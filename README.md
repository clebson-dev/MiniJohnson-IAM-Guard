# MiniJohnson IAM Guard

MVP full-stack de governança, certificação e recertificação de acessos de
terceiros, com ABAC, PAM, identidades não-humanas (NHI), agente de triagem
explicável, aprovações com segregação de funções, auditoria encadeada e
persistência em PostgreSQL.

O layout e as seis abas do protótipo original foram preservados. O que mudou é
que agora existe backend real, autenticação local com MFA/TOTP, banco de dados,
sessões, auditoria persistida e deploy em produção.

## Demonstração

**URL definitiva (ativa):** <https://minijohnsoniamguard.clebson.dev.br>

**URL temporária (fallback):** <https://keyboards-strip-liver-cleveland.trycloudflare.com>

> A URL `trycloudflare.com` usa um Cloudflare Quick Tunnel e muda se o serviço
> `cloudflared` for reiniciado. A URL definitiva depende da criação do túnel
> nomeado no Cloudflare, apontando para `http://10.10.10.180:3000` (CTs de túnel)
> ou `http://127.0.0.1:3000` (dentro do CT 180). Veja
> [Publicação permanente](#publicação-permanente).

### Credenciais de demonstração

| Item | Valor |
| --- | --- |
| Senha de todos os usuários | `MiniJohnson#2026` |
| Segredo TOTP compartilhado | `JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP` |
| QR Code / configuração do autenticador | `/setup.html?token=<SETUP_TOKEN>` |

O `SETUP_TOKEN` fica no `.env` do servidor e não deve ser divulgado. O segredo
TOTP é compartilhado apenas para a demonstração; em uso real, cada usuário deve
ter um segredo próprio.

| Usuário | E-mail | Papel | Uso na banca |
| --- | --- | --- | --- |
| Ana Ribeiro | `admin@minijohnson.local` | ADMIN | Administração e visão completa |
| Clebson Johnson | `clebson@minijohnson.local` | SPONSOR | Abrir solicitações |
| Mariana Costa | `mariana.costa@minijohnson.local` | APPROVER | Aprovar TI/Cloud e campanha |
| Roberto Almeida | `roberto.almeida@minijohnson.local` | APPROVER | Aprovar Facilities/IoT |
| Fernanda Lima | `fernanda.lima@minijohnson.local` | APPROVER | Aprovar Service Desk |
| Carlos Silva | `carlos.silva@minijohnson.local` | CISO | Aprovar acesso privilegiado |
| Helena Souza | `helena.souza@minijohnson.local` | AUDITOR | Auditoria, órfãos e SLA |
| Rafael Mendes | `rafael.mendes@minijohnson.local` | IAM_ANALYST | Triagem XAI e operação IAM |

## O que está implementado

- Seis abas preservadas: Visão Geral, Inventário & Matriz, Ciclo de Vida & ABAC,
  Campanha, Auditoria & Exceções e Roteiro da Banca.
- Login local com senha Argon2id, TOTP de 6 dígitos, sessão em banco e cookie
  `HttpOnly`, `SameSite=Lax` e `Secure` atrás de HTTPS.
- PostgreSQL 16 com migrações idempotentes e seed de demonstração.
- Solicitações de acesso com ticket Jira (dry-run), aprovação do proprietário e
  aprovação adicional do CISO para acesso privilegiado.
- Segregação de funções: solicitante não aprova a própria solicitação e não pode
  ser o aprovador dela.
- Provisionamento com TTL e menor privilégio (Entra ID e BeyondTrust em
  dry-run).
- Motor ABAC real no servidor, com avaliação persistida e auditada.
- Eventos de ciclo de vida: fim de contrato, mudança de função e inatividade.
- Campanha de recertificação `CAMP-Q4-2026`, com SLA D+5 em 09/12/2026 e D+7 em
  11/12/2026.
- Agente XAI determinístico e versionado (`2026.12-v1`), com decisão humana.
- Varredura de acessos órfãos e suspensão preventiva por SLA.
- Auditoria append-only com hash chain SHA-256, verificação de integridade e
  exportação CSV.
- Jobs agendados de TTL, órfãos e SLA.
- Docker Compose com `app`, `db`, `backup` e perfil opcional `cloudflared`.
- Smoke test end-to-end em `scripts/smoke.mjs`.

## Arquitetura

```mermaid
flowchart LR
    B["Navegador<br/>HTML + JS puro"] -->|HTTPS| CF["Cloudflare Tunnel"]
    CF -->|HTTP 10.10.10.180:3000| A["Fastify<br/>API + arquivos estáticos"]
    A -->|pg| D[("PostgreSQL 16")]
    A --> J["Jobs: TTL, órfãos, SLA"]
    BK["Container backup"] -->|pg_dump diário| V[("./backups")]
    D --> BK
```

- O frontend é JavaScript puro com ES Modules, Tailwind compilado e assets
  locais. Não há CDN em produção.
- O backend é Fastify em JavaScript, com validação Zod, `pg`, Argon2id, TOTP,
  `node-cron` e auditoria própria.
- O app publica a porta `3000` conforme `APP_BIND_IP`. Padrão local:
  `127.0.0.1`. Em produção no CT 180: `0.0.0.0`, para que os CTs de Cloudflare
  Tunnel (`10.10.10.101` e `10.10.10.102`) alcancem
  `http://10.10.10.180:3000` pela rede interna `vmbr1`. A porta não é exposta
  fora dessa rede privada.
- As integrações corporativas estão em **dry-run explícito**: Jira, Entra ID,
  BeyondTrust PAM e ERP/RH. Nenhuma credencial real é usada nesta fase.

## Stack

| Camada | Tecnologia |
| --- | --- |
| Frontend | HTML5, JavaScript puro (ES Modules), Tailwind CSS 3.4.17 compilado, Chart.js e Lucide locais |
| Backend | Node.js 22, Fastify 5, Zod, `pg`, `node-cron` |
| Autenticação | Argon2id, TOTP (`otplib`), sessões em PostgreSQL |
| Banco | PostgreSQL 16 |
| Deploy | Docker Compose, Cloudflare Tunnel, Debian 12 em CT LXC |
| Testes | 13 testes unitários com `node:test` + smoke test E2E com `otplib` |

## Como executar localmente

### Opção 1 — Docker Compose (recomendada)

Pré-requisitos: Docker com Compose.

```bash
cp .env.example .env
# Edite o .env: POSTGRES_PASSWORD, TOTP_ENCRYPTION_KEY, SETUP_TOKEN e APP_ORIGIN
docker compose up -d --build
```

Para acesso local em HTTP, ajuste no `.env`:

```dotenv
APP_ORIGIN=http://127.0.0.1:3000
COOKIE_SECURE=false
```

Depois acesse `http://127.0.0.1:3000/login.html` e configure o autenticador em
`http://127.0.0.1:3000/setup.html?token=<SETUP_TOKEN>`.

Para gerar segredos:

```bash
openssl rand -base64 32   # TOTP_ENCRYPTION_KEY (32 bytes)
openssl rand -hex 32      # SETUP_TOKEN
openssl rand -hex 24      # POSTGRES_PASSWORD
```

### Opção 2 — Node.js + PostgreSQL local

Pré-requisitos: Node.js 22+ e PostgreSQL 16 em `localhost:5432`.

```bash
npm install
# Configure DATABASE_URL no .env
npm run db:migrate
npm run db:seed
npm start
```

Acesse `http://localhost:3000`. Em desenvolvimento, o seed também grava
`demo/setup.json` com as credenciais sintéticas.

## Scripts

| Script | Efeito |
| --- | --- |
| `npm start` | Inicia a API e o frontend em `server/index.js` |
| `npm run dev` | Inicia com `node --watch` |
| `npm run db:migrate` | Aplica o schema idempotente |
| `npm run db:seed` | Cria a seed se o banco estiver vazio |
| `npm run build:web` | Compila Tailwind e copia vendor/fontes locais |
| `npm run build:css` | Compila apenas o CSS |
| `npm run copy:vendor` | Copia Chart.js, Lucide e Inter para `public/vendor` e `public/fonts` |
| `npm run smoke` | Executa o smoke test E2E contra `SMOKE_BASE_URL` |
| `npm test` | Executa testes unitários com `node --test` |

Exemplo de smoke test contra produção:

```powershell
$env:SMOKE_BASE_URL='https://sua-url-publica.example'; npm run smoke
```

> O smoke test **altera o banco**. Depois dele, restaure a seed limpa antes da
> apresentação.

## Estrutura

```text
.
├── Dockerfile
├── docker-compose.yml
├── .env.example
├── public/
│   ├── index.html              # Shell da aplicação autenticada
│   ├── login.html              # Login com senha + TOTP
│   ├── setup.html              # QR Code do autenticador (token privado)
│   ├── src/css/                # Tailwind compilado + estilos
│   ├── src/js/
│   │   ├── main.js             # Bootstrap autenticado
│   │   ├── login.js            # Fluxo de login
│   │   ├── setup.js            # Fluxo de configuração TOTP
│   │   ├── services/api.js     # Cliente HTTP e tratamento de 401
│   │   ├── services/store.js   # Snapshot da API + ações assíncronas
│   │   ├── components/         # Cabeçalho, cards, gráficos e modais
│   │   └── pages/              # As seis abas
│   ├── vendor/                 # Chart.js e Lucide locais
│   └── fonts/                  # Inter local
├── server/
│   ├── index.js                # Fastify, segurança e arquivos estáticos
│   ├── config.js               # Variáveis de ambiente
│   ├── db.js                   # Pool e transações
│   ├── schema.sql              # Schema PostgreSQL
│   ├── migrate.js              # Migração idempotente
│   ├── seed.js                 # Seed sintética
│   ├── auth.js                 # Argon2id, TOTP, sessão e CSRF de origem
│   ├── audit.js                # Hash chain e verificação
│   ├── xai.js                  # Política XAI determinística
│   ├── jobs.js                 # TTL, órfãos e SLA
│   └── routes/                 # Rotas de auth e de negócio
├── scripts/
│   ├── smoke.mjs               # Smoke test E2E
│   ├── totp.mjs                # Gera código TOTP no terminal
│   └── copy-vendor.mjs         # Copia assets locais
├── docs/                       # Documentação funcional e técnica
└── backups/                    # Dumps diários (gerado no deploy)
```

## Operação

### Saúde e logs

```bash
docker compose ps
curl -fsS http://127.0.0.1:3000/healthz
docker compose logs -f app
```

### Backup e restauração

O container `backup` executa `pg_dump` diário em `./backups` e remove arquivos
com mais de 14 dias.

```bash
# Restaurar um dump
gunzip -c backups/minijohnson-AAAAMMDD-HHMMSS.sql.gz | \
  docker compose exec -T db psql -U minijohnson -d minijohnson
```

O destino definitivo do backup (off-site/WORM) e a política formal de retenção
ainda serão definidos na fase 2.

### Restaurar a seed limpa

O seed recusa sobrescrever um banco com usuários. Para a demonstração, use:

```bash
docker compose exec -T -e FORCE_SEED=true \
  -e ALLOW_DESTRUCTIVE_SEED=true app node server/seed.js
```

Em produção, `ALLOW_DESTRUCTIVE_SEED=true` precisa ser explícito. O botão
“Resetar” da interface fica desabilitado quando `APP_MODE=production`.

### Publicação permanente

O deploy atual usa um Quick Tunnel do Cloudflare criado no CT 180. A URL
definitiva será `https://minijohnsoniamguard.clebson.dev.br`.

**Topologia:**

| Item | Valor |
| --- | --- |
| CT da aplicação | 180 |
| IP do app na rede interna | `10.10.10.180:3000` |
| CTs de túnel existentes | 101 e 102 (`vmbr1`, mesma rede) |
| Bind do app em produção | `0.0.0.0:3000` (`APP_BIND_IP=0.0.0.0`) |
| Hostname público | `minijohnsoniamguard.clebson.dev.br` |

O host Proxmox não tem rota para `10.10.10.0/24`, e o app também responde em
`127.0.0.1:3000` dentro do CT 180. Há duas formas equivalentes de publicar:

- **Túnel nos CTs 101/102:** service `http://10.10.10.180:3000`;
- **Túnel dentro do CT 180:** service `http://127.0.0.1:3000`.

1. Crie um túnel nomeado no dashboard Cloudflare (Zero Trust → Networks →
   Tunnels) e adicione o public hostname
   `minijohnsoniamguard.clebson.dev.br` → `http://10.10.10.180:3000`.
2. Copie o token do túnel.
3. No CT escolhido, instale o túnel nomeado:

```bash
cloudflared service install <TOKEN>
systemctl enable --now cloudflared
systemctl status cloudflared --no-pager
```

Se o túnel rodar no CT 180, desative antes o Quick Tunnel:

```bash
systemctl disable --now cloudflared-quick.service
```

4. Teste:

```bash
curl -fsS https://minijohnsoniamguard.clebson.dev.br/healthz
```

O `APP_ORIGIN` já está configurado para o domínio definitivo e
`COOKIE_SECURE=true`. O fallback por host mantém o Quick Tunnel funcionando
enquanto a migração não termina.

## Segurança

- Senhas com Argon2id (`memoryCost=19456`, `timeCost=2`, `parallelism=1`).
- TOTP criptografado em repouso com AES-256-GCM.
- Sessões opacas com hash SHA-256 no banco, expiração e revogação.
- Cookie `HttpOnly`, `SameSite=Lax` e `Secure` atrás de HTTPS.
- Validação de `Origin`/`Referer` em todas as rotas `/api/`.
- Rate limit global e limite mais rígido no login.
- Helmet com CSP restritiva, sem CDN e sem `unsafe-eval`.
- Auditoria append-only protegida por trigger no PostgreSQL.
- Segregação de funções e dupla aprovação para privilégio.
- Containers sem portas públicas; banco apenas na rede interna.
- Container da aplicação roda com usuário `node`, não-root.

## Limitações desta fase

- Jira, Entra ID, BeyondTrust e ERP/RH são **dry-run**: registram a intenção e a
  evidência, mas não chamam APIs reais.
- A trilha de auditoria é append-only no banco e verificável por hash chain, mas
  ainda não é WORM externo/SIEM.
- O TOTP é compartilhado entre os usuários de demonstração.
- O Quick Tunnel atual não garante URL estável após reinício.
- Backup é local no CT; falta retenção off-site.
- O modo `APP_MODE=production` desabilita o reset pela interface, mas mantém o
  seed destrutivo disponível apenas por variáveis explícitas.

## Documentação

- [Visão geral](./docs/01-visao-geral.md)
- [Arquitetura](./docs/02-arquitetura.md)
- [Componentes e páginas](./docs/03-componentes.md)
- [Dados e regras de negócio](./docs/04-dados-e-regras.md)
- [Desenvolvimento, deploy e operação](./docs/05-desenvolvimento.md)
- [Roteiro operacional da banca](./docs/06-roteiro-banca.md)
