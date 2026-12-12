# Plano de Preparação — MJ IAM Guard (pré-Fase 2)

**Objetivo:** Preparar a aplicação para a Fase 2, removendo resquícios da banca, padronizando o nome/marca como "MJ IAM Guard", implementando TOTP individual por usuário, criando o painel administrativo na mesma SPA e abstraindo o cofre de segredos (BeyondTrust PAM como primeiro provedor).

---

## Contexto — decisões já tomadas

| # | Decisão | Impacto |
|---|---------|---------|
| 1 | Remover todos os materiais de apresentação/banca | `docs/06-roteiro-banca.md`, roteiros de 3 min, aba "Roteiro da Banca" já excluídos do código |
| 2 | Renomear produto para "MJ IAM Guard" | Nome e logo customizáveis pelo ADMIN; não hardcoded |
| 3 | Painel administrativo na mesma aplicação (SPA) | Nova área restrita ao papel `ADMIN` |
| 4 | Cofre de segredos abstraído | BeyondTrust PAM como primeiro provedor; suporte a outros (HashiCorp Vault, AWS Secrets Manager) pela interface Strategy |
| 5 | TOTP individual por usuário | Fluxo em 2 etapas: (1) email + senha, (2) código TOTP de 6 dígitos; cada usuário tem seu próprio segredo |

---

## Fase 0 — Limpeza e base (já concluída)

- [x] Remoção da aba "Roteiro da Banca", `presentation-page.js`, `06-roteiro-banca.md` e roteiros de apresentação
- [x] Neutralização de referências à banca em README, docs internas, portal público e FAQ
- [x] Atualização da versão para `2.0.2` (package.json, package-lock.json, docs-site/config.mjs, cabeçalho, docs)
- [x] Validação de produção: 5 abas, Mermaid renderizando, seed limpa restaurada (8 usuários, 7 identidades, 4 fornecedores, 3 solicitações, 5 eventos), `/healthz` saudável
- [x] Commit `0abc73e` e push em `origin/main`

---

## Fase 1 — Autenticação: TOTP individual e fluxo em 2 etapas

**Objetivo:** Cada usuário tenha seu próprio segredo TOTP; o login aconteça em duas etapas (senha, depois código).

### Tarefas

- [x] **Ajustar schema do banco**: `totp_pending_secret`, `totp_enrolled_at`, `recovery_codes` em `users` e tabela `auth_challenges`
- [x] **Ajustar seed**: segredo TOTP único por usuário; `demo/setup.json` só em desenvolvimento
- [x] **Backend**: login em duas etapas (`/api/auth/login` → `/api/auth/login/totp`), desafio `mj_mfa`, enrolment (`/api/auth/enroll/verify`) e `/api/setup` com QR Codes individuais
- [x] **Frontend**: tela 1 (e-mail + senha), tela 2 (TOTP/recovery), enrolment com QR e códigos de recuperação
- [x] **Testes**: `test/auth.test.js` cobre segredos, recovery codes, TOTP e `maskEmail`; `npm test` com 20 testes verdes

### Critérios de aceitação
- [x] Login funciona em duas etapas visivelmente no navegador (validado localmente e em produção)
- [ ] Dois usuários diferentes conseguem usar TOTPs diferentes simultaneamente (validado localmente; em produção cada conta gera o próprio segredo no primeiro acesso após o re-seed)
- [x] Sem segredo TOTP compartilhado hardcoded no código ou no `.env` público
- [x] `npm test` continua passando (20 testes)
- [x] Deploy em produção com schema `2026.12.2`, seed preservada e smoke de login em duas etapas aprovado

---

## Fase 1.5 — Enrolment seguro e links one-time (concluída e em produção)

**Objetivo:** Eliminar o risco operacional do `/setup.html?token=...` (token estático com acesso a todos os segredos) antes do re-seed de produção.

### Decisões

- `/setup.html` e `/api/setup` são **exclusivos de desenvolvimento**. Em produção ficam desabilitados por padrão (`SETUP_ENABLED=false`).
- A seed de produção cria contas **pendentes de primeiro-login**: sem `totp_secret`, sem recovery codes e sem segredos em arquivo. Cada usuário configura o autenticador no próprio login.
- O ADMIN pode gerar um **link one-time por usuário** (hash no banco, token no fragmento da URL, validade de 15 min, uso único, confirmação da senha atual).
- O link nunca contém o segredo no e-mail/URL: o QR e o segredo só aparecem depois da senha. O e-mail, quando usado, leva apenas o link.
- Reset assistido pelo ADMIN apaga o TOTP e os recovery codes e revoga as sessões; o próximo login volta ao enrolment.

### Tarefas

