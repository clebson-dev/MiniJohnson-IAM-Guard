# Recertificação e exceções

Este guia cobre a operação da campanha: revisar a fila, decidir com evidência, aplicar a triagem de baixo risco, tratar órfãos, simular o SLA e exportar a trilha. Ele foi escrito para quem vai operar a plataforma na banca e para quem precisa reproduzir o fluxo depois.

## Antes de decidir

Confira:

- a identidade pertence à campanha `CAMP-Q4-2026`;
- o contrato está vigente e a data de término faz sentido;
- o último login e a permissão atual são compatíveis com a função;
- a recomendação do agente foi lida;
- você é o proprietário da identidade ou tem papel `CISO`/`ADMIN`;
- existe uma evidência real para a decisão.

## A fila da campanha

A aba **Campanha de Recertificação** mostra:

- identidades com decisão `Pendente`;
- risco, recomendação e motivo do agente;
- contrato, sistema, permissão e proprietário;
- histórico de aprovações de solicitações;
- ações disponíveis para o seu papel.

Filtros e ordenação são locais; não alteram o estado no servidor.

## Decidir

1. Abra a identidade.
2. Leia a recomendação e o motivo.
3. Compare com o contrato e o uso.
4. Escolha **Manter**, **Reduzir** ou **Revogar**.
5. Informe o prazo, a justificativa e a evidência.
6. Confirme.

### Campos da decisão

| Campo | Regra | Observação |
| --- | --- | --- |
| Ação | `Manter`, `Reduzir` ou `Revogar` | — |
| Prazo | 2 a 120 caracteres | Texto informativo; o TTL efetivo é calculado pelo backend |
| Justificativa | 10 a 2.000 caracteres | Explique o porquê, não repita a recomendação |
| Evidência | 3 a 300 caracteres | Ticket, log, contrato ou referência verificável |

### Efeitos

| Ação | Status | Permissão | TTL |
| --- | --- | --- | --- |
| Manter | `Ativo` | Mantida | Hoje + 90 dias |
| Reduzir | `Ativo` | Reduzida | Hoje + 90 dias |
| Revogar | `Revogado` | Mantida no histórico | Hoje |

A decisão é gravada em `identities` e auditada como `RECERTIFICATION_DECISION`, com permissão anterior, nova permissão, status e TTL.

## Regras por papel

| Papel | Pode decidir? | Restrições |
| --- | --- | --- |
| `APPROVER` | Sim, nas suas identidades | Só é dono; qualquer decisão sobre privilégio exige CISO |
| `CISO` | Sim, em qualquer identidade | Obrigatório para qualquer decisão sobre privilégio |
| `ADMIN` | Sim, em qualquer identidade | Contingência operacional |
| `IAM_ANALYST` | Não na decisão formal | Pode aplicar triagem de baixo risco |
| `AUDITOR` | Não | Consulta, verifica e exporta |
| `SPONSOR` | Não | Consulta o estado |

## Exemplos de decisão

### ID-002 — reduzir excesso de privilégio

**Contexto:** Camila Duarte tem `Admin Financeiro + QA` no ERP, mas o uso observado é de QA. A recomendação é `Reduzir`, risco alto.

**Decisão:** `Admin Financeiro + QA` é uma permissão privilegiada, então qualquer decisão exige `CISO` ou `ADMIN`. Mariana Costa (proprietária) abre a identidade e fornece o contexto, mas a decisão **Reduzir** é registrada por Carlos Silva (CISO), com evidência do ticket de revisão e justificativa de menor privilégio.

**Resultado:**

- status `Ativo`;
- permissão `Operador Financeiro (somente leitura)`;
- permissão anterior preservada em `previous_permission`;
- TTL renovado por 90 dias;
- evento `RECERTIFICATION_DECISION` com `action: "Reduzir"`.

### ID-003 — revogar acesso órfão

**Contexto:** Marcos Vinicius tem contrato encerrado, mas a conta continua ativa. A recomendação é `Revogar`, risco crítico.

**Decisão:** Roberto Almeida (proprietário) escolhe **Revogar**, com evidência do encerramento do contrato.

**Resultado:**

- status `Revogado`;
- TTL encerrado hoje;
- permissão mantida para histórico;
- novas decisões retornam `ALREADY_REVOKED`.

### ID-004 — reduzir escopo de NHI

**Contexto:** `svc-iot-telemetry-sp` tem chave de API com leitura/escrita ampla e rotação pendente. A recomendação é `Reduzir`, risco médio.

**Decisão:** Roberto Almeida escolhe **Reduzir**, com evidência da revisão de escopo e do plano de rotação.

**Resultado:**

- status `Ativo`;
- permissão `Leitura restrita`;
- TTL renovado por 90 dias;
- a rotação real da chave continua sendo uma ação de fase 2 (o PAM está em dry-run).

