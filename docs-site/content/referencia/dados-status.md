# Dados e status

Esta página descreve o modelo de dados do MVP, as convenções de identificadores e os estados que a interface e as APIs usam. O schema é aplicado por `server/schema.sql` de forma idempotente; o seed cria a base de demonstração.

## Visão geral

```text
users ──┬── sessions
        ├── systems (owner)
        ├── identities (owner)
        ├── requests (requester / owner)
        └── approvals

vendors ──┬── contracts ──── identities
          └── requests

systems ───── identities
          └── requests

campaigns ─── identities

requests ─── approvals
         └── identities (provisionada)

identities ─── abac_evaluations
           └── audit_log

audit_log (append-only, hash chain)
app_meta (metadados de schema/seed)
```

## Tabelas

| Tabela | Papel | Chave |
| --- | --- | --- |
| `users` | Contas humanas da plataforma, com papel, TOTP individual e recovery codes | `uuid` |
| `sessions` | Sessões opacas; guarda o hash do token | `token_hash` |
| `auth_challenges` | Desafios curtos entre senha e TOTP/enrolment | `token_hash` |
| `enrollment_tokens` | Links one-time de enrolment gerados pelo ADMIN | `token_hash` |
| `vendors` | Fornecedores terceiros e seu tipo | `uuid` |
| `contracts` | Contratos por fornecedor, com vigência e status | `uuid` |
| `systems` | Sistemas internos, criticidade e proprietário | `uuid` |
| `campaigns` | Campanhas de recertificação e marcos de SLA | `text` |
| `identities` | Identidades humanas e NHI | `text` (`ID-00N`) |
| `requests` | Solicitações de acesso e ticket Jira | `text` (`REQ-...`) |
| `approvals` | Etapas `OWNER` e `CISO` de cada solicitação | `bigserial` |
| `abac_evaluations` | Avaliações ABAC persistidas | `bigserial` |
| `audit_log` | Trilha append-only com hash chain | `bigserial` |
| `app_meta` | Versão do schema e metadados do seed | `text` |

### `users`

Campos principais: `name`, `email` (único), `password_hash`, `role`, `title`, `totp_secret`, `totp_pending_secret`, `totp_enabled`, `totp_enrolled_at`, `recovery_codes`, `disabled`, `created_at`.

O hash de senha usa **Argon2id** com memória de 19.456 KiB, 2 iterações e paralelismo 1. Cada usuário tem um segredo TOTP próprio, cifrado com AES-256-GCM antes de ser gravado. `totp_pending_secret` guarda o segredo temporário do enrolment; `recovery_codes` guarda apenas hashes SHA-256 dos códigos de recuperação. Com `SEED_TOTP_MODE=pending`, as contas nascem sem segredo e só o recebem no primeiro login ou por link one-time.

### `auth_challenges`

Desafio emitido após a senha correta e antes do segundo fator. Campos: `token_hash`, `user_id`, `purpose` (`LOGIN` ou `ENROLL`), `attempts`, `ip`, `user_agent`, `created_at`, `expires_at`.

O token opaco vai no cookie `HttpOnly` `mj_mfa`; o banco guarda apenas o hash. O desafio expira em 5 minutos, aceita no máximo 5 tentativas e é apagado após o uso.

### `enrollment_tokens`

Links one-time de configuração de autenticador gerados pelo ADMIN. Campos:
`user_id`, `token_hash`, `created_by`, `created_at`, `expires_at`, `used_at`,
`attempts`, `password_verified_at`. O token de 256 bits só existe no link
entregue ao usuário; o banco guarda o hash SHA-256. A validade padrão é de 15
minutos (`ENROLLMENT_LINK_MINUTES`, entre 5 e 60), o uso é único, o limite é de 5
tentativas e a confirmação da senha atual é obrigatória antes de revelar o QR.

### `sessions`

O token opaco fica apenas no cookie; o banco guarda `sha256(token)` em `token_hash`. Campos: `user_id`, `created_at`, `expires_at`, `ip`, `user_agent`, `revoked_at`.