- [x] `SETUP_ENABLED` e bloqueio de `/setup.html` + `/api/setup` fora de desenvolvimento
- [x] Tabela `enrollment_tokens` com hash, expiração, tentativas, `password_verified_at` e `used_at`
- [x] Seed `SEED_TOTP_MODE=pending` em produção (dev mantém `individual` + `demo/setup.json`)
- [x] Endpoints `POST /api/enrollment/inspect`, `/start` e `/verify` com rate limit e auditoria
- [x] Endpoints ADMIN `GET /api/admin/users`, `POST /api/admin/users/:id/enrollment-link` e `POST /api/admin/users/:id/reset-totp`
- [x] Aba **Administração** na SPA, visível apenas para `ADMIN`, com geração de link, cópia, e-mail pré-preenchido e reset de MFA
- [x] Página `/enroll.html#token=...` com senha, QR, confirmação TOTP e recovery codes
- [x] Reutilização segura do segredo pendente por até 20 min (evita invalidar o QR ao recarregar)
- [x] E2E local: 18 verificações aprovadas (seed pendente, link, senha, TOTP, uso único, reset, RBAC e auditoria)
- [x] Deploy em produção com schema `2026.12.3`; `/setup.html` e `/api/setup` em 404; login em duas etapas e aba ADMIN validados no navegador
- [x] Link one-time validado em produção com e-mail mascarado, confirmação de senha e QR; link de teste invalidado após a validação

### Critérios de aceitação
- [x] `/setup.html` e `/api/setup` retornam 404 em produção
- [x] Nenhum segredo TOTP é exposto ao ADMIN ou em URL/e-mail
- [x] Link expira, é de uso único e exige a senha do próprio usuário
- [x] Reset revoga sessões e volta ao primeiro-login
- [x] Apenas `ADMIN` acessa as rotas e a aba administrativa
- [x] Deploy validado em produção

---

## Fase 2 — Rebranding: "MJ IAM Guard" com marca customizável

**Objetivo:** Remover hardcode de "MiniJohnson IAM Guard"; nome, logo e cores devem ser configuráveis pelo ADMIN.

### Tarefas

1. **Criar modelo de marca (tenant branding)** — concluída
   - Tabela no PostgreSQL: `tenant_brand` (id, display_name, logo_data_url, primary_color, secondary_color, updated_at, updated_by)
   - Valor padrão inicial: "MJ IAM Guard", cor `#D71600` (vermelho J&J como padrão de fábrica)
   - Inserida via `schema.sql` com `ON CONFLICT DO NOTHING`

2. **Backend — endpoint de marca** — concluída
   - `GET /api/branding`: retorna nome, logo, cores (público, sem autenticação)
   - `PUT /api/branding`: apenas `ADMIN` pode atualizar (auditado na hash chain)
   - Implementado em `server/routes/admin.js`

3. **Frontend — consumir branding** — concluída
   - `public/src/js/services/branding.js`: `getBranding()` e `applyBranding()`
   - `public/src/js/components/app-header.js`: busca e renderiza nome/logo/cores dinamicamente
   - `public/src/js/main.js`: aguarda a marca antes de renderizar o header
   - `public/src/js/login.js` e `public/src/js/enroll.js`: aplicam marca nas páginas de auth
   - `public/src/css/styles.css`: variáveis `--brand-primary-color`, `--brand-secondary-color` com fallback J&J
   - `public/src/js/pages/admin-page.js`: formulário de marca no painel ADMIN (salvar/redefinir)

4. **Documentação e repositório** — concluída
   - Valor padrão de marca atualizado para "MJ IAM Guard" no schema e `TOTP_ISSUER`
   - Tela de login sem bloco de demonstração (senha/contas) e sem link "Documentação da plataforma"
   - Manter URL do túnel (`minijohnsoniamguard.clebson.dev.br`) como infraestrutura de deploy

### Critérios de aceitação
- [x] O nome exibido no cabeçalho e login vem da API/banco, não hardcoded
- [x] O ADMIN consegue alterar nome/logo/cores e vê refletido na aplicação
- [x] Valor padrão inicial é "MJ IAM Guard"
- [x] Rebuild de produção validado com schema `2026.12.4` e marca "MJ IAM Guard" visível

---

## Fase 3 — Painel administrativo na mesma SPA

**Objetivo:** Criar área restrita ao `ADMIN` dentro da aplicação atual, sem nova aplicação separada.

### Tarefas

1. **Rotas e navegação**
   - Nova aba no menu principal visível apenas para `ADMIN` (ex: "Administração" ou ícone de engrenagem)
   - Sub-módulos iniciais: Identidades, NHI, Contratos/Fornecedores, Conectores, Cofre de Segredos, Jobs, Auditoria, Operação, Branding

