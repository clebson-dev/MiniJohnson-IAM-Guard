# Perfis e permissões

A plataforma usa **RBAC** para definir quem pode executar cada operação e **segregação de funções (SoD)** para impedir conflitos de interesse. O RBAC não substitui o ABAC: mesmo com o papel correto, o acesso pode ser negado por contrato, TTL, MFA ou PAM.

## Papéis

| Código | Papel na interface | Responsabilidade principal |
| --- | --- | --- |
| `ADMIN` | Administrador da Plataforma | Operação, contingência e configuração |
| `SPONSOR` | Sponsor / Solicitante | Abrir solicitações de acesso |
| `APPROVER` | Gerente Aprovador | Aprovar como proprietário e recertificar suas identidades |
| `CISO` | CISO / Segurança da Informação | Aprovar acesso privilegiado, decidir e tratar exceções |
| `AUDITOR` | Auditor de Segurança | Varredura de órfãos, SLA, auditoria e exportação |
| `IAM_ANALYST` | Analista IAM / ABAC | Solicitações, triagem de baixo risco e eventos de ciclo |
| `THIRD_PARTY` | Terceiro | Reservado para evolução; não é usado na seed atual |

<div class="callout callout-info">
<p><strong>Por que existe ADMIN?</strong> O administrador garante continuidade operacional. Ele pode atuar como contingência nas etapas de aprovação, mas <strong>não pode aprovar a própria solicitação</strong>: a regra de SoD vale para todos os papéis.</p>
</div>

## Matriz de permissões

| Operação | ADMIN | SPONSOR | APPROVER | CISO | AUDITOR | IAM_ANALYST |
| --- | :---: | :---: | :---: | :---: | :---: | :---: |
| Ver painel, inventário e estado | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Criar solicitação | ✓ | ✓ | — | — | — | ✓ |
| Aprovar etapa do proprietário | ✓ | — | ✓¹ | — | — | — |
| Aprovar etapa CISO (privilegiado) | ✓ | — | — | ✓ | — | — |
| Rejeitar solicitação | ✓ | — | ✓¹ | ✓² | — | — |
| Recertificar identidade | ✓ | — | ✓¹ | ✓ | — | — |
| Decidir sobre acesso privilegiado (Manter, Reduzir ou Revogar) | ✓ | — | — | ✓ | — | — |
| Triagem XAI de baixo risco | ✓ | — | — | — | — | ✓ |
| Avaliar ABAC | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Simular evento de ciclo de vida | ✓ | — | ✓ | ✓ | — | ✓ |
| Varrer acessos órfãos | ✓ | — | — | ✓ | ✓ | — |
| Simular SLA / suspender pendentes | ✓ | — | — | ✓ | ✓ | — |
| Consultar auditoria | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Verificar hash chain | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Exportar CSV | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |

¹ O `APPROVER` só atua quando é o **proprietário interno** da solicitação ou da identidade. Caso contrário, recebe `NOT_OWNER`.

² O `CISO` rejeita a etapa que estiver pendente. Antes da aprovação do proprietário, a etapa é dele; depois, a etapa pendente é a do CISO. Em ambos os casos o CISO precisa estar autenticado e a solicitação não pode ter sido criada por ele.

## Regras de segregação de funções

1. **Solicitante ≠ aprovador.** Quem criou a solicitação não pode aprová-la, mesmo sendo ADMIN.
2. **Aprovação do proprietário.** A primeira etapa exige o proprietário interno da solicitação. ADMIN pode atuar como contingência.
3. **Aprovação CISO.** Se a permissão for privilegiada, uma segunda aprovação é obrigatória. Somente `CISO` ou `ADMIN` podem registrar essa etapa.
4. **Recertificação privilegiada.** Qualquer decisão sobre um acesso privilegiado — **Manter**, **Reduzir** ou **Revogar** — exige `CISO` ou `ADMIN`. O `APPROVER` proprietário não decide sozinho sobre privilégio.
5. **Triagem supervisionada.** A triagem automática de baixo risco só pode ser aplicada por `ADMIN` ou `IAM_ANALYST`, e apenas a identidades com risco `Baixo` e decisão pendente.
6. **Auditor não decide.** O `AUDITOR` consulta, verifica e exporta; não aprova solicitações nem recertifica identidades.

## Status e transições

### Solicitação

```text
Pendente ──► Provisionada
   │
   └──► Rejeitada
```

- **Pendente:** aguardando a etapa do proprietário. Se a solicitação for privilegiada e o proprietário já tiver aprovado, a interface mostra **“Aguardando CISO”**; o registro continua como `Pendente` até a segunda aprovação.
- **Provisionada:** todas as aprovações exigidas foram concluídas e a identidade foi criada.
- **Rejeitada:** a solicitação foi encerrada sem provisionamento.
- **Aprovada** e **Cancelada** existem no schema, mas não são usadas pelo fluxo atual.

O histórico de aprovações (`approvals`) é a fonte de verdade para saber em que etapa a solicitação está. O status `Pendente` sozinho não distingue “aguardando proprietário” de “aguardando CISO”.

### Identidade

| Status | Significado |
| --- | --- |
| `Ativo` | Acesso válido e dentro do TTL |
| `Suspenso` | Bloqueado por evento de contrato, inatividade ou SLA |
| `Revogado` | Acesso encerrado por decisão de recertificação |
| `Expirado` | Reservado no schema; o job atual grava `Suspenso` quando o TTL vence |

### Decisão de recertificação

| Decisão | Efeito |
| --- | --- |
| `Manter` | Reativa a identidade e renova o TTL por 90 dias |
| `Reduzir` | Guarda a permissão anterior, aplica a permissão reduzida e renova o TTL por 90 dias |
| `Revogar` | Marca a identidade como `Revogado` e encerra o TTL no dia |

Toda decisão exige **justificativa** (mínimo de 10 caracteres) e **evidência** (ticket, log ou contrato), e é gravada na trilha de auditoria com o autor e o timestamp.

## Erros de autorização comuns

| Código | Quando ocorre | Como resolver |
| --- | --- | --- |
| `UNAUTHENTICATED` | Sessão ausente, expirada ou revogada | Faça login novamente |
| `FORBIDDEN` | O papel não tem a permissão | Use um perfil autorizado |
| `SOD_VIOLATION` | O solicitante tentou aprovar a própria solicitação | Peça a outro aprovador |
| `NOT_OWNER` | O aprovador não é o proprietário da identidade | Use o proprietário correto |
| `CISO_REQUIRED` | Acesso privilegiado sem aprovação CISO | Solicite a etapa CISO |
| `ALREADY_APPROVED` | A etapa exigida já foi registrada | Verifique o histórico da solicitação |
| `REQUEST_CLOSED` | A solicitação já foi concluída | Crie uma nova solicitação |
| `ALREADY_REVOKED` | A identidade já foi revogada | Não há nova decisão a aplicar |
