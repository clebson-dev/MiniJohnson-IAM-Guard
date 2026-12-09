# Auditoria e evidências

A auditoria do MiniJohnson IAM Guard foi desenhada para responder a quatro perguntas:

1. **Quem** fez a ação?
2. **O quê** foi feito, em qual identidade e com qual justificativa?
3. **Quando** aconteceu?
4. **Como provar** que o registro não foi alterado depois?

A resposta é uma trilha **append-only** com encadeamento de hashes SHA-256. Cada evento contém o hash do evento anterior, formando uma corrente verificável do primeiro ao último registro.

## Modelo da trilha

A tabela `audit_log` guarda:

| Campo | Conteúdo |
| --- | --- |
| `id` | Sequência crescente |
| `event_time` | Data e hora do evento (`timestamptz`) |
| `event_type` | Tipo técnico, como `REQUEST_CREATED` |
| `identity_id` / `identity_label` | Identidade afetada e rótulo legível |
| `actor_id` / `actor_label` | Usuário ou sistema que agiu |
| `action` | Descrição da ação |
| `justification` | Motivo declarado |
| `evidence` | Ticket, log, contrato ou referência |
| `payload` | Dados estruturados do evento (JSONB) |
| `prev_hash` | Hash do evento anterior |
| `hash` | Hash deste evento |

A tabela tem um trigger que rejeita `UPDATE` e `DELETE`. O acesso à aplicação é somente inserção e leitura; a correção de um erro deve ser feita por um novo evento, nunca por alteração do passado.

```sql
CREATE TRIGGER audit_log_no_update
  BEFORE UPDATE OR DELETE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION audit_log_append_only();
```

## Como o hash é calculado

Cada evento é serializado de forma canônica, com chaves ordenadas, e o hash cobre o conteúdo e o hash anterior:

```text
hash = SHA-256(stableStringify({
  eventTime, eventType, identityId, identityLabel, actorId, actorLabel,
  action, justification, evidence, payload, prevHash
}))
```

O primeiro evento usa `prevHash = "GENESIS"`. A inserção usa `pg_advisory_xact_lock` para serializar a cadeia e evitar que duas transações leiam o mesmo “último hash”.

Isso significa que:

- alterar qualquer campo de um evento quebra o hash dele;
- remover um evento quebra o encadeamento do próximo;
- inserir um evento no meio quebra a sequência;
- a verificação recalcula a cadeia inteira e aponta o primeiro registro divergente.

## Verificação de integridade

`GET /api/audit/verify` recalcula todos os eventos e retorna:

```json
{
  "valid": true,
  "checked": 5,
  "total": 5,
  "brokenAt": null,
  "head": "4f0c...e9a1"
}
```

- `valid` — a cadeia está íntegra;
- `checked` — quantos registros foram verificados;
- `total` — total de registros;
- `brokenAt` — ID do primeiro registro divergente, ou `null`;
- `head` — hash do último registro.

A própria verificação gera um evento `AUDIT_VERIFIED`, com o resultado. Se a gravação desse evento falhar, a resposta da verificação não é bloqueada; o erro é registrado no log da aplicação.

<div class="callout callout-warning">
<p><strong>Integridade não é o mesmo que custódia.</strong> A hash chain prova que a trilha local não foi alterada sem detectação. Ela não impede que um administrador com acesso ao banco desative o trigger, e não prova que o banco não foi substituído por outro. WORM externo, timestamp autoritativo e SIEM ficam para a fase 2.</p>
</div>

## Eventos principais

| Categoria | Eventos |
| --- | --- |
| Autenticação | `AUTH_LOGIN`, `AUTH_LOGOUT` |
| Solicitações | `REQUEST_CREATED`, `APPROVAL_STAGE`, `REQUEST_APPROVED`, `REQUEST_REJECTED` |
| Provisionamento | `IDENTITY_PROVISIONED` |
| Ciclo de vida | `LIFECYCLE_EVENT`, `TTL_EXPIRED` |
| ABAC | `ABAC_EVALUATION` |
| Recertificação | `RECERTIFICATION_DECISION`, `XAI_TRIAGE` |
| Auditoria | `ORPHAN_SCAN`, `ORPHAN_SCAN_SCHEDULED`, `SLA_ESCALATION`, `SLA_ESCALATION_SCHEDULED`, `AUDIT_VERIFIED` |
| Integrações | `PAM_SESSION`, `CAMPAIGN_STARTED` |

