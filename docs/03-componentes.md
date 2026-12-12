# Componentes e páginas

## 1. Convenções

- Frontend em `public/src/js/`, com arquivos `kebab-case`.
- Componentes exportam factories com `render`, `mount` e `update`.
- Páginas recebem dependências por parâmetro quando precisam do store:
  `createCampaignPage({ store })`.
- Componentes não importam páginas; o fluxo inverso é permitido.
- Comunicação entre componentes distantes usa `core/bus.js`.
- Nenhuma página altera o estado local para “simular” persistência: toda ação
  chama a API e o store recarrega o snapshot.
- Valores dinâmicos passam por `escapeHtml()` antes de entrar em templates.

## 2. Shell e autenticação

### `public/index.html`

Shell da aplicação autenticada:

- `#app`: cabeçalho + `<main>` com as cinco abas.
- `#overlay-root`: modais e toast.
- Carrega `src/js/main.js` como módulo.

### `public/login.html` + `src/js/login.js`

Tela pública de login em duas etapas.

| ID | Uso |
| --- | --- |
| `#credentials-form` | Etapa 1: e-mail + senha (`method="post"` como fallback seguro) |
| `#login-email`, `#login-password`, `#toggle-password` | Credenciais e mostrar/ocultar senha |
| `#login-submit` | Continuar para a etapa 2 |
| `#mfa-form` | Etapa 2: código TOTP ou código de recuperação |
| `#login-token`, `#login-verify`, `#recovery-toggle` | Código, envio e alternância para recovery |
| `#enroll-form`, `#enroll-qr`, `#enroll-secret`, `#enroll-token` | Enrolment no primeiro acesso |
| `#recovery-panel`, `#recovery-codes` | Códigos de recuperação exibidos uma única vez |
| `#login-error` | Erro genérico |
| `#demo-hints`, `#demo-password`, `#demo-accounts` | Dicas de demonstração quando `DEMO_HINTS=true` |

O login chama `POST /api/auth/login` (senha), depois `POST /api/auth/login/totp`
(TOTP/recovery). O cookie de sessão só é definido na segunda chamada. Em sucesso,
o navegador vai para `/` ou para o parâmetro `next`.

### `public/setup.html` + `src/js/setup.js`

Página de **bootstrap de desenvolvimento** para configurar o autenticador.
Exige `SETUP_ENABLED=true`; em produção retorna 404. Nunca deve ser exposta
publicamente.

| ID | Uso |
| --- | --- |
| `#setup-loading`, `#setup-error`, `#setup-content` | Estados da página |
| `#setup-warning` | Aviso sobre segredos individuais e token privado |
| `#setup-accounts` | Container com um cartão por conta (QR Code, segredo, URI e botão copiar) |

A página chama `GET /api/setup?token=...` e monta os cartões dinamicamente. Sem
token válido, retorna 404. Em produção o fluxo recomendado é o enrolment no
primeiro login ou o link one-time gerado pelo ADMIN em `/enroll.html#token=...`.

### `public/enroll.html` + `src/js/enroll.js`

Página de enrolment por link one-time. O token vem no fragmento
(`/enroll.html#token=...`), é removido da barra de endereço após a leitura e
nunca é enviado ao servidor como parte da URL. A página pede a senha atual,
exibe o QR Code e o segredo somente após a confirmação, valida o primeiro código
TOTP e mostra os códigos de recuperação uma única vez.

| ID | Uso |
| --- | --- |
| `#enroll-loading`, `#enroll-error` | Validação do link e mensagens de erro |
| `#enroll-password-form`, `#enroll-password` | Confirmação da senha atual |
| `#enroll-qr-form`, `#enroll-qr`, `#enroll-secret`, `#enroll-code` | QR, segredo e confirmação TOTP |
| `#enroll-recovery-panel`, `#enroll-recovery-codes` | Códigos de recuperação exibidos uma única vez |

### `public/simulator/`

Página pública e estática do simulador visual:

- `index.html` — shell próprio, com título e aviso de dados fictícios;
- `simulator.js` — lógica em memória, com event delegation e sem `onclick` inline;
- `simulator.css` — CSS compilado por `tailwind.simulator.config.js`, separado do
  CSS da aplicação.

O simulador não importa `store.js`, não chama `/api/` e não usa `localStorage`.
O botão **Reset** reinicia apenas o estado local da simulação; não restaura a
seed, a auditoria nem os dados da plataforma. O acesso é feito pelo botão
**Simulador** no cabeçalho, em nova aba.

## 3. Cabeçalho

### `components/app-header.js`

