# Ciclo de vida

O ciclo de vida do acesso é o eixo do produto: cada identidade percorre seis etapas, da solicitação à revogação, e cada transição deixa evidência. O objetivo é impedir que o acesso concedido para um projeto continue existindo depois que o projeto, o contrato ou a necessidade acabou.

## As seis etapas

| # | Etapa | O que acontece | Evidência gerada |
| --- | --- | --- | --- |
| 1 | **Solicitação** | O solicitante descreve a necessidade, o fornecedor, o sistema, a permissão, o fim do contrato e o proprietário. O ticket Jira é simulado. | `REQUEST_CREATED`, ticket `JIRA-5xxx` |
| 2 | **Aprovação** | O proprietário aprova a necessidade de negócio. Acesso privilegiado exige também o CISO. O solicitante não pode aprovar a própria solicitação. | `APPROVAL_STAGE`, `REQUEST_APPROVED`, registro em `approvals` |
| 3 | **Provisionamento** | O sistema cria o contrato, gera a identidade, calcula o TTL e aplica o menor privilégio. Entra ID e PAM estão em dry-run. | `IDENTITY_PROVISIONED`, identidade com `valid_until` |
| 4 | **Uso monitorado** | MFA, sessão PAM gravada (simulada), telemetria de último login e avaliação ABAC. | `ABAC_EVALUATION`, `PAM_SESSION`, `last_login_at` |
| 5 | **Recertificação** | Campanha periódica, recomendação explicável do agente e decisão humana: manter, reduzir ou revogar. | `RECERTIFICATION_DECISION`, `XAI_TRIAGE` |
| 6 | **Revogação e auditoria** | A identidade é revogada ou suspensa, o TTL termina e a trilha é verificada e exportada. | `LIFECYCLE_EVENT`, `TTL_EXPIRED`, `SLA_ESCALATION`, `AUDIT_VERIFIED` |

## Etapa 1 — Solicitação

A solicitação é a porta de entrada. O formulário coleta:

- nome da identidade (o terceiro ou serviço);
- fornecedor e sistema;
- permissão solicitada;
- justificativa de negócio (mínimo de 10 caracteres);
- data de término do contrato, obrigatoriamente futura;
- proprietário interno;
- indicação de acesso privilegiado.

O backend valida os campos com Zod, confere se fornecedor, sistema e proprietário existem, e bloqueia a autossegregação. O ticket é gerado em sequência (`JIRA-5xxx`) e a solicitação nasce como `Pendente`.

**Privilégio não é apenas uma caixa marcada.** O backend também detecta palavras como `admin`, `root`, `global`, `privilegiad` e `superuser` na permissão. Se qualquer uma aparecer, a solicitação é tratada como privilegiada e exigirá a etapa CISO.

## Etapa 2 — Aprovação

A primeira aprovação é sempre do **proprietário interno**. A regra é:

1. Se o solicitante for o aprovador, a operação é bloqueada com `SOD_VIOLATION`.
2. Se a solicitação ainda não tem aprovação `OWNER`, somente o proprietário — ou um `ADMIN` como contingência — pode aprovar.
3. Se a solicitação é privilegiada e já tem `OWNER`, a próxima etapa é do `CISO` (ou `ADMIN`).
4. Quando todas as aprovações exigidas existem, o provisionamento acontece na mesma transação.

O status da solicitação continua `Pendente` enquanto a etapa CISO estiver aberta; a interface mostra **“Aguardando CISO”**. O histórico em `approvals` é a fonte de verdade para saber o que falta.

Rejeitar encerra a solicitação como `Rejeitada`, sem provisionamento. A justificativa é obrigatória.

## Etapa 3 — Provisionamento com TTL

Quando a solicitação é totalmente aprovada, o sistema executa uma transação de provisionamento:

1. Gera o próximo ID sequencial (`ID-001`, `ID-002`, ...) com trava de concorrência.
2. Cria o contrato `CT-<ticket>`, com início hoje e fim igual à data informada na solicitação.
3. Calcula o TTL como **o menor valor entre o fim do contrato e 90 dias a partir de hoje**.
4. Cria a identidade com status `Ativo`, decisão `Pendente`, campanha `CAMP-Q4-2026`, risco e recomendação calculados pelo agente.
5. Atualiza a solicitação para `Provisionada` e grava o vínculo `provisioned_identity_id`.
6. Registra `IDENTITY_PROVISIONED` na auditoria, com o TTL e os conectores em dry-run.

### Exemplo de TTL

| Fim do contrato | Hoje + 90 dias | TTL aplicado |
| --- | --- | --- |
| 2027-06-30 | 2027-03-09 | 2027-03-09 |
| 2027-01-15 | 2027-03-09 | 2027-01-15 |

O TTL é uma data (`valid_until`), não uma duração textual. A interface pode exibir “90 dias (até dd/mm/aaaa)”, mas o valor persistido é a data-limite.

## Etapa 4 — Uso monitorado

No uso, o acesso é observado por sinais:

- **MFA** — validade da autenticação forte;
- **PAM** — sessão privilegiada autorizada e gravada (simulada);
- **TTL** — a janela de validade ainda está aberta;
- **contrato** — o vínculo contratual continua ativo;
- **último login** — a conta está sendo usada ou ficou inativa.