A sessão padrão dura 8 horas (`SESSION_HOURS`). Sessões expiradas ou revogadas são rejeitadas na resolução. O job diário das 06:45 remove sessões expiradas há mais de 7 dias e desafios de MFA vencidos.

### `vendors` e `contracts`

`vendors` guarda nome, tipo e contato. `contracts` guarda fornecedor, código único, início, fim e status (`Ativo`, `Encerrado`, `Suspenso`).

O status do contrato e a data de fim alimentam:

- o TTL do provisionamento;
- a classificação de órfãos;
- o evento de fim de contrato;
- o texto de status exibido na identidade.

### `systems`

Nome, descrição, criticidade (`Baixa`, `Média`, `Alta`, `Crítica`) e proprietário (`owner_id`). O proprietário do sistema é o candidato natural a aprovador da identidade.

### `identities`

É a tabela central. Campos relevantes:

| Campo | Uso |
| --- | --- |
| `id` / `code` | `ID-001`... |
| `name` | Nome da pessoa ou serviço |
| `type` | Tipo do terceiro, copiado do fornecedor |
| `permission` | Permissão atual |
| `previous_permission` | Permissão anterior após uma redução |
| `controls` | Descrição dos controles aplicados |
| `owner_id` | Proprietário interno |
| `contract_id` | Contrato associado |
| `last_login_at` | Telemetria de último acesso |
| `mfa` / `pam_jit` / `is_nhi` | Atributos de controle |
| `risk` | Risco atual |
| `ai_recommendation` / `ai_reason` | Recomendação do agente e motivo |
| `decision` / `decision_*` | Decisão humana, prazo, justificativa, evidência e autor |
| `status` | Estado operacional |
| `valid_from` / `valid_until` | Janela de validade (TTL) |
| `campaign_id` | Campanha de recertificação |

### `requests`

Guarda a solicitação e o ticket. Campos: `requester_id`, `identity_name`, `vendor_id`, `system_id`, `type`, `permission`, `justification`, `contract_end_date`, `owner_id`, `privileged`, `status`, `provisioned_identity_id`, timestamps.

O `type` é copiado do fornecedor no momento da criação. O ticket é único (`JIRA-5xxx`).

### `approvals`

Cada linha registra uma etapa:

- `stage`: `OWNER` ou `CISO`;
- `decision`: `Aprovado` ou `Rejeitado`;
- `approver_id`, `justification`, `created_at`.

A existência de uma aprovação `OWNER` é o que libera a etapa CISO. A existência das duas (quando privilegiada) é o que libera o provisionamento.

### `abac_evaluations`

Guarda `identity_id` (opcional), `actor_id`, `attributes` (JSONB), `decision`, `reason` e `created_at`. É o histórico do simulador e das avaliações persistidas.

### `audit_log`

Trilha append-only com `event_type`, rótulos de identidade e ator, ação, justificativa, evidência, `payload` JSONB, `prev_hash` e `hash`.

Um trigger bloqueia `UPDATE` e `DELETE`. A inserção usa trava de advisory para manter a cadeia serializada.

### `app_meta`

Metadados chave-valor: `schema_version`, `seed_version`, `demo_seed_at`. O schema atual é `2026.12.3`.

## Enums e estados

### Papéis (`users.role`)

`ADMIN`, `SPONSOR`, `THIRD_PARTY`, `IAM_ANALYST`, `APPROVER`, `AUDITOR`, `CISO`.

`THIRD_PARTY` existe no schema, mas não é usado pela seed nem pelo fluxo atual.

### Status de contrato

`Ativo`, `Encerrado`, `Suspenso`.

### Criticidade de sistema

`Baixa`, `Média`, `Alta`, `Crítica`.

### Status de campanha

`Planejada`, `Em andamento`, `Concluída`, `Encerrada`.

### Status de identidade

