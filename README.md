# MiniJohnson IAM Guard

MVP full-stack de governança, certificação e recertificação de acessos de
terceiros, com ABAC, PAM, identidades não-humanas (NHI), agente de triagem
explicável, aprovações com segregação de funções, auditoria encadeada e
persistência em PostgreSQL.

O layout e as cinco abas do protótipo original foram preservados. O que mudou é
que agora existe backend real, autenticação local com MFA/TOTP, banco de dados,
sessões, auditoria persistida e deploy em produção.

## Demonstração

**Aplicação:** <https://minijohnsoniamguard.clebson.dev.br>

**Simulador visual:** <https://minijohnsoniamguard.clebson.dev.br/simulator/>

> O simulador é público, roda apenas no navegador e não faz chamadas à API. Ele
> não altera a seed, a auditoria nem os dados da plataforma. O acesso também
> está disponível pelo botão **Simulador** no cabeçalho da aplicação.
>
> A publicação usa um túnel nomeado do Cloudflare com URL estável. Veja
> [Publicação permanente](#publicação-permanente).

### Credenciais de demonstração

| Item | Valor |
| --- | --- |
| Senha de todos os usuários | `MiniJohnson#2026` |
| Segredo TOTP | Individual por usuário, configurado no primeiro login |
| Configuração do autenticador | Enrolment no primeiro login ou link one-time gerado pelo ADMIN |

O login acontece em duas etapas: primeiro e-mail e senha; depois o código de 6
dígitos do autenticador daquela conta. Em produção, as contas nascem pendentes
de primeiro-login: o próprio login conduz ao QR Code e exibe os códigos de
recuperação uma única vez. O ADMIN também pode gerar um link one-time de 15
minutos na aba **Administração**, sem nunca ver o segredo.

O `/setup.html?token=<SETUP_TOKEN>` existe apenas em desenvolvimento
(`SETUP_ENABLED=true`) e é desabilitado por padrão em produção.

| Usuário | E-mail | Papel | Uso |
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

- Cinco abas funcionais: Visão Geral, Inventário & Matriz, Ciclo de Vida & ABAC,
  Campanha e Auditoria & Exceções.
- Aba **Administração** restrita ao papel `ADMIN`, com lista de contas, geração
  de link one-time para enrolment e reset assistido de TOTP.
- Login local em duas etapas: e-mail + senha Argon2id e, depois, TOTP individual
  de 6 dígitos; sessão em banco e cookie `HttpOnly`, `SameSite=Lax` e `Secure`
  atrás de HTTPS. Enrolment individual com códigos de recuperação e links
  one-time com hash no banco, validade curta e confirmação de senha.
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
- Portal de documentação em `/docs/`, com busca, tema e referência de API.
- Simulador visual estático em `/simulator/`, público e sem chamadas de API,
  aberto pelo botão **Simulador** no cabeçalho.
- Docker Compose com `app`, `db`, `backup` e perfil opcional `tunnel` para o `cloudflared`.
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
| Testes | 20 testes unitários com `node:test` + smoke test E2E com `otplib` |

## Como executar localmente

### Opção 1 — Docker Compose (recomendada)

Pré-requisitos: Docker com Compose.

```bash
cp .env.example .env
# Edite o .env: POSTGRES_PASSWORD, TOTP_ENCRYPTION_KEY e APP_ORIGIN
# Para usar o bootstrap /setup.html em desenvolvimento: SETUP_ENABLED=true e SETUP_TOKEN
docker compose up -d --build
```

Para acesso local em HTTP, ajuste no `.env`:

```dotenv
APP_ORIGIN=http://127.0.0.1:3000
COOKIE_SECURE=false
```

Depois acesse `http://127.0.0.1:3000/login.html`. O primeiro login de cada conta
conduz ao enrolment do autenticador. Em desenvolvimento, o ADMIN também pode
gerar links one-time na aba **Administração**; o `/setup.html` continua
disponível apenas com `SETUP_ENABLED=true`.

Para gerar segredos:

```bash
openssl rand -base64 32   # TOTP_ENCRYPTION_KEY (32 bytes)
openssl rand -hex 32      # SETUP_TOKEN (somente desenvolvimento)
openssl rand -hex 24      # POSTGRES_PASSWORD
```

### Opção 2 — Node.js + PostgreSQL local

Pré-requisitos: Node.js 22+ e PostgreSQL 16 em `localhost:5432`.

```bash
npm install
# Configure DATABASE_URL no .env
npm run build:web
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
| `npm run build:web` | Compila Tailwind, compila o CSS do simulador e copia vendor/fontes locais |
| `npm run build:css` | Compila apenas o CSS da aplicação |
| `npm run build:simulator` | Compila apenas o CSS isolado do simulador |
| `npm run build:docs` | Gera o portal de documentação em `public/docs` |
| `npm run copy:vendor` | Copia Chart.js, Lucide e Inter para `public/vendor` e `public/fonts` |
| `npm run smoke` | Executa o smoke test E2E contra `SMOKE_BASE_URL` |
| `npm test` | Executa testes unitários com `node --test` |

Exemplo de smoke test contra produção:

```powershell
$env:SMOKE_BASE_URL='https://sua-url-publica.example'; npm run smoke
```

> O smoke test **altera o banco**. Depois dele, restaure a seed limpa.

## Estrutura

```text
.
├── Dockerfile
├── docker-compose.yml
├── .env.example
├── tailwind.config.js
├── tailwind.simulator.config.js
├── public/
│   ├── index.html              # Shell da aplicação autenticada
│   ├── login.html              # Login em duas etapas (senha + TOTP)
│   ├── enroll.html             # Enrolment por link one-time (token no fragmento)
│   ├── setup.html              # Bootstrap TOTP (somente desenvolvimento)
│   ├── 404.html                # Página de erro estática
│   ├── src/css/                # Tailwind compilado + estilos
│   ├── src/js/
│   │   ├── main.js             # Bootstrap autenticado
│   │   ├── login.js            # Fluxo de login
│   │   ├── enroll.js           # Enrolment por link one-time
│   │   ├── setup.js            # Bootstrap TOTP de desenvolvimento
│   │   ├── services/api.js     # Cliente HTTP e tratamento de 401
│   │   ├── services/store.js   # Snapshot da API + ações assíncronas
│   │   ├── components/         # Cabeçalho, cards, gráficos e modais
│   │   └── pages/              # Cinco abas + Administração (ADMIN)
│   ├── simulator/              # Simulador visual estático (HTML/CSS/JS)
│   ├── docs/                   # Portal de documentação gerado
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
├── docs-site/                  # Fontes Markdown e assets do portal de docs
├── docs/                       # Documentação funcional e técnica em Markdown
├── scripts/
│   ├── smoke.mjs               # Smoke test E2E
│   ├── totp.mjs                # Gera código TOTP no terminal
│   ├── build-docs.mjs          # Gera o portal em public/docs
│   └── copy-vendor.mjs         # Copia assets locais
├── test/                       # Testes unitários (node:test)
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

Em produção, `ALLOW_DESTRUCTIVE_SEED=true` precisa ser explícito. Não há botão
de restauração da seed na interface; o **Reset** do simulador reinicia apenas a
simulação local.

### Publicação permanente

A aplicação está publicada em `https://minijohnsoniamguard.clebson.dev.br` por
um **túnel nomeado** do Cloudflare. O Quick Tunnel de fallback foi removido, e a
URL é estável entre reinícios do container.

**Topologia:**

| Item | Valor |
| --- | --- |
| CT da aplicação | 180 |
| IP do app na rede interna | `10.10.10.180:3000` |
| CTs de túnel existentes | 101 e 102 (`vmbr1`, mesma rede) |
| Bind do app em produção | `0.0.0.0:3000` (`APP_BIND_IP=0.0.0.0`) |
| Hostname público | `minijohnsoniamguard.clebson.dev.br` |

O host Proxmox não tem rota para `10.10.10.0/24`, e o app também responde em
`127.0.0.1:3000` dentro do CT 180. O túnel nomeado pode rodar em qualquer um
destes pontos:

- **CTs 101/102:** service `http://10.10.10.180:3000`;
- **CT 180:** service `http://127.0.0.1:3000`.

Para recriar a publicação em outro host:

1. No dashboard Cloudflare (Zero Trust → Networks → Tunnels), crie um túnel
   nomeado e adicione o public hostname
   `minijohnsoniamguard.clebson.dev.br` apontando para o serviço escolhido.
2. Copie o token do túnel.
3. No CT escolhido, instale e habilite o serviço:

```bash
cloudflared service install <TOKEN>
systemctl enable --now cloudflared
systemctl status cloudflared --no-pager
```

4. Confirme a saúde pública:

```bash
curl -fsS https://minijohnsoniamguard.clebson.dev.br/healthz
```

O `APP_ORIGIN` de produção é `https://minijohnsoniamguard.clebson.dev.br` e
`COOKIE_SECURE=true`. O DNS é criado pelo Cloudflare ao salvar o public hostname.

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
- Cada usuário tem TOTP individual e códigos de recuperação; não há SSO/SAML/OIDC
  nem MFA resistente a phishing (FIDO2).
- O simulador é uma demonstração visual estática: não consulta a API, não grava
  dados e não substitui o motor ABAC real do servidor.
- Backup é local no CT; falta retenção off-site.
- A restauração da seed é destrutiva e exige variáveis explícitas; não há botão
  de reset na interface.

## Próxima fase

O roadmap completo está em
[Desenvolvimento, deploy e operação](./docs/05-desenvolvimento.md#8-limitações-e-próximos-passos)
e em [Limitações e changelog](https://minijohnsoniamguard.clebson.dev.br/docs/limitacoes-changelog/).

**Prioridades imediatas**

- CI/CD com imagem versionada, testes automáticos e rollback.
- Backup off-site com teste de restauração e retenção formal.
- Observabilidade: métricas, traces e alertas.
- Testes dedicados para ABAC, SoD e hash chain.

**Integrações reais**

- Jira, Entra ID, BeyondTrust PAM e ERP/RH com APIs reais, outbox e retentativa.
- Exportação contínua da trilha para WORM/SIEM.
- SSO/SAML/OIDC e MFA resistente a phishing (FIDO2).

## Documentação

- [Portal público de documentação](https://minijohnsoniamguard.clebson.dev.br/docs/)
- [Simulador visual](https://minijohnsoniamguard.clebson.dev.br/simulator/)
- [Visão geral](./docs/01-visao-geral.md)
- [Arquitetura](./docs/02-arquitetura.md)
- [Componentes e páginas](./docs/03-componentes.md)
- [Dados e regras de negócio](./docs/04-dados-e-regras.md)
- [Desenvolvimento, deploy e operação](./docs/05-desenvolvimento.md)