**Responsabilidade:** cabeçalho fixo, navegação, botões globais e badges.

| Item | Detalhe |
| --- | --- |
| Factory | `createAppHeader()` |
| Contrato | `{ render, mount, update }` |
| Depende de | `core/dom.js`, `core/bus.js`, `core/selectors.js` |
| Emite | `request:new`, `logout`, `tab:changed` |
| Atualiza | `#header-user-name`, `#header-user-role`, `#badge-pending`, `#badge-orphans` e estado das abas |

O botão “Nova Solicitação” só é habilitado para ADMIN, SPONSOR e IAM_ANALYST.
O badge de integrações exibe “Integrações dry-run”. Os botões **Simulador** e
**Documentação** abrem `/simulator/` e `/docs/` em nova aba, com `rel="noopener"`.

## 4. Componentes de conteúdo

### `components/kpi-cards.js`

Quatro cartões da Visão Geral: `#kpi-total`, `#kpi-pending`, `#kpi-orphans` e
`#kpi-logs`.

### `components/decision-charts.js`

Dois gráficos Chart.js:

- `#chart-decisions`: distribuição das decisões.
- `#chart-fatigue`: comparativo fixo manual × MiniJohnson.

Os gráficos são recriados apenas quando a aba está visível.

### `components/thesis-pillars.js`

Renderiza os quatro pilares da tese a partir de `data/content.js`.

### `components/campaign-card.js`

Renderiza uma identidade na campanha:

- nome, fornecedor, tipo, sistema e permissão;
- risco, decisão e status;
- contrato, último uso, MFA, PAM e NHI;
- recomendação XAI e justificativa;
- validade/TTL e evidência;
- botão `data-action="review"` com `data-id`.

## 5. Modais e feedback

### `components/decision-modal.js`

Registra a decisão de recertificação.

| Item | Detalhe |
| --- | --- |
| Factory | `createDecisionModal({ store })` |
| Abre com | evento `decision:open` |
| Persiste via | `store.recordDecision()` |
| IDs | `#modal-decision`, `#decision-id`, `#decision-action`, `#decision-deadline`, `#decision-justification`, `#decision-evidence` |
| Feedback | toast de sucesso/erro |

Mostra um aviso quando a identidade tem permissão privilegiada: qualquer decisão
(Manter, Reduzir ou Revogar) exige CISO/ADMIN, e o backend rejeita a tentativa
de outro papel.

### `components/new-request-modal.js`

Cria solicitações.

| Item | Detalhe |
| --- | --- |
| Factory | `createNewRequestModal({ store })` |
| Abre com | evento `request:new` |
| Persiste via | `store.createRequest()` |
| IDs | `#modal-new-request`, `#new-name`, `#new-vendor`, `#new-type-display`, `#new-system`, `#new-owner`, `#new-perm`, `#new-contract-end`, `#new-justification` |
| Feedback | toast com o ticket gerado |

Os selects de fornecedor, sistema e proprietário vêm do snapshot da API. Ao
escolher o fornecedor, o tipo é preenchido automaticamente.

### `components/approval-modal.js`

Aprova ou rejeita solicitações.

| Item | Detalhe |
| --- | --- |
| Factory | `createApprovalModal({ store })` |
| Abre com | evento `approval:open` |
| Persiste via | `store.approveRequest()` ou `store.rejectRequest()` |
| IDs | `#modal-approval`, `#approval-id`, `#approval-mode`, `#approval-justification`, `#approval-summary`, `#approval-hint` |

O modal indica se a etapa é `OWNER` ou `CISO` e mostra o aviso de SoD.

### `components/toast.js`

Notificação temporária com `role="status"` e `aria-live="polite"`.
`show(message, type)` aceita sucesso ou erro.

## 6. Páginas

### `pages/overview-page.js`

- Compõe KPIs, gráficos e pilares.
- `mount()` assina `tab:changed` e chama `decisionCharts.show()`.
- `update(state)` delega para os componentes.

### `pages/matrix-page.js`

- Renderiza os três tipos de terceiros, o inventário e a matriz.
- O filtro `#filter-matrix-type` é local.
- As linhas são recriadas em `#matrix-tbody` com escape.

### `pages/lifecycle-page.js`

- Renderiza as seis etapas e o painel de detalhe.
- `mount()` registra cliques em `.lifecycle-btn`, `.event-sim-btn` e nos
  checkboxes ABAC.
- Eventos e ABAC chamam a API; o resultado vem do servidor e recarrega o estado.
- IDs: `#lifecycle-steps`, `#lifecycle-detail`, `#event-sim-output`,
  `#abac-contract`, `#abac-mfa`, `#abac-ttl`, `#abac-pam`, `#abac-result`.

