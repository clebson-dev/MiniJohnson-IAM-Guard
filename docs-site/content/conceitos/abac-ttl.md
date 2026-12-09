# ABAC e TTL

O controle de acesso do MiniJohnson IAM Guard combina duas camadas:

- **RBAC** — o papel do usuário define quais operações ele pode executar.
- **ABAC** — atributos do acesso (contrato, MFA, TTL e PAM) definem se a sessão pode continuar ou qual o seu nível de restrição.

O RBAC responde “quem pode fazer o quê”. O ABAC responde “em que condições o acesso é permitido”. Um usuário com o papel correto ainda pode ser negado se o contrato terminou, o TTL venceu ou o MFA não foi validado.

## Os quatro atributos

| Atributo | Pergunta | Fonte no MVP |
| --- | --- | --- |
| `contractActive` | O contrato está vigente? | `contracts.status` e `contracts.ends_on` |
| `mfaValid` | A autenticação forte foi confirmada? | `identities.mfa` e sessão do usuário |
| `ttlValid` | A janela de validade está aberta? | `identities.valid_until` |
| `pamAccess` | A sessão privilegiada foi autorizada pelo PAM? | `identities.pam_jit` e metadados do PAM |

## Ordem de avaliação

A política é determinística e aplica os atributos nesta ordem:

```text
1. Contrato inativo OU TTL vencido  -> NEGADO
2. MFA inválido                     -> DESAFIO_MFA
3. PAM não autorizado               -> RESTRITO
4. Todos os anteriores válidos      -> PERMITIDO
```

A ordem importa. Contrato e TTL formam o **primeiro portão**: se qualquer um falhar, nem MFA nem PAM recuperam o acesso. MFA vem antes de PAM: uma sessão privilegiada sem autenticação forte não é liberada. PAM é o último atributo porque ele não bloqueia o acesso padrão — apenas impede operações privilegiadas.

| Cenário | Contrato | MFA | TTL | PAM | Decisão |
| --- | :---: | :---: | :---: | :---: | --- |
| Acesso completo | ✓ | ✓ | ✓ | ✓ | `PERMITIDO` |
| Sessão padrão, sem privilégio | ✓ | ✓ | ✓ | — | `RESTRITO` |
| MFA não confirmado | ✓ | — | ✓ | ✓ | `DESAFIO_MFA` |
| Contrato encerrado | — | ✓ | ✓ | ✓ | `NEGADO` |
| TTL vencido | ✓ | ✓ | — | ✓ | `NEGADO` |
| Contrato encerrado e MFA inválido | — | — | ✓ | ✓ | `NEGADO` |
| Tudo inválido | — | — | — | — | `NEGADO` |

<div class="callout callout-warning">
<p><strong>PAM não é MFA.</strong> O atributo <code>pamAccess</code> representa a autorização da sessão privilegiada no PAM. Ele não substitui autenticação forte. Se o MFA falhar, a decisão é <code>DESAFIO_MFA</code> mesmo com PAM autorizado.</p>
</div>

## O que cada decisão significa

| Decisão | Tom | Interpretação |
| --- | --- | --- |
| `NEGADO` | Vermelho | O acesso deve ser bloqueado; o motivo é contrato encerrado ou TTL expirado. |
| `DESAFIO_MFA` | Âmbar | O contrato e o TTL estão válidos, mas falta autenticação forte. |
| `RESTRITO` | Âmbar | O acesso padrão é permitido; operações administrativas exigem PAM. |
| `PERMITIDO` | Verde | Todos os atributos estão válidos, incluindo a sessão privilegiada. |

## Como avaliar pela API

```http
POST /api/abac/evaluate
Content-Type: application/json
Cookie: mj_sid=<sessão>
```

```json
{
  "contractActive": true,
  "mfaValid": true,
  "ttlValid": true,
  "pamAccess": false,
  "identityId": "ID-004"
}
```

Resposta:

```json
{
  "tone": "amber",
  "decision": "RESTRITO",
  "title": "ACESSO RESTRITO (SEM PRIVILÉGIO):",
  "message": "Permitido apenas em nível padrão (Jira/QA). Operações administrativas bloqueadas fora do BeyondTrust PAM."
}
```

O campo `identityId` é opcional. Quando informado, a avaliação é associada à identidade; quando omitido, o evento aparece como “Simulador ABAC”.

Toda avaliação é persistida em `abac_evaluations` e auditada como `ABAC_EVALUATION`, inclusive as negadas. O payload registra os quatro atributos, o resultado e a política `ABAC-2026.12`.