### ID-001 — manter acesso privilegiado

**Contexto:** Lucas Ferreira tem `Admin Temporário DB (JIT)`, contrato vigente e uso recente. A recomendação é `Manter`.

**Decisão:** como a permissão é privilegiada, **qualquer decisão** (Manter, Reduzir ou Revogar) exige `CISO` ou `ADMIN`. Mariana (proprietária) pode decidir sobre identidades não privilegiadas, mas para esta identidade o CISO deve registrar a decisão com justificativa e evidência da sessão PAM.

**Resultado:**

- status `Ativo`;
- permissão mantida;
- TTL renovado por 90 dias;
- decisão auditada com dupla responsabilidade.

## Triagem de baixo risco

A triagem é uma ferramenta de eficiência, não uma autorização geral.

1. Entre como `ADMIN` ou `IAM_ANALYST`.
2. Abra a campanha.
3. Clique em **Triagem de baixo risco**.
4. Confirme a ação.

O backend seleciona identidades da campanha com:

- `decision = 'Pendente'`;
- `risk = 'Baixo'`.

Para cada uma:

- grava a recomendação do agente como decisão;
- usa a justificativa `[Auto-Triagem IA] <motivo>`;
- usa a evidência `XAI-AUTO-<ID>`;
- registra o ator “Agente IA (Supervisionado)”;
- grava `XAI_TRIAGE` com a política e o modo `supervised`.

A triagem **não altera** status, permissão ou TTL. Ela apenas registra a decisão e a evidência. O efeito operacional precisa passar pelo fluxo formal ou por um job.

Na seed, a candidata é **ID-005 (Juliana Ribeiro)**.

## Tratar órfãos

### Consultar

`GET /api/orphans/scan` retorna as identidades ativas com:

- contrato encerrado;
- contrato vencido;
- último login acima de 30 dias.

A consulta não grava evento.

### Registrar a varredura

`POST /api/orphans/scan` faz a mesma consulta e grava `ORPHAN_SCAN`, com a lista de IDs e a contagem. A varredura não suspende nem revoga.

### Decidir sobre o órfão

1. Confirme o motivo (contrato ou inatividade).
2. Fale com o proprietário e, se necessário, com o fornecedor.
3. Registre a decisão na campanha.
4. Se o contrato acabou, use também o evento de fim de contrato para encerrar o vínculo.
5. Exporte a evidência.

## Simular o SLA

A aba de Auditoria permite simular o escalonamento D+7. A rota:

- seleciona todas as identidades com decisão `Pendente` e status diferente de `Revogado`;
- suspende as que estão `Ativo`;
- audita `SLA_ESCALATION`;
- retorna quantidade e nomes.

A simulação é útil para demonstrar o efeito, mas é mais abrangente que o job agendado: ela não se limita à campanha nem verifica a data. Use com consciência de que o estado é alterado de verdade.

## Exportar evidências

1. Abra **Auditoria & Exceções**.
2. Clique em **Exportar CSV**.
3. Guarde o arquivo com a data.
4. Verifique a hash chain antes e depois de mudanças relevantes.

O CSV inclui todos os eventos, não apenas os 400 exibidos na tela.

## Erros comuns

| Código | Causa | Solução |
| --- | --- | --- |
| `NOT_OWNER` | `APPROVER` não é dono da identidade | Use o proprietário correto |
| `CISO_REQUIRED` | Tentou decidir sobre acesso privilegiado sem CISO/ADMIN | Solicite a decisão do CISO para qualquer ação em privilégio |
| `ALREADY_REVOKED` | A identidade já foi revogada | Não há nova decisão |
| `VALIDATION` | Justificativa, evidência ou prazo inválidos | Corrija os campos |
| `NOT_FOUND` | Identidade inexistente | Atualize a página |

## Checklist

- [ ] A identidade é da campanha correta.
- [ ] O contrato e o uso foram conferidos.
- [ ] A recomendação foi lida e contextualizada.
- [ ] A decisão tem justificativa e evidência reais.
- [ ] Acesso privilegiado (qualquer decisão: Manter, Reduzir ou Revogar) tem CISO.
- [ ] A triagem foi usada apenas para baixo risco.
- [ ] Órfãos foram tratados ou escalados.
- [ ] O SLA foi simulado apenas quando necessário.
- [ ] A hash chain foi verificada.
- [ ] O CSV foi exportado e guardado.

## Próximas leituras

- [Campanha, SLA e órfãos](../conceitos/campanha-sla.md)
- [Agente XAI](../conceitos/xai.md)
- [Auditoria e evidências](../conceitos/auditoria.md)
- [API REST](../referencia/api.md)
