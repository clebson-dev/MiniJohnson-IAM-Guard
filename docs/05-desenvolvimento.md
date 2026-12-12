# Desenvolvimento, deploy e operação

## 1. Requisitos

| Requisito | Versão / observação |
| --- | --- |
| Node.js | 22 ou superior |
| PostgreSQL | 16 (local ou container) |
| Docker | Mínimo Docker 24+ com Compose v2; ambiente validado com Docker 29.x e Compose v5.x |
| Navegador | Chrome, Edge, Firefox ou Safari modernos com ES Modules |
| Autenticador TOTP | Google Authenticator, Microsoft Authenticator, 1Password etc. |

O projeto não usa TypeScript, Prisma nem framework de frontend.

## 2. Execução local

### 2.1 Docker Compose

```bash
cp .env.example .env
```

Preencha pelo menos:

```dotenv
POSTGRES_PASSWORD=uma-senha-forte
TOTP_ENCRYPTION_KEY=<32 bytes em base64>
APP_ORIGIN=http://127.0.0.1:3000
COOKIE_SECURE=false
DEMO_PASSWORD="MiniJohnson#2026"
# Bootstrap de desenvolvimento (opcional e nunca em produção):
SETUP_ENABLED=true
SETUP_TOKEN=<token aleatório>
```

Gere os segredos:

```bash
openssl rand -base64 32   # TOTP_ENCRYPTION_KEY
openssl rand -hex 32      # SETUP_TOKEN (somente desenvolvimento)
openssl rand -hex 24      # POSTGRES_PASSWORD
```

Suba:

```bash
docker compose up -d --build
docker compose ps
curl -fsS http://127.0.0.1:3000/healthz
```

Acesse:

- aplicação: `http://127.0.0.1:3000/login.html`
- enrolment: no primeiro login ou por link one-time gerado na aba **Administração**
- bootstrap de desenvolvimento: `http://127.0.0.1:3000/setup.html?token=<SETUP_TOKEN>`
  (somente com `SETUP_ENABLED=true`)

### 2.2 Node.js + PostgreSQL local

```bash
npm install
npm run build:web
npm run db:migrate
npm run db:seed
npm start
```

O seed grava `demo/setup.json` apenas em desenvolvimento com
`SEED_TOTP_MODE=individual`. O arquivo contém os segredos TOTP individuais de
cada conta e não deve ser versionado. Com `SEED_TOTP_MODE=pending` — padrão em
produção — as contas nascem sem segredo e o primeiro login conduz ao enrolment.
O `/setup.html?token=...` é exclusivo de desenvolvimento (`SETUP_ENABLED=true`).

### 2.3 Variáveis de ambiente

| Variável | Obrigatória | Padrão | Uso |
| --- | --- | --- | --- |
| `NODE_ENV` | Não | `development` | `production` ativa validações e esconde erros internos; o Compose fixa `production` |
| `APP_MODE` | Não | `production` | Modo da aplicação exposto em `/healthz` e `/api/state` |
| `PORT` | Não | `3000` | Porta do Fastify |
| `HOST` | Não | `0.0.0.0` | Interface de escuta dentro do container |
| `APP_BIND_IP` | Não | `127.0.0.1` | Interface publicada pelo Compose no host; use `0.0.0.0` no CT 180 |
| `APP_ORIGIN` | Produção | — | Origem exata usada na validação CSRF |
| `DATABASE_URL` | Sim | — | Conexão PostgreSQL |
| `POSTGRES_PASSWORD` | Docker | — | Senha do container `db` |
| `COOKIE_SECURE` | Produção | `true` | `false` apenas em HTTP local |
| `TRUST_PROXY` | Não | `true` | Confia em `X-Forwarded-*` do túnel |
| `SESSION_HOURS` | Não | `8` | Duração da sessão |
| `TOTP_ISSUER` | Não | `MiniJohnson IAM Guard` | Nome exibido no autenticador |
| `TOTP_ENCRYPTION_KEY` | Produção | — | 32 bytes em base64 |
| `DEMO_PASSWORD` | Não | `MiniJohnson#2026` | Senha da seed (entre aspas por causa do `#`) |
| `MFA_CHALLENGE_MINUTES` | Não | `5` | Validade do desafio entre senha e TOTP |
| `ENROLLMENT_LINK_MINUTES` | Não | `15` | Validade do link one-time de enrolment (5 a 60) |
| `SEED_TOTP_MODE` | Não | `pending` em produção, `individual` em dev | `pending`: contas sem segredo; `individual`: gera segredos e `demo/setup.json` em dev |
| `DEMO_HINTS` | Não | `false` | Mostra dicas/contas na tela de login |
| `SETUP_ENABLED` | Não | `false` | Habilita `/setup.html` e `/api/setup` apenas em desenvolvimento |
| `SETUP_TOKEN` | Dev | vazio | Protege o bootstrap `/api/setup` e `/setup.html` |
| `JOBS_ENABLED` | Não | `true` | Liga os jobs de TTL/órfãos/SLA |
| `AUTO_MIGRATE` | Não | `true` | Migração no start do container |
| `LOG_LEVEL` | Não | `info` | Nível do Pino |
| `TUNNEL_TOKEN` | Opcional | — | Túnel nomeado do Cloudflare |

