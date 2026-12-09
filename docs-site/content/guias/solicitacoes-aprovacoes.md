# Solicitações e aprovações

Este guia cobre o caminho completo de uma solicitação de acesso: criação, aprovação do proprietário, aprovação do CISO para acesso privilegiado, rejeição e provisionamento. O fluxo é o mesmo na interface e na API; a diferença é o canal.

## Antes de começar

Confirme:

- o **fornecedor** e o **sistema** existem no inventário;
- a **data de término do contrato** está no futuro;
- o **proprietário interno** é quem responde pela necessidade de negócio;
- você não é o proprietário da própria solicitação;
- a permissão pedida é a mínima necessária.

Quem pode criar: `ADMIN`, `SPONSOR` e `IAM_ANALYST`. Quem aprova: o proprietário (`APPROVER`), `ADMIN` como contingência e `CISO` na etapa privilegiada.

## Criar uma solicitação

1. Entre na plataforma com MFA.
2. Clique em **Nova Solicitação (Jira)** no cabeçalho.
3. Preencha os campos.
4. Revise a indicação de acesso privilegiado.
5. Envie.

### Campos e validações

| Campo | Regra | Erro se falhar |
| --- | --- | --- |
| Nome da identidade | 3 a 160 caracteres | `VALIDATION` |
| Fornecedor | UUID existente | `INVALID_REFERENCE` |
| Sistema | UUID existente | `INVALID_REFERENCE` |
| Permissão | 3 a 200 caracteres | `VALIDATION` |
| Justificativa | 10 a 2.000 caracteres | `VALIDATION` |
| Fim do contrato | Data `AAAA-MM-DD` futura | `CONTRACT_END` |
| Proprietário | Usuário ativo, diferente do solicitante | `SOD_VIOLATION` / `INVALID_REFERENCE` |
| Privilegiado | Booleano opcional; também detectado pela permissão | — |

O ticket é gerado automaticamente no padrão `JIRA-5xxx`, e a solicitação nasce com status `Pendente`.

### Como o privilégio é detectado

A solicitação é privilegiada se:

- a caixa “acesso privilegiado” estiver marcada; **ou**
- a permissão contiver `admin`, `root`, `global`, `privilegiad` ou `superuser` (sem diferenciar maiúsculas e minúsculas).

A detecção textual é uma salvaguarda, não um catálogo de entitlements. Se a permissão for ambígua, marque a caixa manualmente.

## Aprovar como proprietário

1. Abra **Campanha de Recertificação**.
2. Localize a solicitação na fila de aprovações.
3. Confira fornecedor, sistema, permissão, justificativa, contrato e solicitante.
4. Clique em **Aprovar**.
5. Registre a justificativa (mínimo de 5 caracteres).

O backend verifica:

- a solicitação existe e não está concluída;
- o aprovador não é o solicitante;
- a etapa pendente é a do proprietário;
- o aprovador é o proprietário ou um `ADMIN`.

Se a solicitação for privilegiada, após a aprovação do proprietário a interface mostra **“Aguardando CISO”**. O status do registro continua `Pendente`; a etapa é inferida pelo histórico de aprovações.

## Aprovar como CISO

1. Confirme que a etapa do proprietário já foi registrada.
2. Revise o contexto e a justificativa.
3. Clique em **Aprovar (CISO)**.
4. Registre a justificativa.

Somente `CISO` ou `ADMIN` podem registrar essa etapa. Um `APPROVER` que tenta aprovar a etapa CISO recebe `CISO_REQUIRED`.

Quando a última aprovação exigida é registrada, o provisionamento acontece na mesma transação. A resposta inclui `fullyApproved: true`, o `identityId` criado e a solicitação atualizada como `Provisionada`.

## Rejeitar

A rejeição encerra a solicitação sem provisionar:

1. Localize a solicitação.
2. Clique em **Rejeitar**.
3. Informe o motivo (mínimo de 5 caracteres).

Regras:

- na etapa do proprietário, somente o proprietário ou `ADMIN` rejeita;
- na etapa CISO, somente `CISO` ou `ADMIN` rejeita;
- o solicitante não pode rejeitar a própria solicitação;
- solicitações já concluídas retornam `REQUEST_CLOSED`.

A solicitação vai para `Rejeitada` e o evento `REQUEST_REJECTED` é auditado.

## O que o provisionamento cria

Quando a solicitação é totalmente aprovada:

