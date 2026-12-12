# Dados e regras de negócio

## 1. Visão geral

O estado agora vive no PostgreSQL. O navegador mantém apenas o último snapshot
retornado por `GET /api/state`; toda mutação é uma chamada à API seguida de
recarga do snapshot.

Entidades principais:

```text
users ──┬── sessions
        ├── auth_challenges
        ├── requests ── approvals
        ├── identities ── abac_evaluations
        └── audit_log

vendors ── contracts ── identities
systems ─────────────── identities
campaigns ───────────── identities
```

## 2. Schema

### 2.1 `users`

| Campo | Uso |
| --- | --- |
| `id` | UUID |
| `name`, `email` | Identidade e login (e-mail único) |
| `password_hash` | Argon2id |
| `role` | `ADMIN`, `SPONSOR`, `THIRD_PARTY`, `IAM_ANALYST`, `APPROVER`, `AUDITOR` ou `CISO` |
| `title` | Cargo exibido no log |
| `totp_secret` | Segredo TOTP individual criptografado (AES-256-GCM) |
| `totp_pending_secret` | Segredo temporário do enrolment |
| `totp_enrolled_at` | Data do enrolment do TOTP |
| `recovery_codes` | Hashes SHA-256 dos códigos de recuperação |
| `totp_enabled` | Exige segundo fator no login |
| `disabled` | Bloqueia login e remove do estado |

### 2.2 `sessions`

| Campo | Uso |
| --- | --- |
| `token_hash` | SHA-256 do token opaco; o token puro não é persistido |
| `user_id` | Usuário da sessão |
| `expires_at` | Expiração (padrão 8h) |
| `revoked_at` | Logout/exclusão lógica |
| `ip`, `user_agent` | Contexto da sessão |

### 2.3 `auth_challenges`

| Campo | Uso |
| --- | --- |
| `token_hash` | SHA-256 do token opaco do cookie `mj_mfa` |
| `user_id` | Usuário que validou a senha |
| `purpose` | `LOGIN` (TOTP) ou `ENROLL` (primeiro acesso) |
| `attempts` | Tentativas de código; máximo 5 |
| `expires_at` | Validade de 5 minutos (`MFA_CHALLENGE_MINUTES`) |
| `ip`, `user_agent` | Contexto do desafio |

### 2.4 `vendors` e `contracts`

- `vendors`: fornecedor e tipo de terceiro.
- `contracts`: código, início, fim e status (`Ativo`, `Encerrado`, `Suspenso`).

### 2.5 `systems`

Sistema acessado, criticidade (`Baixa` a `Crítica`) e proprietário interno.

### 2.6 `campaigns`

| Campo | Valor na seed |
| --- | --- |
| `id` | `CAMP-Q4-2026` |
| `name` | Campanha de Recertificação Q4/2026 |
| `quarter` | `2026-Q4` |
| `starts_on` | 04/12/2026 |
| `due_on` | 19/12/2026 |
| `d5_on` | 09/12/2026 |
| `d7_on` | 11/12/2026 |
| `status` | `Em andamento` |

### 2.7 `identities`

| Campo | Uso |
| --- | --- |
| `id`, `code`, `name` | Identificador e nome |
| `vendor_id`, `type` | Terceiro e categoria |
| `system_id` | Sistema acessado |
| `permission`, `previous_permission` | Permissão atual e anterior (após redução) |
| `owner_id` | Aprovador/proprietário interno |
| `contract_id` | Contrato associado |
| `last_login_at` | Telemetria de uso |
| `mfa`, `pam_jit`, `is_nhi` | Atributos de controle |
| `risk` | `Baixo`, `Médio`, `Alto` ou `Crítico` |
| `ai_recommendation`, `ai_reason` | Recomendação XAI e explicação |
| `decision` | `Pendente`, `Manter`, `Reduzir` ou `Revogar` |
| `decision_deadline`, `decision_justification`, `decision_evidence` | Evidência da decisão |
| `decision_by`, `decision_at` | Autor e timestamp |
| `status` | `Ativo`, `Suspenso`, `Revogado` ou `Expirado` |
| `valid_from`, `valid_until` | Janela de TTL |
| `campaign_id` | Campanha |

### 2.8 `requests` e `approvals`