> `DEMO_PASSWORD` precisa de aspas no `.env`: `DEMO_PASSWORD="MiniJohnson#2026"`.

## 3. Scripts

| Script | Efeito |
| --- | --- |
| `npm start` | Sobe API + frontend |
| `npm run dev` | Sobe com `node --watch` |
| `npm run db:migrate` | Aplica o schema idempotente |
| `npm run db:seed` | Popula banco vazio |
| `npm run build:web` | Compila Tailwind, compila o CSS do simulador e copia vendor/fontes |
| `npm run build:css` | Compila apenas o CSS da aplicação |
| `npm run build:simulator` | Compila apenas o CSS isolado do simulador |
| `npm run build:docs` | Gera o portal de documentação em `public/docs` |
| `npm run copy:vendor` | Copia Chart.js, Lucide e Inter para `public/vendor` e `public/fonts` |
| `npm run smoke` | Smoke test E2E |
| `npm test` | Testes com `node --test` |
| `node scripts/totp.mjs [email]` | Gera códigos TOTP individuais no terminal (lê `demo/setup.json`) |

### 3.1 Smoke test

```powershell
$env:SMOKE_BASE_URL='http://127.0.0.1:3000'; npm run smoke
```

Os segredos TOTP individuais são resolvidos nesta ordem: `SMOKE_TOTP_SECRETS`
(JSON `{ "email": "segredo" }`), `GET /api/setup?token=...` quando
`SETUP_ENABLED=true` e `SETUP_TOKEN` estão definidos, e `demo/setup.json` no
ambiente local. O fallback `DEMO_TOTP_SECRET` só existe para bancos antigos com
segredo compartilhado. Em ambientes com seed `pending`, nenhum segredo existe
antes do primeiro login; nesse caso forneça `SMOKE_TOTP_SECRETS` ou valide o
fluxo pelo navegador.

O smoke test valida:

1. healthcheck;
2. login em duas etapas com TOTP individual de cinco perfis;
3. snapshot persistido;
4. SPA e assets locais sem CDN;
5. criação de solicitação normal;
6. segregação de funções;
7. aprovação do proprietário e provisionamento com TTL;
8. criação de solicitação privilegiada;
9. exigência de CISO após a aprovação do proprietário;
10. aprovação comum sem CISO;
11. bloqueio de decisão por aprovador que não é o proprietário;
12. decisão Reduzir alterando permissão e estado;
13. renovação privilegiada pelo CISO;
14. varredura de órfãos;
15. negação ABAC por contrato encerrado e cenário válido;
16. evento de ciclo de vida;
17. SLA D+7;
18. triagem XAI de baixo risco;
19. verificação da hash chain;
20. exportação CSV com hash chain;
21. logout invalidando a sessão.

