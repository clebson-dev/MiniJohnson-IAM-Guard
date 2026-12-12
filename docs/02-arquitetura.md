# Arquitetura

## 1. Princípios

O MVP foi construído sobre cinco princípios:

1. **Interface e regra separadas:** o navegador não decide aprovação, ABAC ou
   auditoria; ele envia intenções e recarrega o snapshot da API.
2. **Servidor como autoridade:** autorização por papel, SoD, TTL, SLA e hash
   chain são aplicados no backend.
3. **Persistência explícita:** nenhuma decisão relevante vive apenas em memória.
4. **Auditoria por padrão:** mutações relevantes geram evento append-only.
5. **Integrações isoladas:** conectores corporativos são dry-run e ficam
   explícitos no payload, na interface e na documentação.

## 2. Visão em camadas

```mermaid
flowchart TB
    subgraph CLIENT["Navegador"]
        HTML["index.html / login.html / enroll.html / setup.html"]
        MAIN["main.js"]
        STORE["services/store.js"]
        PAGES["pages/*.js"]
        MODALS["components/*.js"]
        API["services/api.js"]
        HTML --> MAIN
        MAIN --> STORE
        MAIN --> PAGES
        MAIN --> MODALS
        STORE --> API
    end

    subgraph EDGE["Borda"]
        CF["Cloudflare Tunnel<br/>HTTPS"]
    end

    subgraph APP["Container app — Fastify"]
        SEC["Helmet + CSP + rate limit<br/>validação de Origin"]
        AUTH["routes/auth.js"]
        CORE["routes/core.js"]
        JOBS["jobs.js<br/>TTL / órfãos / SLA"]
        XAI["xai.js"]
        AUD["audit.js<br/>hash chain"]
    end

    subgraph DATA["Container db"]
        PG[("PostgreSQL 16")]
    end

    BK["Container backup<br/>pg_dump diário"]
    CLIENT -->|HTTPS| CF
    CF -->|10.10.10.180:3000| SEC
    SEC --> AUTH
    SEC --> CORE
    JOBS --> PG
    AUTH --> PG
    CORE --> PG
    CORE --> XAI
    CORE --> AUD
    AUD --> PG
    PG --> BK
```

## 3. Bootstrap do backend

O container da aplicação executa, em ordem:

```bash
node server/migrate.js   # aplica schema idempotente
node server/seed.js      # cria dados somente se o banco estiver vazio
node server/index.js     # sobe o Fastify
```

`AUTO_MIGRATE=true` e `JOBS_ENABLED=true` são o padrão. O seed não sobrescreve
um banco já populado, a menos que `FORCE_SEED=true`.

O servidor:

1. registra `@fastify/cookie`, `@fastify/helmet`, `@fastify/rate-limit`;
2. valida `Origin`/`Referer` em todas as mutações `/api/`;
3. registra as rotas de autenticação e de negócio;
4. serve `public/` com `@fastify/static`;
5. expõe `/healthz` para Docker e Cloudflare;
6. agenda os jobs com `node-cron` no timezone `America/Sao_Paulo`;
7. trata `SIGTERM`/`SIGINT` com shutdown gracioso.

## 4. Frontend

- `public/index.html` é o shell autenticado com as cinco abas e os modais.
- `public/login.html`, `public/enroll.html` e `public/setup.html` são páginas
  públicas independentes. O `setup.html` só é servido com `SETUP_ENABLED=true`
  (desenvolvimento); o `enroll.html` recebe o token no fragmento da URL.
- `main.js` valida a sessão em `/api/auth/session`, busca o snapshot em
  `/api/state` e só então renderiza a aplicação.
- `services/store.js` mantém o último snapshot e expõe ações assíncronas. Após
  cada ação, o store chama `refresh()`; o estado local nunca é alterado
  otimisticamente.
- `services/api.js` centraliza `fetch`, envia cookies same-origin e redireciona
  para o login em `401`.
- Os componentes recebem o estado por `update(state)`; não guardam cópias
  mutáveis das identidades.
- Tailwind, Chart.js, Lucide e Inter são servidos localmente. Não há CDN.
- A CSP do Helmet bloqueia scripts inline e conexões externas.
- `public/simulator/` é uma página pública, estática e isolada: tem CSS próprio,
  não importa o store e não chama `/api/`. O botão **Simulador** abre em nova aba.
- `public/docs/` é o portal de documentação gerado a partir de `docs-site/` e
  servido como arquivos estáticos.

## 5. Módulos do backend