- `requests`: ticket único, solicitante, identidade, fornecedor, sistema, tipo,
  permissão, justificativa, fim de contrato, proprietário, flag `privileged`,
  status (`Pendente`, `Aprovada`, `Rejeitada`, `Provisionada`, `Cancelada`) e
  identidade provisionada.
- `approvals`: estágio (`OWNER` ou `CISO`), decisão (`Aprovado` ou `Rejeitado`),
  justificativa, aprovador e timestamp.

### 2.9 `abac_evaluations`

Guarda os quatro atributos avaliados, a decisão (`PERMITIDO`, `NEGADO`,
`DESAFIO_MFA`, `RESTRITO`), o motivo, o ator e o timestamp.

### 2.10 `audit_log`

| Campo | Uso |
| --- | --- |
| `id` | Sequencial |
| `event_time` | Timestamp com timezone |
| `event_type` | Tipo canônico do evento |
| `identity_id`, `identity_label` | Identidade afetada |
| `actor_id`, `actor_label` | Autor |
| `action` | Texto exibido na interface |
| `justification`, `evidence` | Evidência |
| `payload` | JSONB com contexto |
| `prev_hash`, `hash` | Cadeia SHA-256 |

Um trigger bloqueia `UPDATE` e `DELETE` na tabela.

### 2.11 `app_meta`

Metadados de execução, versão do seed e data da última carga.

## 3. Seed de demonstração

### 3.1 Usuários (8)

| Nome | E-mail | Papel |
| --- | --- | --- |
| Ana Ribeiro | `admin@minijohnson.local` | ADMIN |
| Clebson Johnson | `clebson@minijohnson.local` | SPONSOR |
| Mariana Costa | `mariana.costa@minijohnson.local` | APPROVER |
| Roberto Almeida | `roberto.almeida@minijohnson.local` | APPROVER |
| Fernanda Lima | `fernanda.lima@minijohnson.local` | APPROVER |
| Carlos Silva | `carlos.silva@minijohnson.local` | CISO |
| Helena Souza | `helena.souza@minijohnson.local` | AUDITOR |
| Rafael Mendes | `rafael.mendes@minijohnson.local` | IAM_ANALYST |

Todos usam a senha de demonstração, mas cada conta tem um **segredo TOTP individual** gerado pela seed. O enrolment pelo login também gera códigos de recuperação de uso único.

### 3.2 Fornecedores (4) e tipos de terceiros (3)

| Fornecedor | Tipo |
| --- | --- |
| TechNova Consultoria | Consultoria de TI & Cloud |
| ClimaFrio Engenharia | Manutenção Predial & IoT |
| HelpDesk Pro | Suporte Técnico & Service Desk |
| CyberAudit Partners | Consultoria de TI & Cloud |

O escopo exige **três tipos**; a seed tem quatro fornecedores distribuídos em três
tipos.

### 3.3 Identidades (7)

| ID | Identidade | Tipo | Sistema | Risco | Recomendação | Contrato / uso |
| --- | --- | --- | --- | --- | --- | --- |
| ID-001 | Lucas Ferreira | Consultoria | BeyondTrust PAM | Médio | Manter | Ativo até 30/06/2027; login há 2 dias |
| ID-002 | Camila Duarte | Consultoria | ERP SAP | Alto | Reduzir | Ativo até 15/03/2027; login há 1 dia |
| ID-003 | Marcos Vinicius | Manutenção | BMS/SCADA | Crítico | Revogar | Encerrado em 20/11/2026; login há 18 dias |
| ID-004 | svc-iot-telemetry-sp (NHI) | Manutenção | Gateway IoT | Médio | Reduzir | Ativo até 30/08/2027; automação |
| ID-005 | Juliana Ribeiro | Service Desk | Jira | Baixo | Manter | Ativo até 10/12/2027; login hoje |
| ID-006 | Bruno Santana | Service Desk | Entra ID | Alto | Revogar | Ativo até 10/12/2027; inativo há 47 dias |
| ID-007 | Thiago Nogueira | Consultoria | SIEM/PAM | Crítico | Revogar | Encerrado em 01/12/2026; login há 4 dias |

Todas começam com `decision = 'Pendente'`.

### 3.4 Solicitações (3)