> O smoke test **modifica o banco**. Depois dele, restaure a seed limpa. Com a
> seed de produção em modo `pending`, as contas voltam a exigir enrolment no
> primeiro login; em desenvolvimento, use `SETUP_ENABLED=true` para o bootstrap
> ou gere links one-time pelo ADMIN.

### 3.2 Restaurar a seed limpa

```bash
docker compose exec -T -e FORCE_SEED=true \
  -e ALLOW_DESTRUCTIVE_SEED=true app node server/seed.js
```

Confira:

```bash
docker compose exec -T db psql -U minijohnson -d minijohnson -c \
  "select (select count(*) from identities) as identities,
          (select count(*) from requests) as requests,
          (select count(*) from audit_log) as audit;"
```

Valores esperados: `7`, `3`, `5`.

## 4. Deploy no CT LXC 180

### 4.1 Empacotar

```bash
tar --exclude=node_modules --exclude=.git --exclude=backups \
  -czf minijohnson-deploy.tar.gz .
```

Envie ao Proxmox e copie para o CT:

```bash
pct push 180 minijohnson-deploy.tar.gz /opt/minijohnson-deploy.tar.gz
pct exec 180 -- sh -c \
  'mkdir -p /opt/minijohnson && tar -xzf /opt/minijohnson-deploy.tar.gz -C /opt/minijohnson'
```

### 4.2 Configurar

```bash
pct exec 180 -- sh -c 'cd /opt/minijohnson && cp .env.example .env'
pct exec 180 -- sh -c 'chmod 600 /opt/minijohnson/.env'
```

No `.env` de produção, configure:

```dotenv
APP_ORIGIN=https://minijohnsoniamguard.clebson.dev.br
COOKIE_SECURE=true
```

Valide:

```bash
pct exec 180 -- sh -c 'cd /opt/minijohnson && docker compose config'
```

### 4.3 Subir

```bash
pct exec 180 -- sh -c 'cd /opt/minijohnson && docker compose build --pull'
pct exec 180 -- sh -c 'cd /opt/minijohnson && docker compose up -d'
pct exec 180 -- curl -fsS http://127.0.0.1:3000/healthz
```

O container `app` executa migração, seed e servidor. Verifique:

```bash
pct exec 180 -- sh -c 'cd /opt/minijohnson && docker compose ps'
pct exec 180 -- sh -c 'cd /opt/minijohnson && docker compose logs --tail=100 app'
```

### 4.4 Cloudflare Tunnel

**Topologia de rede:**

| Item | Valor |
| --- | --- |
| CT LXC da aplicação | 180 |
| IP interno do app | `10.10.10.180` (`vmbr1`, rede isolada) |
| Porta do app | `3000` |
| Bind em produção | `0.0.0.0:3000` (`APP_BIND_IP=0.0.0.0`) |
| CTs de túnel existentes | 101 e 102, na mesma `vmbr1` |
| Origem para o cloudflared nos CTs 101/102 | `http://10.10.10.180:3000` |
| Origem para o cloudflared no CT 180 | `http://127.0.0.1:3000` |
| Hostname público | `minijohnsoniamguard.clebson.dev.br` |

O host Proxmox **não** tem rota para `10.10.10.0/24`, mas os CTs 101, 102 e 180
estão na mesma rede `vmbr1`. Por isso, o túnel pode rodar em qualquer um deles:

- nos CTs 101/102, use `http://10.10.10.180:3000`;
- no CT 180, use `http://127.0.0.1:3000`.

O bind `0.0.0.0` expõe a porta apenas na rede privada `vmbr1`, não na internet.

**Estado atual — túnel nomeado ativo:**

A publicação definitiva em `https://minijohnsoniamguard.clebson.dev.br` usa um
túnel nomeado do Cloudflare. O Quick Tunnel de fallback foi removido; a URL é
estável entre reinícios do container. O serviço `cloudflared` pode rodar em um
dos CTs da tabela acima.

**Recriando o túnel nomeado:**

1. No dashboard Cloudflare: Zero Trust → Networks → Tunnels → Create tunnel.
2. Adicione o public hostname:
   - hostname: `minijohnsoniamguard.clebson.dev.br`;
   - service: `http://10.10.10.180:3000` (CTs 101/102) ou
     `http://127.0.0.1:3000` (CT 180).
