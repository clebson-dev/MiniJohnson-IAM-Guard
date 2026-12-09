# Desenvolvimento, deploy e operação

## 1. Requisitos

| Requisito | Versão / observação |
| --- | --- |
| Node.js | 22 ou superior |
| PostgreSQL | 16 (local ou container) |
| Docker | 24+ com Compose v2 |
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
SETUP_TOKEN=<token aleatório>
APP_ORIGIN=http://127.0.0.1:3000
COOKIE_SECURE=false
DEMO_PASSWORD="MiniJohnson#2026"
```

Gere os segredos:

```bash
openssl rand -base64 32
openssl rand -hex 32
openssl rand -hex 24
```

Suba:

```bash
docker compose up -d --build
docker compose ps
curl -fsS http://127.0.0.1:3000/healthz
```

Acesse:

- aplicação: `http://127.0.0.1:3000/login.html`
- setup TOTP: `http://127.0.0.1:3000/setup.html?token=<SETUP_TOKEN>`

### 2.2 Node.js + PostgreSQL local

```bash
npm install
npm run build:web
npm run db:migrate
npm run db:seed
npm start
```

O seed grava `demo/setup.json` quando `NODE_ENV !== 'production'`. O arquivo
contém o segredo TOTP de demonstração e não deve ser versionado.

### 2.3 Variáveis de ambiente

| Variável | Obrigatória | Padrão | Uso |
| --- | --- | --- | --- |
| `NODE_ENV` | Não | `development` | `production` ativa validações e esconde erros internos |
| `APP_MODE` | Não | `production` | `production` desabilita o reset na interface |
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
| `DEMO_TOTP_SECRET` | Não | segredo compartilhado | TOTP da seed |
| `DEMO_HINTS` | Não | `false` | Mostra dicas/contas na tela de login |
| `SETUP_TOKEN` | Sim | vazio | Protege `/api/setup` e `/setup.html` |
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
| `npm run build:web` | Compila Tailwind e copia vendor/fontes |
| `npm run smoke` | Smoke test E2E |
| `npm test` | Testes com `node --test` |
| `node scripts/totp.mjs` | Gera um código TOTP no terminal |

### 3.1 Smoke test

```powershell
$env:SMOKE_BASE_URL='http://127.0.0.1:3000'; npm run smoke
```

O smoke test valida:

1. healthcheck;
2. login com TOTP de cinco perfis;
3. snapshot persistido;
4. SPA e assets locais;
5. criação de solicitação;
6. segregação de funções;
7. provisionamento com TTL;
8. solicitação privilegiada e dupla aprovação;
9. decisão de recertificação;
10. renovação privilegiada pelo CISO;
11. varredura de órfãos;
12. ABAC;
13. evento de ciclo de vida;
14. SLA;
15. triagem XAI;
16. verificação da hash chain;
17. exportação CSV;
18. logout.

> O smoke test **modifica o banco**. Restaure a seed antes da banca.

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

**Quick Tunnel (fallback temporário):**

```bash
cloudflared tunnel --no-autoupdate --url http://127.0.0.1:3000
```

O binário pode rodar como serviço systemd no CT. A URL `trycloudflare.com` muda
quando o processo reinicia.

**Túnel nomeado (recomendado para a banca):**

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

Se for o CT 180, desative antes o Quick Tunnel:

```bash
systemctl disable --now cloudflared-quick.service
```

5. Teste:

```bash
curl -fsS https://minijohnsoniamguard.clebson.dev.br/healthz
```

O DNS deve ser criado pelo próprio Cloudflare ao salvar o public hostname. O
`APP_ORIGIN` já está configurado para o domínio definitivo; o fallback por host
mantém o Quick Tunnel funcional durante a migração.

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
journalctl -u cloudflared-quick -f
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

## 6. Diagnóstico

| Sintoma | Causa provável | Solução |
| --- | --- | --- |
| Redireciona para o login em loop | Cookie `Secure` em HTTP ou `APP_ORIGIN` errado | Ajuste `COOKIE_SECURE=false` e `APP_ORIGIN` para a URL local |
| `CSRF_ORIGIN` | Origem da requisição diferente de `APP_ORIGIN` | Atualize `APP_ORIGIN` para a URL pública exata |
| `INVALID_CREDENTIALS` | Senha, TOTP expirado ou relógio errado | Sincronize o relógio e gere um novo código |
| `401 UNAUTHENTICATED` | Sessão expirada/revogada | Faça login novamente |
| `SOD_VIOLATION` | Solicitante tentou aprovar a própria solicitação | Use outro aprovador |
| `NOT_OWNER` | Aprovador não é o proprietário da identidade | Use o proprietário correto |
| `CISO_REQUIRED` | Acesso privilegiado sem CISO | Faça a segunda aprovação com o CISO |
| `REQUEST_CLOSED` | Solicitação já concluída | Crie uma nova solicitação |
| Container `app` reinicia | Erro de migração, `.env` ou banco | `docker compose logs app` |
| `TOTP_ENCRYPTION_KEY` inválido | Chave não tem 32 bytes | Gere com `openssl rand -base64 32` |
| Seed não roda | Banco já populado | Use `FORCE_SEED=true` e `ALLOW_DESTRUCTIVE_SEED=true` |
| CSV sem acentos | Planilha ignorou UTF-8 | Abra como UTF-8 (o arquivo tem BOM) |
| URL pública mudou | Quick Tunnel reiniciou | Configure túnel nomeado |
| Túnel externo não alcança `10.10.10.180:3000` | `APP_BIND_IP` ainda é `127.0.0.1` ou container antigo | Confirme `APP_BIND_IP=0.0.0.0` e recrie o `app` |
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

## 7. Checklist antes da banca

- [ ] `docker compose ps` com `app` e `db` saudáveis.
- [ ] `/healthz` retorna `{"ok":true,"mode":"production"}`.
- [ ] Seed limpa confirmada (7 identidades, 3 solicitações, 5 logs).
- [ ] `ID-005` está pendente e elegível para triagem XAI.
- [ ] Campanha `CAMP-Q4-2026` com D+5 e D+7 visíveis.
- [ ] Login testado com admin, sponsor, aprovador, CISO e auditor.
- [ ] Solicitação normal e privilegiada testadas.
- [ ] SoD demonstrada.
- [ ] Decisão, ABAC, ciclo de vida, órfãos e SLA demonstrados.
- [ ] Hash chain verificada e CSV baixado.
- [ ] URL pública abrindo em janela anônima.
- [ ] Plano B: acesso local via Proxmox/SSH se o túnel falhar.
- [ ] Credenciais da banca impressas ou em local seguro.

## 8. Limitações e próximos passos

### Curto prazo

- Configurar túnel nomeado com domínio próprio e URL estável.
- Definir destino off-site e retenção formal do backup.
- Adicionar testes unitários para ABAC, SoD e hash chain.
- Configurar ESLint/Prettier e CI.
- Melhorar acessibilidade dos modais e abas.

### Médio prazo

- Integrar Jira, Entra ID e BeyondTrust por APIs reais, com outbox e retentativa.
- Exportar a trilha para WORM/SIEM.
- TOTP individual por usuário e recovery codes.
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
- Login/TOTP dos cinco perfis principais.
- Persistência confirmada após reinício do container.
- SPA sem CDN, com CSP restritiva.
- Upload e execução no CT LXC 180.
- Cloudflare Quick Tunnel ativo com HTTPS e healthcheck.
- Cookies `Secure` e `APP_ORIGIN` ajustados para HTTPS.
- Reset da seed limpa confirmado em produção.