| Módulo | Responsabilidade |
| --- | --- |
| `config.js` | Lê e valida variáveis de ambiente; exige chave TOTP de 32 bytes em produção |
| `db.js` | Pool PostgreSQL, `query`, `one`, `withTransaction` e shutdown |
| `schema.sql` | Tabelas, índices, constraints e trigger append-only |
| `migrate.js` | Aplica o schema de forma idempotente |
| `seed.js` | Cria usuários, fornecedores, sistemas, contratos, campanha, identidades, solicitações e eventos iniciais |
| `auth.js` | Argon2id, TOTP individual, desafios de MFA, recovery codes, criptografia do segredo, sessões, cookies, autorização e origem |
| `audit.js` | Inserção com `pg_advisory_xact_lock`, hash chain e verificação |
| `xai.js` | Política determinística versionada |
| `jobs.js` | TTL diário, varredura de órfãos, SLA D+7 e poda de sessões/desafios |
| `routes/auth.js` | Login em duas etapas, enrolment, logout, sessão, configuração pública e setup TOTP |
| `routes/core.js` | Estado, solicitações, aprovações, campanha, ABAC, ciclo, órfãos, SLA e auditoria |
| `index.js` | Composição do Fastify, segurança, estáticos, healthcheck e shutdown |

## 6. Fluxos principais

### 6.1 Login

```text
POST /api/auth/login
  → valida e-mail e senha com Zod
  → busca usuário ativo
  → verifica Argon2id
  → se não houver TOTP individual, inicia enrolment (segredo pendente + QR)
  → caso contrário, cria desafio curto (cookie mj_mfa, hash no banco)
  → NÃO cria sessão ainda

POST /api/auth/login/totp
  → lê o desafio mj_mfa
  → descriptografa o segredo TOTP individual (AES-256-GCM)
  → valida o código com janela de ±1 período
  → aceita código de recuperação (hash SHA-256, consumo único)
  → cria sessão opaca (token aleatório; hash SHA-256 no banco)
  → grava cookie HttpOnly/SameSite=Lax/Secure
  → audita AUTH_LOGIN
```

A sessão só nasce depois dos dois fatores. O erro é genérico para não revelar
qual fator falhou. Cada etapa tem rate limit de 10 tentativas por minuto por IP,
e o desafio expira em 5 minutos (`MFA_CHALLENGE_MINUTES`).

### 6.2 Solicitação e aprovação

```text
POST /api/requests
  → exige ADMIN, SPONSOR ou IAM_ANALYST
  → valida contrato futuro, fornecedor, sistema e proprietário
  → impede solicitante = proprietário (SoD)
  → detecta privilégio pelo texto da permissão
  → grava solicitação Pendente
  → audita REQUEST_CREATED (Jira dry-run)

POST /api/requests/:id/approve
  → exige ADMIN, APPROVER ou CISO
  → bloqueia autoatendimento (SoD)
  → etapa OWNER: somente o proprietário (ou ADMIN)
  → se privilegiada: etapa CISO obrigatória
  → quando completa: provisiona identidade com TTL
  → audita APPROVAL_STAGE ou REQUEST_APPROVED
```

O provisionamento é dry-run: cria a identidade no banco, define `valid_until` e
registra a intenção de Entra ID/BeyondTrust, sem chamar os sistemas externos.

### 6.3 Decisão de recertificação

```text
POST /api/identities/:id/decision
  → exige ADMIN, APPROVER ou CISO
  → APPROVER só decide identidade do próprio sistema
  → qualquer decisão sobre permissão privilegiada exige CISO/ADMIN
  → Manter: status Ativo, TTL +90 dias
  → Reduzir: troca a permissão, status Ativo, TTL +90 dias
  → Revogar: status Revogado, validade hoje
  → grava justificativa, evidência, autor e timestamp
  → audita RECERTIFICATION_DECISION
```

### 6.4 Verificação da auditoria

```text
GET /api/audit/verify
  → lê todos os eventos em ordem de id
  → recalcula SHA-256 sobre o evento canônico + hash anterior
  → compara com prev_hash e hash persistidos
  → retorna valid, checked, total, brokenAt e head
  → registra AUDIT_VERIFIED
```

## 7. Segurança