3. Copie o token do túnel.
4. No CT escolhido:

```bash
cloudflared service install <TOKEN>
systemctl enable --now cloudflared
systemctl status cloudflared --no-pager
```

5. Teste:

```bash
curl -fsS https://minijohnsoniamguard.clebson.dev.br/healthz
```

O DNS é criado pelo próprio Cloudflare ao salvar o public hostname. O
`APP_ORIGIN` de produção é `https://minijohnsoniamguard.clebson.dev.br` e
`COOKIE_SECURE=true`.

## 5. Operação

### 5.1 Saúde

```bash
docker compose ps
curl -fsS http://127.0.0.1:3000/healthz
curl -fsS http://127.0.0.1:3000/api/health
```

### 5.2 Logs

```bash
docker compose logs -f app
docker compose logs --tail=200 db
journalctl -u cloudflared -f
```

### 5.3 Backup

O serviço `backup` roda `pg_dump` diário:

```bash
ls -lh backups/
```

Restauração em banco limpo:

```bash
docker compose stop app
docker compose exec -T db psql -U minijohnson -d minijohnson -c \
  'drop schema public cascade; create schema public;'
gunzip -c backups/minijohnson-AAAAMMDD-HHMMSS.sql.gz | \
  docker compose exec -T db psql -U minijohnson -d minijohnson
docker compose start app
```

> A restauração sobrescreve dados. Faça uma cópia antes.

### 5.4 Atualização de código

```bash
# envie o novo pacote e extraia em /opt/minijohnson
docker compose build app
docker compose up -d app
docker compose ps
```

O volume `db-data` preserva o banco entre recriações.

O build da imagem já inclui `npm run build:web` (CSS do app, CSS do simulador e
vendor) e `npm run build:docs` (portal em `public/docs`). Um hot patch com
`docker cp` serve apenas para emergência: ele não sobrevive a restart nem a um
novo `docker compose up --build`. Para tornar a mudança permanente, faça o
rebuild da imagem.

## 6. Diagnóstico

| Sintoma | Causa provável | Solução |
| --- | --- | --- |
| Redireciona para o login em loop | Cookie `Secure` em HTTP ou `APP_ORIGIN` errado | Ajuste `COOKIE_SECURE=false` e `APP_ORIGIN` para a URL local |
| `CSRF_ORIGIN` | Origem da requisição diferente de `APP_ORIGIN` | Atualize `APP_ORIGIN` para a URL pública exata |
| `INVALID_CREDENTIALS` | E-mail ou senha inválidos | Confirme a conta e a senha |
| `INVALID_MFA` | Código TOTP expirado, recovery code inválido ou relógio errado | Sincronize o relógio e gere um novo código |
| `MFA_CHALLENGE_EXPIRED` | Desafio de 5 minutos expirou | Informe e-mail e senha novamente |
| `401 UNAUTHENTICATED` | Sessão expirada/revogada | Faça login novamente |
| `SOD_VIOLATION` | Solicitante tentou aprovar a própria solicitação | Use outro aprovador |
| `NOT_OWNER` | Aprovador não é o proprietário da identidade | Use o proprietário correto |
| `CISO_REQUIRED` | Acesso privilegiado sem CISO | Faça a segunda aprovação com o CISO |
| `REQUEST_CLOSED` | Solicitação já concluída | Crie uma nova solicitação |
| Container `app` reinicia | Erro de migração, `.env` ou banco | `docker compose logs app` |
| `TOTP_ENCRYPTION_KEY` inválido | Chave não tem 32 bytes | Gere com `openssl rand -base64 32` |
| Seed não roda | Banco já populado | Use `FORCE_SEED=true` e `ALLOW_DESTRUCTIVE_SEED=true` |
| CSV sem acentos | Planilha ignorou UTF-8 | Abra como UTF-8 (o arquivo tem BOM) |
| Túnel externo não alcança `10.10.10.180:3000` | `APP_BIND_IP` ainda é `127.0.0.1` ou container antigo | Confirme `APP_BIND_IP=0.0.0.0` e recrie o `app` |
| Simulador ou botão ausente | Hot patch efêmero perdido em restart/rebuild | Rebuild da imagem ou reaplique o hot patch (ver 5.4) |
| Login demora | Argon2id é intencionalmente custoso | Não reduza os parâmetros em produção |

