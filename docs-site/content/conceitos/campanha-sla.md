# Campanha, SLA e órfãos

A campanha de recertificação é o mecanismo periódico que força uma decisão humana sobre cada acesso. Ela combina recomendação explicável, prazos, triagem supervisionada de baixo risco e suspensão automática para quem não decide. Em paralelo, a varredura de órfãos encontra contas que deveriam ter sido encerradas.

## A campanha Q4/2026

| Campo | Valor |
| --- | --- |
| ID | `CAMP-Q4-2026` |
| Nome | Campanha de Recertificação Q4/2026 |
| Trimestre | 2026-Q4 |
| Início | 04/12/2026 |
| Prazo final | 19/12/2026 |
| Marco D+5 | 09/12/2026 |
| Marco D+7 | 11/12/2026 |
| Status | Em andamento |

As sete identidades da seed pertencem a essa campanha e começam com decisão `Pendente`. A recomendação do agente já vem calculada; o que falta é a decisão humana.

## O fluxo da campanha

```text
Identidade na campanha
        │
        ▼
Recomendação XAI (Manter / Reduzir / Revogar)
        │
        ├──► Triagem de baixo risco (supervisionada)
        │
        ▼
Decisão humana: Manter / Reduzir / Revogar
        │
        ├──► Justificativa + evidência
        ├──► Atualização de status, permissão e TTL
        └──► Evento RECERTIFICATION_DECISION
```

A recomendação **não é a decisão**. `ai_recommendation` é o que o agente sugere; `decision` é o que o humano registrou. A separação é visível na interface e no banco.

## Quem decide

| Papel | O que pode fazer |
| --- | --- |
| `APPROVER` | Decidir identidades das quais é proprietário |
| `CISO` | Decidir qualquer identidade; **obrigatório para qualquer ação (Manter, Reduzir ou Revogar) sobre acesso privilegiado** |
| `ADMIN` | Decidir qualquer identidade e atuar como contingência |
| `IAM_ANALYST` | Aplicar a triagem de baixo risco; não decide acesso privilegiado |
| `AUDITOR` | Consultar, verificar e exportar; não decide |
| `SPONSOR` | Consultar o estado; não decide recertificação |

Um `APPROVER` que tenta decidir uma identidade de outro proprietário recebe `NOT_OWNER`. A regra vale mesmo que ele tenha visto a identidade na fila.

## As três decisões

| Decisão | Status | Permissão | TTL | Observação |
| --- | --- | --- | --- | --- |
| **Manter** | `Ativo` | Mantida | Hoje + 90 dias | Qualquer ação sobre acesso privilegiado exige `CISO` ou `ADMIN` |
| **Reduzir** | `Ativo` | Versão reduzida | Hoje + 90 dias | Qualquer ação sobre acesso privilegiado exige `CISO` ou `ADMIN` |
| **Revogar** | `Revogado` | Mantida para histórico | Encerrado hoje | Qualquer ação sobre acesso privilegiado exige `CISO` ou `ADMIN` |

Toda decisão exige:

- **justificativa** com pelo menos 10 caracteres;
- **evidência** com pelo menos 3 caracteres (ticket, log, contrato ou referência);
- **prazo** textual, entre 2 e 120 caracteres. O campo é informativo; o TTL efetivo é calculado pelo backend.

### Como a redução funciona

A redução usa regras textuais simples sobre a permissão atual:

| Permissão original | Permissão reduzida |
| --- | --- |
| `Admin Financeiro ...` | `Operador Financeiro (somente leitura)` |
| Outra permissão com `admin` | `Operador (sem privilégios administrativos)` |
| Permissão com `leitura/escrita` ou `escrita` | `Leitura restrita` |
| Qualquer outra | `<permissão> (escopo reduzido)` |

É uma demonstração de menor privilégio, não um mapeamento completo de entitlements. A fase 2 deve integrar o catálogo real de permissões do ERP, Entra ID e PAM.

## Triagem supervisionada de baixo risco

A triagem automática é uma exceção controlada, não uma decisão autônoma geral. Ela:

- só pode ser executada por `ADMIN` ou `IAM_ANALYST`;
- considera apenas identidades da campanha com `risk = 'Baixo'` e `decision = 'Pendente'`;
- grava a recomendação do agente como decisão, com justificativa `[Auto-Triagem IA] ...`;
- usa a evidência `XAI-AUTO-<ID>`;
- registra o ator **“Agente IA (Supervisionado)”** e o evento `XAI_TRIAGE`;
- **não altera status, permissão ou TTL**. A mudança operacional continua dependendo das decisões formais e dos jobs.

Na seed, a candidata natural é **ID-005 (Juliana Ribeiro)**, com risco baixo e recomendação de manter.

<div class="callout callout-warning">
<p><strong>Não confunda triagem com execução.</strong> A triagem registra a decisão e a evidência do agente. Se a recomendação for reduzir ou revogar, o efeito operacional não é aplicado por essa rota; ele precisa passar pelo fluxo de decisão ou por um job.</p>
</div>