Cada evento tem um `payload` próprio. Exemplos:

- `REQUEST_CREATED` — `requestId`, `privileged`, `contractEndDate`, conector e modo dry-run;
- `IDENTITY_PROVISIONED` — `requestId`, `validUntil`, conectores e modo;
- `RECERTIFICATION_DECISION` — ação, permissão anterior, nova permissão, status e TTL;
- `SLA_ESCALATION` — IDs pendentes, quantidade e conector;
- `ABAC_EVALUATION` — atributos, resultado e política.

## Exportação CSV

`GET /api/audit/export.csv` exporta **todos** os eventos, em ordem crescente, com BOM UTF-8 para abrir corretamente no Excel. As colunas são:

`ID`, `DataHoraUTC`, `Evento`, `Identidade`, `Acao`, `Ator`, `Justificativa`, `Evidencia`, `HashAnterior`, `Hash`.

O CSV é a evidência portátil para a banca, auditoria interna ou armazenamento externo. Ele não substitui o banco, mas permite provar a trilha mesmo fora do ambiente.

## O que fica visível na interface

- A aba **Auditoria & Exceções** carrega os 400 eventos mais recentes.
- A API `GET /api/audit?limit=N` aceita até 2.000 eventos.
- A exportação CSV traz a trilha completa.
- A verificação de integridade mostra o resultado e o “head” da cadeia.
- A varredura de órfãos e a simulação de SLA geram eventos visíveis.

## Quem pode acessar

| Operação | Papéis |
| --- | --- |
| Consultar a trilha | Todos os autenticados |
| Verificar a hash chain | Todos os autenticados |
| Exportar CSV | Todos os autenticados |
| Varrer órfãos | `ADMIN`, `AUDITOR`, `CISO` |
| Simular SLA | `ADMIN`, `AUDITOR`, `CISO` |

O auditor pode consultar, verificar e exportar, mas não aprovar, recertificar ou alterar o estado. Essa separação é intencional.

## Evidências por critério da banca

| Critério | Onde provar |
| --- | --- |
| 3 tipos de terceiros | `vendors.type` e a matriz terceiro × sistema |
| 7 identidades (6 humanas + 1 NHI) | `identities`, com `is_nhi` |
| Ciclo de 6 etapas | Eventos de solicitação, aprovação, provisionamento, uso, recertificação e revogação |
| 4 atributos ABAC | `abac_evaluations.attributes` |
| TTL | `valid_until`, eventos `TTL_EXPIRED` e decisões |
| Campanha | `campaigns` e `RECERTIFICATION_DECISION` |
| SLA D+5/D+7 | `SLA_ESCALATION` e `SLA_ESCALATION_SCHEDULED` |
| Órfãos | `ORPHAN_SCAN` e a lista de identidades ativas com contrato vencido |
| Auditoria | `audit_log` com hash chain e CSV |
| Decisão humana | `decision_by`, justificativa, evidência e evento correspondente |

## Boas práticas operacionais

1. **Exporte antes de mudanças grandes.** O CSV é uma cópia portátil da trilha.
2. **Verifique depois de restaurar um backup.** Restaurações podem alterar a ordem ou o conteúdo.
3. **Guarde o CSV fora do host da aplicação.** O backup local não protege contra perda do host.
4. **Não edite o banco.** Correções devem ser novos eventos.
5. **Monitore falhas de verificação.** Uma divergência é um incidente de integridade.
6. **Teste a restauração.** Backup que nunca foi restaurado não é evidência de recuperação.

## Limitações

- A trilha é append-only **no banco**, não em mídia WORM externa.
- Não há timestamp autoritativo de terceiro.
- Não há envio contínuo para SIEM.
- O backup é local, com retenção de 14 dias; cópia off-site é fase 2.
- O CSV não é assinado digitalmente.
- A auditoria cobre o que a aplicação registra; ações feitas diretamente no banco ou nos sistemas integrados não são capturadas nesta fase.

## Próximas leituras

- [Arquitetura e segurança](../operacao/arquitetura-seguranca.md)
- [Deploy e operação](../operacao/deploy-operacao.md)
- [Limitações e changelog](../apendices/limitacoes-changelog.md)