### Verificação de sintaxe

```powershell
Get-ChildItem -Path server,public/src/js,scripts -Recurse -Filter *.js |
  ForEach-Object { node --check $_.FullName }
```

### Testes

```bash
npm test
```

Os testes cobrem utilitários e regras puras. O smoke test cobre o fluxo E2E.

## 7. Checklist antes do deploy

- [ ] `docker compose ps` com `app` e `db` saudáveis.
- [ ] `/healthz` retorna `{"ok":true,"mode":"production"}`.
- [ ] Seed limpa confirmada (7 identidades, 3 solicitações, 5 logs).
- [ ] `ID-005` está pendente e elegível para triagem XAI.
- [ ] Campanha `CAMP-Q4-2026` com D+5 e D+7 visíveis.
- [ ] Login testado com admin, sponsor, aprovador, CISO e auditor.
- [ ] Aba **Administração** visível apenas para ADMIN e link one-time validado.
- [ ] `/setup.html` e `/api/setup` retornam 404 em produção.
- [ ] Solicitação normal e privilegiada testadas.
- [ ] SoD validada.
- [ ] Decisão, ABAC, ciclo de vida, órfãos e SLA validados.
- [ ] Hash chain verificada e CSV baixado.
- [ ] URL pública abrindo em janela anônima.
- [ ] Simulador abrindo em `/simulator/` e botão **Simulador** visível no cabeçalho.
- [ ] Portal de documentação abrindo em `/docs/`, com os diagramas Mermaid renderizados.
- [ ] Fallback de acesso local via Proxmox/SSH se o túnel falhar.
- [ ] Credenciais de demonstração guardadas em local seguro.

## 8. Limitações e próximos passos

### Curto prazo

- Alinhar o simulador visual às mudanças do motor ABAC real.
- Definir destino off-site e retenção formal do backup.
- Adicionar testes unitários para ABAC, SoD e hash chain.
- Configurar ESLint/Prettier e CI.
- Melhorar acessibilidade dos modais e abas.

### Médio prazo

- Integrar Jira, Entra ID e BeyondTrust por APIs reais, com outbox e retentativa.
- Exportar a trilha para WORM/SIEM.
- MFA resistente a phishing (FIDO2/WebAuthn) e SSO/SAML/OIDC.
- Observabilidade com métricas e tracing.
- Múltiplas réplicas com rate limit distribuído.

### Longo prazo

- Motor de políticas ABAC externo (ex.: OPA).
- Recertificação com amostragem e risco contínuo.
- Integração com ITSM/GRC corporativo.
- Rotação automática de credenciais de NHI.

## 9. Verificações já realizadas

- Build Docker multi-stage sem devDependencies no runtime.
- Migração e seed executadas no PostgreSQL 16.
- Smoke test E2E verde localmente e na URL pública.
- Login em duas etapas com TOTP individual dos cinco perfis principais.
- Enrolment seguro validado localmente e no navegador: seed pendente, link
  one-time no fragmento, confirmação de senha, QR, recovery codes, uso único,
  reset de MFA, RBAC da aba ADMIN e auditoria.
- `/setup.html` e `/api/setup` bloqueados em produção (404).
- Persistência confirmada após reinício do container.
- SPA sem CDN, com CSP restritiva.
- Portal de documentação gerado em `public/docs` e servido estaticamente.
- Simulador publicado em `/simulator/`, com assets locais e sem chamadas à API.
- Upload e execução no CT LXC 180.
- Túnel nomeado do Cloudflare ativo com HTTPS e healthcheck.
- Cookies `Secure` e `APP_ORIGIN` ajustados para HTTPS.
- Restauração da seed limpa validada por procedimento operacional, sem botão na interface.