### `pages/campaign-page.js`

- Factory: `createCampaignPage({ store })`.
- Renderiza o filtro `#filter-campaign-status`, o botão `#btn-ai-assist`, a lista
  `#campaign-list` e a lista de solicitações em `#approvals-list`.
- `mount()` usa delegação para abrir o modal de decisão ou de aprovação.
- `update(state)` re-renderiza respeitando o filtro e a permissão do usuário.

### `pages/audit-page.js`

- Factory: `createAuditPage({ store })`.
- Cards de exceção e tabela `#audit-tbody`.
- `#btn-scan-orphans` → varredura real.
- `#btn-simulate-sla` → suspensão real e auditoria.
- `#btn-verify-chain` → verifica a hash chain.
- `#btn-export-csv` → baixa o CSV real da API.

## 7. Serviços do frontend

| Módulo | Responsabilidade |
| --- | --- |
| `services/api.js` | `fetch` same-origin, JSON, tratamento de `401`, `ApiError` |
| `services/store.js` | Snapshot + ações assíncronas + `subscribe` |
| `services/abac-policy.js` | Espelho local apenas para exibição; a decisão oficial é do servidor |
| `services/csv.js` | Fallback de exportação no navegador |

Ações do store:

- `init`, `refresh`, `logout`;
- `createRequest`, `approveRequest`, `rejectRequest`;
- `recordDecision`, `applyLowRiskTriage`;
- `evaluateAbac`, `triggerLifecycleEvent`;
- `runOrphanScan`, `escalatePendingSla`, `verifyAudit`.

## 8. Backend

### 8.1 Rotas de autenticação

| Método | Rota | Acesso | Efeito |
| --- | --- | --- | --- |
| POST | `/api/auth/login` | Público, 10/min | Valida e-mail + senha e cria o desafio de MFA |
| POST | `/api/auth/login/totp` | Público + desafio, 10/min | Valida TOTP/recovery e cria a sessão |
| POST | `/api/auth/enroll/verify` | Público + desafio, 10/min | Confirma o enrolment e devolve recovery codes |
| POST | `/api/enrollment/inspect` | Público, 10/min | Valida o link one-time e mascara o e-mail |
| POST | `/api/enrollment/start` | Público, 10/min | Confirma a senha e revela o QR/segredo pendente |
| POST | `/api/enrollment/verify` | Público, 10/min | Ativa o TOTP, cria sessão e devolve recovery codes |
| POST | `/api/auth/logout` | Público | Revoga sessão e limpa cookie |
| GET | `/api/auth/session` | Público | Retorna usuário da sessão ou `null` |
| GET | `/api/config` | Público | Modo, dicas e contas demo |
| GET | `/api/setup` | Token | Bootstrap de desenvolvimento (404 fora de dev) |
| GET | `/api/admin/users` | ADMIN | Lista contas e estado de MFA |
| POST | `/api/admin/users/:id/enrollment-link` | ADMIN | Gera link one-time de enrolment |
| POST | `/api/admin/users/:id/reset-totp` | ADMIN | Apaga TOTP/recovery e revoga sessões |

### 8.2 Rotas de negócio

| Método | Rota | Acesso | Efeito |
| --- | --- | --- | --- |
| GET | `/healthz` | Público | Prontidão |
| GET | `/api/health` | Público | Testa o banco |
| GET | `/api/state` | Autenticado | Snapshot completo |
| GET | `/api/identities` | Autenticado | Inventário |
| POST | `/api/requests` | ADMIN, SPONSOR, IAM_ANALYST | Cria solicitação |
| GET | `/api/requests` | Autenticado | Lista solicitações |
| POST | `/api/requests/:id/approve` | ADMIN, APPROVER, CISO | Aprova etapa/provisiona |
| POST | `/api/requests/:id/reject` | ADMIN, APPROVER, CISO | Rejeita |
| POST | `/api/identities/:id/decision` | ADMIN, APPROVER, CISO | Recertifica |
| POST | `/api/campaigns/:id/triage` | ADMIN, IAM_ANALYST | Triagem XAI de baixo risco |
| POST | `/api/abac/evaluate` | Autenticado | Avalia e persiste ABAC |
| POST | `/api/lifecycle/events` | ADMIN, APPROVER, CISO, IAM_ANALYST | Evento de ciclo |
| GET/POST | `/api/orphans/scan` | ADMIN, AUDITOR, CISO | Varredura (GET não audita) |
| POST | `/api/sla/simulate` | ADMIN, AUDITOR, CISO | Suspensão por SLA |
| GET | `/api/audit` | Autenticado | Log (limite 400/2000) |
| GET | `/api/audit/verify` | Autenticado | Verifica hash chain |
| GET | `/api/audit/export.csv` | Autenticado | Exporta CSV completo |
| GET | `/api/audit/export` | Autenticado | Redireciona para o CSV |

