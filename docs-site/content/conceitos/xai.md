# Agente XAI

O MiniJohnson IAM Guard usa um **agente explicável determinístico** para recomendar o que fazer com cada identidade. Ele não é um LLM, não aprende com o histórico e não toma decisões sozinho. Aplica uma política versionada, com regras ordenadas, e devolve uma recomendação com o motivo em linguagem natural.

> **Princípio:** a IA recomenda; a decisão é humana e auditável.

## O que o agente é — e o que não é

| É | Não é |
| --- | --- |
| Motor de regras determinístico | Modelo generativo ou LLM |
| Política versionada (`2026.12-v1`) | Caixa-preta treinada com dados históricos |
| Explicação baseada nos atributos que dispararam a regra | Justificativa inventada ou probabilística |
| Recomendação sujeita a decisão humana | Ação automática irreversível |
| Executado no servidor | Cálculo no navegador |

A mesma entrada produz a mesma saída. Isso é intencional: o auditor e o operador precisam conseguir reproduzir a recomendação.

## Entradas usadas

O motor `assessIdentity` considera:

- status e data de término do contrato;
- dias desde o último login;
- permissão atual (para detectar privilégio);
- indicador de identidade não humana (`is_nhi`);
- presença de MFA válido.

A permissão é considerada privilegiada quando contém `admin`, `root`, `global`, `privilegiad` ou `superuser` (sem diferenciar maiúsculas e minúsculas).

## Regras, em ordem

A primeira regra que casa é aplicada. A ordem existe para que o risco mais grave prevaleça.

| # | Condição | Recomendação | Risco | Racional |
| --- | --- | --- | --- | --- |
| 1 | Contrato encerrado ou vencido | **Revogar** | Crítico | Acesso órfão: a base contratual acabou, mas a conta segue ativa |
| 2 | Inatividade superior a 30 dias | **Revogar** | Alto | Conta esquecida ou mudança de função no fornecedor |
| 3 | NHI com permissão privilegiada | **Reduzir** | Médio | Escopo amplo e rotação de credencial pendente |
| 4 | Privilegiada sem MFA | **Reduzir** | Alto | Falta autenticação forte para sustentar o privilégio |
| 5 | Privilegiada com MFA | **Reduzir** | Alto | Manter apenas o escopo mínimo comprovadamente usado |
| 6 | Último login há 7 dias ou menos | **Manter** | Baixo | Uso consistente com a função, MFA ativo e contrato vigente |
| 7 | Nenhuma das anteriores | **Manter** | Médio | Contrato vigente, mas frequência de uso merece revisão |

### Por que “privilegiada” sempre recomenda reduzir

A regra não afirma que todo acesso administrativo é indevido. Ela parte do princípio de menor privilégio: antes de renovar um acesso amplo, o proprietário deve demonstrar que o escopo é necessário. Se o uso real indica apenas uma parte da permissão, o caminho é reduzir.

É por isso que **ID-002 (Admin Financeiro + QA)** recebe `Reduzir`: o uso observado é de QA, não de administração financeira.

### Por que contrato vence inatividade

Se o contrato acabou, a revogação é imediata, mesmo que a conta tenha sido usada ontem. O contrato é a base legal e operacional do acesso; a inatividade é um sinal secundário.

## Exemplos da seed

| Identidade | Atributos relevantes | Recomendação | Motivo resumido |
| --- | --- | --- | --- |
| ID-001 Lucas | Contrato ativo, login há 2 dias, PAM | Manter | Uso consistente, MFA e sessões sem anomalia |
| ID-002 Camila | Admin no ERP, uso de QA | Reduzir | Excesso de privilégio |
| ID-003 Marcos | Contrato encerrado | Revogar | Órfão crítico |
| ID-004 NHI | Chave de API, escrita ampla, sem MFA | Reduzir | Rotação e escopo mínimo |
| ID-005 Juliana | Login recente, risco baixo | Manter | Uso diário compatível com N1 |
| ID-006 Bruno | 47 dias sem login | Revogar | Inatividade |
| ID-007 Thiago | Contrato encerrado, uso recente | Revogar | Órfão com acesso a logs |