| Artefato | Resultado |
| --- | --- |
| Contrato | `CT-<ticket>`, início hoje, fim informado na solicitação |
| Identidade | Próximo `ID-00N`, status `Ativo`, decisão `Pendente` |
| TTL | Menor valor entre fim do contrato e hoje + 90 dias |
| Permissão | A solicitada, com controles de menor privilégio |
| Campanha | `CAMP-Q4-2026` |
| Auditoria | `IDENTITY_PROVISIONED` com TTL, conectores e modo dry-run |
| Solicitação | `Provisionada` + vínculo com a identidade |

O provisionamento não chama Entra ID nem PAM de verdade. Ele registra a intenção, o contrato, o TTL e a evidência.

## Exemplo completo: acesso privilegiado

**Cenário:** `REQ-2026-002` — Priscila Nunes (DBA), TechNova, PAM, permissão `Admin Temporário DB (JIT)`, proprietária Mariana Costa, solicitante Clebson Johnson.

1. **Clebson (SPONSOR)** cria a solicitação. O sistema detecta `Admin` na permissão e marca `privileged=true`.
2. **Mariana (APPROVER e proprietária)** aprova a etapa `OWNER`. A solicitação continua `Pendente`, agora aguardando CISO.
3. **Carlos (CISO)** aprova a etapa `CISO`.
4. O sistema provisiona:
   - contrato `CT-JIRA-5121`;
   - próxima identidade livre (`ID-008` na seed);
   - TTL limitado ao fim do contrato ou a 90 dias;
   - status `Ativo`, decisão `Pendente`;
   - evento `IDENTITY_PROVISIONED`.
5. A solicitação vira `Provisionada` e aparece na campanha.

Se Mariana tentasse fazer a segunda aprovação, receberia `CISO_REQUIRED`. Se Clebson tentasse aprovar a própria solicitação, receberia `SOD_VIOLATION`.

**Regra de privilégio estendida (recertificação):** qualquer decisão sobre uma identidade com permissão privilegiada — Manter, Reduzir ou Revogar — exige o CISO ou o ADMIN. O proprietário sozinho não pode decidir sobre privilégio, nem mesmo para reduzir ou revogar.

## Acompanhar o estado

| Onde olhar | O que mostra |
| --- | --- |
| Lista de aprovações | Etapas `OWNER` e `CISO`, decisores, justificativas e datas |
| Status da solicitação | `Pendente`, `Provisionada` ou `Rejeitada` |
| Identidade provisionada | Status, TTL, dono, risco e recomendação |
| Auditoria | `REQUEST_CREATED`, `APPROVAL_STAGE`, `REQUEST_APPROVED`, `IDENTITY_PROVISIONED` |

## Erros comuns

| Código | Causa | Solução |
| --- | --- | --- |
| `SOD_VIOLATION` | Solicitante tentou aprovar ou rejeitar a própria solicitação | Peça a outro aprovador |
| `NOT_OWNER` | `APPROVER` não é o proprietário da etapa | Use o proprietário correto |
| `CISO_REQUIRED` | Etapa privilegiada tentada por quem não é CISO/ADMIN | Solicite a aprovação do CISO |
| `ALREADY_APPROVED` | Todas as etapas já foram registradas | A solicitação já foi provisionada |
| `REQUEST_CLOSED` | Solicitação rejeitada ou já provisionada | Crie uma nova solicitação |
| `CONTRACT_END` | Data ausente, inválida ou passada | Informe uma data futura |
| `INVALID_REFERENCE` | Fornecedor, sistema ou proprietário inexistente | Atualize a página e selecione novamente |

## Checklist

- [ ] A permissão é a mínima necessária.
- [ ] O fim do contrato é real e está no futuro.
- [ ] O proprietário é quem responde pelo sistema.
- [ ] O solicitante não é o aprovador.
- [ ] O acesso privilegiado está marcado ou é detectável pela permissão.
- [ ] A justificativa explica a necessidade de negócio.
- [ ] A aprovação CISO foi registrada quando exigida.
- [ ] A identidade provisionada aparece com TTL e recomendação.

## Próximas leituras

- [Perfis e permissões](../comecando/perfis-permissoes.md)
- [Ciclo de vida](../conceitos/ciclo-vida.md)
- [Recertificação e exceções](recertificacao-excecoes.md)
- [API REST](../referencia/api.md)