### 8.3 Módulos internos

| Módulo | Responsabilidade |
| --- | --- |
| `config.js` | Ambiente e validações |
| `db.js` | Pool e transações |
| `auth.js` | Hash, TOTP individual, challenges, recovery, sessão, cookies e autorização |
| `audit.js` | Hash chain e verificação |
| `xai.js` | Política determinística |
| `jobs.js` | TTL, órfãos e SLA |
| `seed.js` | Dados sintéticos |
| `migrate.js` | Schema idempotente |

## 9. Matriz de dependências do frontend

| Módulo | Importa de | É usado por |
| --- | --- | --- |
| `main.js` | core, services, components, pages | — |
| `app-header.js` | core | `main.js` |
| `kpi-cards.js` | core | `overview-page.js` |
| `decision-charts.js` | core | `overview-page.js` |
| `thesis-pillars.js` | data | `overview-page.js` |
| `campaign-card.js` | utils | `campaign-page.js` |
| `decision-modal.js` | core, utils, toast | `main.js` |
| `new-request-modal.js` | core, toast | `main.js` |
| `approval-modal.js` | core, toast | `main.js` |
| `toast.js` | core | modais e páginas |
| `overview-page.js` | core, components | `main.js` |
| `matrix-page.js` | core, data, utils | `main.js` |
| `lifecycle-page.js` | core, data, store | `main.js` |
| `campaign-page.js` | core, components, store | `main.js` |
| `audit-page.js` | core, utils, store | `main.js` |
| `presentation-page.js` | data | `main.js` |
| `store.js` | api | páginas e `main.js` |
| `api.js` | — | `store.js`, `login.js`, `setup.js` |

## 10. Contrato de IDs do DOM

Renomear qualquer ID abaixo exige atualizar o módulo correspondente.

### Shell e navegação

| ID | Uso |
| --- | --- |
| `#app` | Cabeçalho + `<main>` |
| `#overlay-root` | Modais e toast |
| `#tab-overview` … `#tab-presentation` | Seções das abas |
| `#badge-pending`, `#badge-orphans` | Contadores do cabeçalho |
| `#connectors-badge` | Selo de integrações dry-run |
| `#header-user-name`, `#header-user-role` | Usuário logado |
| `#btn-new-request`, `#btn-logout` | Ações globais |

### Visão Geral

`#kpi-total`, `#kpi-pending`, `#kpi-orphans`, `#kpi-logs`,
`#chart-decisions`, `#chart-fatigue`.

### Inventário e ciclo de vida

`#filter-matrix-type`, `#matrix-tbody`, `#lifecycle-steps`, `.lifecycle-btn`,
`#lifecycle-detail`, `.event-sim-btn`, `#event-sim-output`, `#abac-contract`,
`#abac-mfa`, `#abac-ttl`, `#abac-pam`, `#abac-result`.

### Campanha e auditoria

`#filter-campaign-status`, `#btn-ai-assist`, `#campaign-list`,
`#approvals-list`, `#btn-scan-orphans`, `#orphan-scan-result`,
`#btn-simulate-sla`, `#sla-sim-result`, `#btn-verify-chain`,
`#audit-verify-result`, `#audit-tbody`, `#btn-export-csv`.

### Modais e toast

`#modal-decision`, `#decision-*`, `#modal-new-request`, `#new-*`,
`#modal-approval`, `#approval-*`, `#toast`, `#toast-msg`.

## 11. Onde colocar código novo

| Necessidade | Local recomendado |
| --- | --- |
| Bloco visual reutilizável | `public/src/js/components/` |
| Conteúdo de uma aba | `public/src/js/pages/` |
| Chamada de API | `public/src/js/services/` |
| Cálculo derivado do snapshot | `public/src/js/core/selectors.js` |
| Texto ou lista estática | `public/src/js/data/content.js` |
| Regra de negócio oficial | `server/routes/core.js` ou módulo do servidor |
| Novo evento auditável | `appendAudit()` na transação da rota |
| Nova tabela | `server/schema.sql` + migração |
| Nova variável de ambiente | `server/config.js` + `.env.example` |
| Novo job | `server/jobs.js` |

Para receitas e operação, consulte
[Desenvolvimento, deploy e operação](./05-desenvolvimento.md).