<div class="callout callout-info">
<p><strong>Valores curados na seed.</strong> As recomendações iniciais foram definidas na carga de demonstração e não são recalculadas pelo motor. O motor determinístico é executado no provisionamento e nos eventos de ciclo de vida; uma reavaliação ao vivo pode divergir dos valores da seed. A decisão humana continua prevalecendo.</p>
</div>

<div class="callout callout-info">
<p><strong>A recomendação é um insumo, não um veredito.</strong> O proprietário pode manter uma identidade mesmo com recomendação de redução, desde que registre justificativa e evidência. O contrário também vale: pode revogar uma identidade recomendada para manter. A responsabilidade é humana.</p>
</div>

## Explicabilidade na prática

Cada recomendação carrega:

- `ai_recommendation` — `Manter`, `Reduzir` ou `Revogar`;
- `ai_reason` — texto com os atributos que dispararam a regra;
- versão da política — `2026.12-v1`;
- evento de auditoria com o payload da avaliação.

Exemplo de razão:

```text
Inatividade superior a 30 dias (47 dias sem login). Provável mudança de
função no fornecedor ou conta esquecida.
```

A explicação não é gerada por IA generativa: é montada pela regra que casou. Isso permite testar, versionar e reproduzir o resultado.

## Onde a recomendação aparece

| Momento | O que acontece |
| --- | --- |
| Seed | As sete identidades recebem recomendação e risco iniciais |
| Provisionamento | A nova identidade é avaliada e nasce com recomendação |
| Evento de ciclo de vida | A recomendação é atualizada conforme o evento |
| Campanha | A recomendação é exibida ao decisor |
| Triagem de baixo risco | A recomendação é gravada como decisão supervisionada |

O motor não é reexecutado em tempo real a cada carregamento de tela. A recomendação é persistida. Se os atributos mudarem, ela é atualizada pelos eventos ou por uma nova avaliação.

## Decisão humana e segregação

A recomendação não contorna as regras de governança:

- toda decisão exige justificativa e evidência;
- o solicitante não aprova a própria solicitação;
- o proprietário só decide suas identidades;
- qualquer decisão sobre acesso privilegiado exige CISO ou ADMIN;
- a triagem automática é limitada a baixo risco e é registrada como supervisionada;
- o agente não tem sessão de usuário nem papel RBAC.

## Limitações e riscos

1. **Heurística textual.** A detecção de privilégio depende de palavras na permissão. Um entitlement privilegiado com nome incomum pode não ser detectado.
2. **Sem telemetria real.** O último login e o uso vêm da seed ou de simulação. Em produção, seria necessário integrar ERP/RH, Entra ID e PAM.
3. **Sem aprendizado.** O agente não melhora com o histórico nem detecta anomalias estatísticas.
4. **Sem análise de fair bias.** Não há estudo de viés por fornecedor, nacionalidade ou tipo de contrato.
5. **Sem explicação contrafactual.** O texto explica a regra que casou, mas não simula “o que mudaria se o TTL fosse outro”.
6. **Política no código.** Alterar regras exige mudança de código, testes e nova versão. Não há editor de políticas na interface.

## Governança da política

Uma mudança de política deve seguir este ciclo:

1. descrever a regra e o risco que ela mitiga;
2. adicionar ou ajustar testes;
3. atualizar `XAI_POLICY_VERSION`;
4. revisar o impacto nas identidades existentes;
5. registrar a mudança no changelog;
6. comunicar os decisores.

A versão atual é **`2026.12-v1`**. A fase 2 pode evoluir para regras configuráveis, simulador de impacto e monitoração de qualidade das recomendações.

## Próximas leituras

- [Campanha, SLA e órfãos](campanha-sla.md)
- [Auditoria e evidências](auditoria.md)
- [Limitações e changelog](../apendices/limitacoes-changelog.md)