2. **Módulo: Identidades e NHI**
   - CRUD de usuários humanos (criar, editar papel, desativar)
   - CRUD de NHI (criar, vincular dono humano responsável, sistema destino, TTL)
   - Listagem de identidades órfãs e ação de suspensão/revogação

3. **Módulo: Contratos e Fornecedores**
   - Cadastro de fornecedores e contratos
   - Vinculação de identidades (humanas e NHI) a contratos
   - Definição de `valid_until` (TTL) por contrato

4. **Módulo: Conectores (pré-parado)**
   - Tela para configurar provedores de integração (Jira, Entra ID, PAM, SAP/SCADA/IoT)
   - Seleção do provedor de cofre de segredos (BeyondTrust PAM padrão, estrutura aberta para outros)

5. **Módulo: Operação**
   - Health check, logs, status do banco, backup/restore (somente leitura ou ação controlada)
   - Nenhum botão de reset destrutivo na interface (restauração de seed continua via CLI com `FORCE_SEED` + `ALLOW_DESTRUCTIVE_SEED`)

### Regras de segurança
- [ ] Apenas `ADMIN` acessa o painel
- [ ] Toda ação gera evento na hash chain (auditoria imutável)
- [ ] `ADMIN` não aprova acessos privilegiados sozinho (continua exigindo CISO ou ADMIN na etapa 2)

### Critérios de aceitação
- [ ] ABA "Administração" visível apenas para usuário com papel `ADMIN`
- [ ] CRUD básico de usuário e NHI funcionando
- [ ] Nenhuma ação destrutiva de seed disponível via interface

---

## Fase 4 — Abstração do cofre de segredos (Strategy)

**Objetivo:** Suportar BeyondTrust PAM como primeiro provedor, com arquitetura pronta para outros.

### Tarefas

1. **Definir interface no backend (`server/`)**
   - `SecretVault` (interface/abstrato): `getSecret`, `setSecret`, `rotateSecret`, `listSecrets`, `healthCheck`

2. **Implementação BeyondTrust PAM**
   - `BeyondTrustPAMVault`: implementa a interface usando a API do PAM (dry-run documentado hoje; chamada real na Fase 2)

3. **Configuração via variável de ambiente**
   - `SECRET_VAULT_PROVIDER=beyondtrust` (ou futuro `hashicorp`, `aws`, etc.)
   - Credenciais de conexão ao cofre nunca hardcoded (ler de `.env` ou secrets do Docker)

4. **Integração com o painel admin**
   - Módulo "Cofre de Segredos" exibe segredos gerenciados e permite rotação (via adapter selecionado)

### Critérios de aceitação
- [ ] Código não faz chamada direta hardcoded ao BeyondTrust; usa a interface abstraída
- [ ] Troca de provedor requer apenas mudança de variável de ambiente + nova implementação da interface

---

## Ordem sugerida de execução

1. **Fase 1 (Auth/TOTP individual)** — Fundamento de segurança; afeta login e sessão.
2. **Fase 1.5 (Enrolment seguro)** — Fecha o risco do `/setup` antes do re-seed; entrega a primeira área ADMIN.
3. **Fase 2 (Rebranding)** — Baixa complexidade, alto impacto visual; facilita open source futuro.
4. **Fase 3 (Painel Admin)** — Expande a aba já criada na Fase 1.5.
5. **Fase 4 (Cofre abstrato)** — Depende do painel admin existir para expor a configuração.

---

## Riscos e dependências

| Risco | Mitigação |
|-------|-----------|
| Quebrar login existente ao mudar para TOTP individual | Manter retrocompatibilidade em modo de teste; rodar `npm test` e smoke test após cada mudança |
| Perder segredos TOTP ao recriar seed | Documentar procedimento de enrolamento individual; não publicar segredos no git |
| Customização de marca quebrar layout J&J | Manter CSS base com variáveis; validar contraste mínimo após troca de cores |
| Painel admin acessível por papéis não-ADMIN | Testes de role-based access control (RBAC) em rotas de admin |

---

## Próximo passo imediato

A Fase 1.5 está em produção com schema `2026.12.3`. O re-seed destrutivo foi executado em 12/12/2026 com confirmação explícita e backup prévio em `backups/pre-reseed-20261212-050631.sql.gz`; a baseline limpa tem 8 contas pendentes de primeiro-login, 7 identidades, 3 solicitações e 5 eventos de auditoria. Cada conta configura o autenticador no primeiro acesso ou por link one-time do ADMIN. O próximo passo é a **Fase 2 (rebranding: "MJ IAM Guard" com marca customizável)**.