| ID | Ticket | Identidade | Permissão | Status |
| --- | --- | --- | --- | --- |
| REQ-2026-001 | JIRA-5120 | Rafael Mendes | Agente N2 | Pendente |
| REQ-2026-002 | JIRA-5121 | Priscila Nunes (DBA) | Admin Temporário DB (JIT) | Pendente, privilegiada |
| REQ-2026-003 | JIRA-5118 | Juliana Ribeiro | Agente N1 | Provisionada |

A solicitação `REQ-2026-003` tem aprovação `OWNER` da Fernanda e aponta para a
identidade `ID-005`.

### 3.5 Eventos iniciais de auditoria (5)

1. Sessão PAM gravada de Lucas Ferreira.
2. Campanha Q4/2026 iniciada pelo Agente Autônomo IAM.
3. Solicitação `REQ-2026-003` aprovada pela proprietária.
4. Solicitação `REQ-2026-001` criada.
5. Solicitação `REQ-2026-002` criada.

## 4. KPIs

Calculados no frontend a partir do snapshot:

| KPI | Fórmula |
| --- | --- |
| Identidades monitoradas | `identities.length` |
| Pendentes | `decision === 'Pendente'` |
| Riscos / órfãos | `risk === 'Crítico' && decision !== 'Revogar'` |
| Eventos auditáveis | `auditLogs.length` (snapshot limitado a 400) |

A varredura de órfãos usa critério operacional diferente do KPI:

```sql
status = 'Ativo'
AND (
  contrato.status = 'Encerrado'
  OR contrato.ends_on < current_date
  OR last_login_at < now() - interval '30 days'
)
```

Com a seed limpa, o KPI mostra 2 (ID-003 e ID-007) e a varredura tende a
encontrar 3 (ID-003, ID-006 e ID-007). A diferença é intencional: o KPI é um
resumo executivo; a varredura é investigação operacional.

## 5. Motor ABAC

Implementado no servidor em `server/routes/core.js` e persistido em
`abac_evaluations`.

Entrada (todos booleanos):

```json
{
  "contractActive": true,
  "mfaValid": true,
  "ttlValid": true,
  "pamAccess": true,
  "identityId": "ID-001"
}
```

Ordem de avaliação:

| Condição | Decisão | Tom |
| --- | --- | --- |
| `!contractActive` ou `!ttlValid` | `NEGADO` | Vermelho |
| `!mfaValid` | `DESAFIO_MFA` | Âmbar |
| `!pamAccess` | `RESTRITO` | Âmbar |
| Todos verdadeiros | `PERMITIDO` | Verde |

A mensagem prioriza contrato encerrado quando contrato e TTL estão inválidos.
Toda avaliação gera evento `ABAC_EVALUATION` com a política `ABAC-2026.12`.

## 6. Ciclo de vida

As seis etapas exibidas:

1. Solicitação estruturada no Jira.
2. Aprovação ABAC + gestor + PAM.
3. Provisionamento com TTL no Entra ID/BeyondTrust.
4. Uso monitorado com MFA e sessão gravada.
5. Campanha de recertificação com agente e decisão humana.
6. Alteração/revogação e auditoria imutável.

### Eventos reais (`POST /api/lifecycle/events`)

| Tipo | Efeito no banco |
| --- | --- |
| `fim_contrato` | Encerra o contrato, suspende a identidade, define risco Crítico e recomendação Revogar, reabre decisão como Pendente com prazo Imediato |
| `mudanca_funcao` | Suspende a identidade, define risco Alto/Reduzir e recertificação extraordinária em 48h |
| `inatividade` | Retrocede o último login em 45 dias, suspende, eleva risco e define prazo Imediato |

Todos geram evento `LIFECYCLE_EVENT` com `connector: erp-rh` e `mode: dry-run`.

## 7. Campanha e decisões

### `POST /api/identities/:id/decision`

1. Exige ADMIN, APPROVER ou CISO.
2. `APPROVER` só decide identidade do próprio sistema.
3. Qualquer decisão (`Manter`, `Reduzir` ou `Revogar`) sobre permissão
   privilegiada exige CISO/ADMIN.
4. Aplica:
   - **Manter:** status `Ativo`, TTL +90 dias.
   - **Reduzir:** troca a permissão por uma versão reduzida, status `Ativo`, TTL
     +90 dias.
   - **Revogar:** status `Revogado`, validade hoje.
5. Grava prazo, justificativa, evidência, autor e timestamp.
6. Audita `RECERTIFICATION_DECISION`.

### `POST /api/campaigns/:id/triage`