## Onde o ABAC atua no MVP

O motor é executado no servidor, não no navegador. No MVP, ele aparece em três lugares:

1. **Simulador da aba Ciclo de Vida & ABAC** — avalia os quatro atributos e mostra a decisão.
2. **Provisionamento** — o contrato e o TTL são aplicados, e a identidade nasce com os atributos e a recomendação do agente.
3. **Ciclo de vida e jobs** — contrato, TTL, inatividade e SLA alteram o estado e alimentam as avaliações seguintes.

<div class="callout callout-info">
<p><strong>Escopo honesto.</strong> O ABAC do MVP é uma política de avaliação e evidência, não um <em>policy enforcement point</em> em cada endpoint. A autorização das rotas usa sessão, RBAC, SoD e validações de negócio. O ABAC é aplicado no provisionamento, no simulador e nos eventos de ciclo de vida. A integração com um PEP externo é fase 2.</p>
</div>

## TTL: a validade do acesso

TTL é o tempo máximo que um acesso pode existir sem nova decisão. No MVP:

- o provisionamento aplica **90 dias ou o fim do contrato, o que vier primeiro**;
- a decisão **Manter** ou **Reduzir** renova o TTL por 90 dias;
- a decisão **Revogar** encerra o TTL no dia;
- o evento **fim de contrato** encerra o TTL no dia;
- o job diário de TTL suspende identidades vencidas.

### Cálculo no provisionamento

```text
validade_pelo_contrato = contract_end_date
validade_maxima        = hoje + 90 dias
valid_until            = menor(validade_pelo_contrato, validade_maxima)
```

O TTL não substitui o contrato. Uma renovação humana de 90 dias pode ultrapassar o fim do contrato; nesse caso, o contrato continua sendo uma condição separada e a identidade pode ser classificada como órfã. A decisão de manter não “ressuscita” um contrato encerrado.

### O que acontece quando o TTL vence

O job das 06:00 (America/Sao_Paulo) executa:

```sql
UPDATE identities
   SET status = 'Suspenso'
 WHERE status = 'Ativo'
   AND valid_until IS NOT NULL
   AND valid_until < current_date;
```

O evento `TTL_EXPIRED` é gravado com a quantidade de identidades afetadas. A identidade não é apagada; ela fica suspensa e disponível para decisão.

O simulador ABAC também considera `ttlValid=false` como `NEGADO`, mesmo que o job ainda não tenha rodado. A data é comparada considerando o fim do dia no fuso de São Paulo.

## Exemplos práticos

### Consultor com contrato ativo e PAM

Contrato até 2027, MFA validado, TTL até 2027 e sessão PAM autorizada. Resultado: `PERMITIDO`. A sessão pode executar operações privilegiadas, com gravação simulada.

### Analista de service desk sem PAM

Contrato ativo, MFA válido e TTL vigente, mas sem PAM. Resultado: `RESTRITO`. Ele continua atendendo N1/N2 no Jira, mas não executa operações administrativas.

### Contrato encerrado

O contrato terminou ontem. Mesmo com MFA e PAM, o resultado é `NEGADO`. O evento de fim de contrato deve suspender a conta e recomendar revogação.

### NHI sem MFA

A NHI `ID-004` não tem MFA interativo. No modelo, uma NHI não é autenticada por TOTP; o controle equivalente é rotação de chave e escopo mínimo. O XAI trata o caso como redução de escopo. Não use o simulador para “aprovar” uma NHI apenas marcando MFA: a decisão precisa refletir o controle real.

## Erros comuns

| Suposição | Realidade |
| --- | --- |
| “Tenho papel ADMIN, então o ABAC libera.” | O RBAC autoriza a operação, mas o ABAC pode negar por contrato ou TTL. |
| “MFA válido compensa contrato encerrado.” | Não. Contrato e TTL são o primeiro portão. |
| “PAM autorizado dispensa MFA.” | Não. MFA vem antes de PAM. |
| “Renovei o TTL, então o contrato está renovado.” | São condições diferentes; o contrato continua valendo. |
| “A avaliação é só visual.” | Ela é executada e persistida no servidor, com auditoria. |
| “O job de TTL revoga a identidade.” | Ele suspende; a revogação é uma decisão ou um evento de ciclo de vida. |

## Próximas leituras

- [Ciclo de vida](ciclo-vida.md)
- [Campanha, SLA e órfãos](campanha-sla.md)
- [API REST](../referencia/api.md)
- [Dados e status](../referencia/dados-status.md)