O simulador ABAC transforma esses sinais em uma decisão (`PERMITIDO`, `RESTRITO`, `DESAFIO_MFA` ou `NEGADO`) e persiste a avaliação em `abac_evaluations`.

## Etapa 5 — Recertificação

A campanha revisa as identidades com recomendação do agente e decisão humana. As opções são:

| Decisão | Efeito no estado | Permissão | TTL |
| --- | --- | --- | --- |
| **Manter** | `Ativo` | Mantida | Renovado por 90 dias |
| **Reduzir** | `Ativo` | Substituída pela versão reduzida; a anterior vai para `previous_permission` | Renovado por 90 dias |
| **Revogar** | `Revogado` | Mantida para histórico | Encerrado no dia |

A decisão exige justificativa (mínimo de 10 caracteres) e evidência (mínimo de 3 caracteres). O acesso privilegiado tem uma regra adicional: **qualquer decisão (Manter, Reduzir ou Revogar) exige `CISO` ou `ADMIN`**; o proprietário sozinho não pode decidir sobre privilégio, nem mesmo para reduzir ou revogar.

## Etapa 6 — Revogação e auditoria

A revogação pode chegar por quatro caminhos:

1. **Decisão humana** na campanha (`Revogar`).
2. **Evento de fim de contrato**, que suspende a conta e recomenda revogação.
3. **SLA D+7**, que suspende contas pendentes de revisão.
4. **Expiração de TTL**, que suspende contas vencidas no job diário.

A revogação em si é registrada como intenção de negócio. Entra ID e PAM não são chamados de verdade nesta fase; o evento, o estado e a evidência ficam no banco e na trilha.

## Eventos de ciclo de vida

A rota `POST /api/lifecycle/events` aplica três eventos. Todos exigem identidade existente, gravam `LIFECYCLE_EVENT` e usam o conector ERP/RH em dry-run.

| Evento | O que altera | Estado resultante | Recomendação | Prazo |
| --- | --- | --- | --- | --- |
| `fim_contrato` | Contrato vira `Encerrado`, termina ontem; identidade suspensa, TTL encerrado hoje | `Suspenso` | `Revogar`, risco `Crítico` | Imediato |
| `mudanca_funcao` | Identidade suspensa e campanha extraordinária aberta | `Suspenso` | `Reduzir`, risco `Alto` | 48 horas |
| `inatividade` | Último login retrocedido para 45 dias; identidade suspensa | `Suspenso` | `Revogar`, risco `Alto` | Imediato |

O evento de inatividade é uma **simulação de telemetria**: ele altera `last_login_at` para demonstrar a reação do fluxo. Em produção, esse sinal viria do ERP/RH ou do fornecedor.

### Permissões

Podem disparar eventos: `ADMIN`, `CISO`, `IAM_ANALYST` e `APPROVER` proprietário da identidade. Um `APPROVER` que não é dono recebe `NOT_OWNER`.

## Rotinas automáticas

Os jobs rodam no fuso `America/Sao_Paulo`:

| Horário | Job | Ação |
| --- | --- | --- |
| 06:00 | Expiração de TTL | Marca como `Suspenso` toda identidade `Ativo` com `valid_until` anterior a hoje e audita `TTL_EXPIRED`. |
| 06:15 | Varredura de órfãos | Identifica contas ativas com contrato encerrado/vencido ou inatividade acima de 30 dias e audita `ORPHAN_SCAN_SCHEDULED`. A varredura agendada **não suspende** sozinha. |
| 06:30 | SLA D+7 | Depois do prazo da campanha, suspende identidades pendentes e ativas e audita `SLA_ESCALATION_SCHEDULED`. |

## Máquina de estados da identidade

```text
                 evento / SLA / TTL
       Ativo ───────────────────────► Suspenso
         │                              │
         │ decisão Revogar              │ decisão Manter/Reduzir
         ▼                              ▼
      Revogado ◄────────────────────── Ativo
         ▲
         └── decisão Revogar (de Suspenso)
```

- `Ativo`: acesso válido e dentro do TTL.
- `Suspenso`: bloqueado preventivamente por evento, SLA ou TTL.
- `Revogado`: encerrado por decisão; estado terminal para novas decisões.
- `Expirado`: existe no schema, mas o job atual grava `Suspenso`. Trate `Expirado` como reservado.

## O que o ciclo de vida não faz

- Não chama Entra ID, Jira, PAM ou ERP de verdade.
- Não revoga credenciais no provedor; registra a intenção e o estado local.
- Não aplica a decisão da triagem automática de baixo risco como mudança operacional; a triagem grava a decisão e a evidência, e as decisões formais aplicam o efeito.
- Não reavalia a recomendação XAI em tempo real; ela é calculada no provisionamento/seed e atualizada pelos eventos.

## Próximas leituras

- [ABAC e TTL](abac-ttl.md)
- [Campanha, SLA e órfãos](campanha-sla.md)
- [Solicitações e aprovações](../guias/solicitacoes-aprovacoes.md)
- [Auditoria e evidências](auditoria.md)