- Exige ADMIN ou IAM_ANALYST.
- Seleciona somente `decision = 'Pendente'` e `risk = 'Baixo'`.
- Aplica a recomendação XAI e evidência `XAI-AUTO-<id>`.
- Audita `XAI_TRIAGE` como `Agente IA (Supervisionado)`.
- Na seed limpa, apenas `ID-005` é elegível.

## 8. Aprovações e SoD

Regras implementadas:

| Regra | Erro |
| --- | --- |
| Solicitante não aprova a própria solicitação | `SOD_VIOLATION` |
| Solicitante não pode ser o proprietário aprovador | `SOD_VIOLATION` |
| Etapa `OWNER` só pelo proprietário (ou ADMIN) | `NOT_OWNER` |
| Acesso privilegiado exige `CISO` após o `OWNER` | `CISO_REQUIRED` |
| Solicitação concluída não aceita nova decisão | `REQUEST_CLOSED` |
| Aprovação duplicada | `ALREADY_APPROVED` |

O provisionamento ocorre somente quando todas as etapas exigidas estão
aprovadas. A identidade é criada com `valid_until` de 90 dias e a solicitação
passa a `Provisionada`.

## 9. SLA D+5/D+7

- A campanha tem `d5_on = 2026-12-09` e `d7_on = 2026-12-11`.
- O job diário às 06:30 (America/Sao_Paulo) verifica se `d7_on` passou.
- Se passou, suspende identidades da campanha com decisão `Pendente` e status
  `Ativo`, e audita `SLA_ESCALATION_SCHEDULED`.
- A simulação manual (`POST /api/sla/simulate`) suspende todos os pendentes não
  revogados e audita `SLA_ESCALATION`.

## 10. XAI determinístico

Política `2026.12-v1`, implementada em `server/xai.js`. A ordem das regras é:

1. Contrato encerrado/vencido → **Revogar** / Crítico.
2. Inatividade > 30 dias → **Revogar** / Alto.
3. NHI com permissão privilegiada → **Reduzir** / Médio.
4. Permissão privilegiada sem MFA → **Reduzir** / Alto.
5. Permissão privilegiada → **Reduzir** / Alto.
6. Login recente (≤ 7 dias) → **Manter** / Baixo.
7. Demais casos → **Manter** / Médio.

A recomendação é uma sugestão explicável; a decisão final é humana e registrada
com justificativa e evidência.

## 11. Auditoria

### Hash chain

Cada evento calcula:

```text
hash = SHA-256(stableStringify({
  eventTime, eventType, identityId, identityLabel, actorId, actorLabel,
  action, justification, evidence, payload, prevHash
}))
```

O primeiro evento usa `prevHash = "GENESIS"`. A inserção usa
`pg_advisory_xact_lock` para serializar a cadeia.

### Verificação

`GET /api/audit/verify` recalcula todos os hashes e retorna:

```json
{
  "valid": true,
  "checked": 5,
  "total": 5,
  "brokenAt": null,
  "head": "..."
}
```

A própria verificação gera um evento `AUDIT_VERIFIED`.

### Exportação CSV

`GET /api/audit/export.csv` gera UTF-8 com BOM e colunas:

`ID`, `DataHoraUTC`, `Evento`, `Identidade`, `Acao`, `Ator`, `Justificativa`,
`Evidencia`, `HashAnterior`, `Hash`.

## 12. Reset e restauração

- Não há botão de restauração da seed na interface; o procedimento é operacional e exige `FORCE_SEED=true`.
- O seed recusa rodar em banco populado sem `FORCE_SEED=true`.
- Em produção, `FORCE_SEED=true` exige `ALLOW_DESTRUCTIVE_SEED=true`.
- O reset recria: 8 usuários, 4 fornecedores, 7 sistemas, 7 contratos, 1
  campanha, 7 identidades, 3 solicitações, 1 aprovação e 5 eventos iniciais.

## 13. Limitações dos dados

- Datas de contrato são `date`; timestamps usam `timestamptz`.
- A detecção de privilégio é textual (`admin|root|global|privilegiad|superuser`).
- A redução de permissão usa regras textuais simplificadas.
- O log exibido na interface é limitado aos 400 eventos mais recentes; a
  exportação CSV traz todos.
- A cadeia prova integridade local, não custódia externa.
- A triagem XAI não usa LLM e não aprende com o histórico.