## SLA: D+5 e D+7

O SLA da campanha tem dois marcos:

- **D+5 (09/12/2026)** — marco de cobrança e alerta para o gestor. No MVP, não existe um job específico de D+5; a cobrança é operacional e visível na interface.
- **D+7 (11/12/2026)** — marco de escalonamento. Depois do fim do dia D+7, a execução das 06:30 (America/Sao_Paulo) suspende identidades da campanha que continuam `Pendente` e `Ativo`, e audita `SLA_ESCALATION_SCHEDULED`.

A suspensão é preventiva: o acesso é bloqueado, mas a identidade não é apagada. O proprietário e o CISO ainda podem decidir depois.

### Simulação de SLA

Para demonstrar o efeito antes da data, a rota `POST /api/sla/simulate`:

- seleciona todas as identidades com decisão `Pendente` e status diferente de `Revogado`;
- marca como `Suspenso` as que estão `Ativo`;
- grava `SLA_ESCALATION` com a justificativa de aprovação atrasada;
- retorna a quantidade e os nomes afetados.

A simulação é mais abrangente que o job real: ela não se limita à campanha nem verifica a data. Use-a como demonstração, não como auditoria do prazo.

### O que acontece depois da suspensão

1. O acesso fica bloqueado para uso.
2. A identidade continua na campanha com decisão `Pendente`.
3. O proprietário pode manter, reduzir ou revogar.
4. A decisão é auditada com justificativa e evidência.
5. Qualquer decisão sobre acesso privilegiado exige `CISO` ou `ADMIN`.

## Acessos órfãos

Um acesso é **órfão** quando a conta continua ativa, mas a condição que justificava o acesso deixou de existir. O MVP considera órfã toda identidade com status `Ativo` e pelo menos uma destas condições:

- contrato com status `Encerrado`;
- contrato com data de término anterior a hoje;
- último login anterior a 30 dias.

A varredura está disponível em:

- `GET /api/orphans/scan` — consulta sem gravar evento;
- `POST /api/orphans/scan` — consulta e grava `ORPHAN_SCAN`;
- job diário das 06:15 — grava `ORPHAN_SCAN_SCHEDULED`.

<div class="callout callout-info">
<p><strong>A varredura não revoga sozinha.</strong> Ela identifica e audita. A suspensão automática do MVP vem do job de TTL e do job de SLA D+7; a revogação é uma decisão humana ou um evento de ciclo de vida.</p>
</div>

### Órfãos na seed

| Identidade | Motivo | Recomendação |
| --- | --- | --- |
| ID-003 Marcos Vinicius | Contrato `CT-2026-003` encerrado; conta ainda ativa | Revogar, risco crítico |
| ID-007 Thiago Nogueira | Contrato `CT-2026-007` encerrado; projeto de auditoria concluído | Revogar, risco crítico |
| ID-006 Bruno Santana | Inatividade de 47 dias | Revogar, risco alto |

A ID-006 é órfã por inatividade, não por contrato. A distinção importa: o tratamento pode ser uma conversa com o fornecedor antes da revogação.

## Indicadores da campanha

A Visão Geral e a aba de Campanha usam os dados persistidos para mostrar:

- total de identidades na campanha;
- quantas estão pendentes, mantidas, reduzidas ou revogadas;
- distribuição por risco (`Baixo`, `Médio`, `Alto`, `Crítico`);
- quantas são privilegiadas;
- quantas são NHI;
- órfãos ativos;
- decisões dentro e fora do prazo.

## Evidências para auditoria

| Critério | Evidência |
| --- | --- |
| Campanha | `campaigns` com `CAMP-Q4-2026`, datas e status |
| Recomendação explicável | `ai_recommendation`, `ai_reason`, política `2026.12-v1` |
| Decisão humana | `decision`, `decision_by`, `decision_at`, justificativa e evidência |
| SLA | `SLA_ESCALATION` / `SLA_ESCALATION_SCHEDULED` |
| Órfãos | `ORPHAN_SCAN` / `ORPHAN_SCAN_SCHEDULED` com IDs |
| Triagem | `XAI_TRIAGE` com ator supervisionado |
| Trilha | `audit_log` com hash chain |

## Checklist da recertificação

- [ ] A identidade pertence à campanha correta.
- [ ] O proprietário confere contrato, uso e justificativa.
- [ ] A recomendação do agente foi lida, mas não copiada sem análise.
- [ ] A decisão tem justificativa e evidência reais.
- [ ] Acesso privilegiado (qualquer decisão: Manter, Reduzir ou Revogar) tem aprovação do CISO.
- [ ] O TTL foi renovado ou encerrado conforme a decisão.
- [ ] O evento aparece na auditoria com o autor correto.
- [ ] Órfãos e pendências de SLA foram tratados ou escalados.

## Próximas leituras

- [Agente XAI](xai.md)
- [Auditoria e evidências](auditoria.md)
- [Recertificação e exceções](../guias/recertificacao-excecoes.md)
- [API REST](../referencia/api.md)