| Controle | Implementação |
| --- | --- |
| Senha | Argon2id, `memoryCost=19456`, `timeCost=2`, `parallelism=1` |
| Segundo fator | TOTP SHA-1 individual, 6 dígitos, período de 30s, janela ±1; códigos de recuperação de uso único |
| Desafio de MFA | Token opaco em cookie `HttpOnly` `mj_mfa`, hash no banco, 5 min e 5 tentativas |
| Segredo TOTP | AES-256-GCM com IV aleatório e auth tag; recovery codes com hash SHA-256 |
| Sessão | Token de 32 bytes, hash SHA-256 no banco, expiração padrão de 8h |
| Cookie | `HttpOnly`, `SameSite=Lax`, `Secure` quando HTTPS |
| CSRF | `SameSite=Lax` + validação de `Origin` em mutações |
| Rate limit | 300 req/min global; 10 req/min em cada etapa do login |
| Headers | Helmet, CSP restritiva, `X-Content-Type-Options`, HSTS |
| Autorização | `authenticate` + `requireRole` por rota |
| SoD | Solicitante ≠ aprovador; proprietário obrigatório; CISO para privilégio |
| SQL | Queries parametrizadas |
| Container | Usuário `node`, sem portas públicas, banco em rede interna |
| Auditoria | Trigger bloqueia `UPDATE`/`DELETE`; hash chain com advisory lock |

## 8. Auditoria append-only

Cada evento contém:

- `event_time`, `event_type`, `identity_id` e `identity_label`;
- `actor_id` e `actor_label`;
- `action`, `justification`, `evidence` e `payload` JSONB;
- `prev_hash` e `hash`.

O hash é calculado sobre uma serialização canônica (chaves ordenadas) do evento +
`prev_hash`. O primeiro evento usa `GENESIS`. A tabela tem um trigger que rejeita
`UPDATE` e `DELETE`. A verificação recalcula a cadeia inteira.

Limitação: é append-only **no banco**. Um administrador com acesso ao volume
ainda poderia substituir o banco inteiro; por isso a fase 2 prevê exportação
WORM/SIEM.

## 9. Jobs

| Horário (America/Sao_Paulo) | Job | Efeito |
| --- | --- | --- |
| 06:00 | TTL | Suspende identidades ativas com `valid_until < current_date` |
| 06:15 | Órfãos | Detecta contrato encerrado/vencido ou inatividade > 30 dias e audita |
| 06:30 | SLA D+7 | Após `d7_on`, suspende pendentes da campanha e escala ao CISO |

Os jobs são idempotentes e registram evidência com a data. A simulação manual de
SLA usa a mesma regra de suspensão, mas é disparada pelo auditor/CISO.

## 10. Deploy

```mermaid
flowchart LR
    U["Usuário externo"] -->|HTTPS| CF["Cloudflare<br/>Túnel nomeado"]
    CF -->|HTTP 10.10.10.180:3000| APP["CT 180<br/>app :3000"]
    APP --> DB[("PostgreSQL 16<br/>volume db-data")]
    APP --> BK["./backups<br/>pg_dump diário"]
```

- CT LXC 180 em Debian 12, 2 vCPU, 4 GB RAM e 20 GB.
- Ambiente validado: Docker 29.x e Compose v5.x.
- `app`, `db` e `backup` na rede interna `internal`.
- O app publica `3000` em `0.0.0.0` no CT 180 (`APP_BIND_IP=0.0.0.0`), o que
  inclui o loopback e `10.10.10.180` na rede privada `vmbr1`.
- Os CTs 101 e 102, que já rodam túneis Cloudflare, alcançam
  `http://10.10.10.180:3000` pela `vmbr1`.
- O Cloudflare Tunnel roda como serviço systemd em um dos CTs, com túnel
  nomeado e URL estável; o Quick Tunnel de fallback foi removido.
- O perfil `tunnel` do Compose continua disponível para operar um túnel
  gerenciado com `TUNNEL_TOKEN`.

## 11. Decisões e trade-offs

| Decisão | Motivo | Trade-off |
| --- | --- | --- |
| JavaScript puro + Fastify | Simplicidade, tempo de entrega e aderência ao protótipo | Sem tipagem estática |
| PostgreSQL + SQL manual | Controle do schema e da auditoria | Mais código de persistência |
| Sessão em banco | Revogação e auditoria | Uma consulta por requisição autenticada |
| Hash chain caseiro | Evidência verificável sem infraestrutura extra | Não substitui WORM/SIEM |
| XAI determinístico | Explicável e reproduzível | Não é um modelo de linguagem |
| Dry-run explícito | Demonstração segura sem credenciais corporativas | Não comprova provisionamento real |
| Simulador estático | Demonstração visual sem tocar na seed ou na API | Não substitui o motor ABAC real |
| TOTP individual | Cada usuário tem segredo e recovery codes próprios | Enrolment e suporte exigem operação dedicada |

## 12. Limitações arquiteturais

- Não há fila/outbox para integrações; o dry-run é síncrono.
- O rate limit é em memória por instância; com múltiplas réplicas seria
  necessário Redis.
- A verificação da cadeia lê a tabela inteira; para volumes grandes, deve ser
  incremental.
- Não há observabilidade externa (Prometheus/OpenTelemetry) nesta fase.
- O backup não é criptografado nem enviado off-site.