| Status | Significado | Como chega |
| --- | --- | --- |
| `Ativo` | Acesso válido e dentro do TTL | Provisionamento, decisão Manter/Reduzir |
| `Suspenso` | Bloqueado preventivamente | Evento de ciclo, TTL, SLA |
| `Revogado` | Encerrado por decisão | Decisão Revogar |
| `Expirado` | Reservado no schema | O job atual grava `Suspenso` |

### Risco

`Baixo`, `Médio`, `Alto`, `Crítico`.

### Recomendação do agente

`Manter`, `Reduzir`, `Revogar`.

### Decisão de recertificação

`Pendente`, `Manter`, `Reduzir`, `Revogar`.

### Status de solicitação

`Pendente`, `Aprovada`, `Rejeitada`, `Provisionada`, `Cancelada`.

No fluxo atual:

- `Pendente` cobre “aguardando proprietário” e “aguardando CISO”;
- `Provisionada` é o sucesso;
- `Rejeitada` é o encerramento sem provisionamento;
- `Aprovada` e `Cancelada` são reservados e não usados.

### Etapas e decisões de aprovação

`stage`: `OWNER`, `CISO`.
`decision`: `Aprovado`, `Rejeitado`.

## Convenções de identificadores

| Entidade | Formato | Exemplo |
| --- | --- | --- |
| Usuário, fornecedor, sistema, contrato | UUID | `00000000-...` |
| Identidade | `ID-00N` | `ID-001` |
| Solicitação | `REQ-AAAA-00N` | `REQ-2026-001` |
| Ticket | `JIRA-5xxx` | `JIRA-5120` |
| Campanha | `CAMP-Q4-2026` | — |
| Contrato de seed | `CT-2026-00N` | `CT-2026-001` |
| Contrato provisionado | `CT-<ticket>` | `CT-JIRA-5122` |
| Evento de auditoria | `bigserial` | `1`, `2`, ... |

Os IDs de identidade e solicitação são gerados com trava de concorrência e preenchimento com zeros. A sequência é legível para auditoria e suporte.

## Baseline da seed

| Entidade | Quantidade |
| --- | --- |
| Usuários | 8 |
| Fornecedores | 4 |
| Tipos de terceiros | 3 |
| Sistemas | 7 |
| Contratos | 7 |
| Campanhas | 1 |
| Identidades | 7 (6 humanas + 1 NHI) |
| Solicitações | 3 |
| Aprovações | 1 |
| Eventos de auditoria iniciais | 5 |
| Avaliações ABAC | 0 |

Depois de uma demonstração, os números mudam. A restauração da seed exige operação explícita e não está disponível como botão na interface de produção.

## Campos derivados na API

Alguns campos não existem no banco; são calculados para a interface:

- `contractStatus` — “Ativo (até ...)” ou “Encerrado em ...”, a partir do contrato;
- `lastLogin` — texto relativo (“Hoje”, “Há 3 dias”, “Nunca”);
- `owner` — nome e cargo do proprietário;
- `roleLabel` — rótulo legível do papel;
- `deadline` — prazo textual da decisão;
- `approvals` — histórico agregado por solicitação.

Relatórios e integrações devem usar os campos persistidos, não os rótulos de exibição.

## Índices e integridade

O schema cria índices para:

- sessões por usuário e expiração;
- identidades por campanha, status e proprietário;
- solicitações por status;
- aprovações por solicitação;
- auditoria por data e identidade.

As chaves estrangeiras ligam identidades a fornecedores, sistemas, contratos e proprietários; solicitações a solicitante, fornecedor, sistema e proprietário; aprovações a solicitações e usuários.

## Retenção

| Dado | Retenção no MVP |
| --- | --- |
| Auditoria | Sem expiração automática |
| Sessões | Expiração de 8h; sem poda agendada |
| Backups | 14 dias locais |
| Logs da interface | 400 eventos mais recentes |
| CSV | Gerado sob demanda; guarde fora do host |

A retenção formal, o WORM e a cópia off-site são fase 2.

## Próximas leituras

- [API REST](api.md)
- [Auditoria e evidências](../conceitos/auditoria.md)
- [Deploy e operação](../operacao/deploy-operacao.md)
