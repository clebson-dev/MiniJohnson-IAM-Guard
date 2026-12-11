# Fluxo de Solicitação e Aprovação de Acesso

Este fluxo descreve o ciclo completo de concessão de acesso de terceiros no MiniJohnson IAM Guard MVP v2.0.1: da solicitação à aprovação, passando pela segregação de funções (SoD) e pelo provisionamento com TTL.

## Diagrama do fluxo

```mermaid
flowchart TD
    %% Início
    U[Usuário terceirizado / SPONSOR / IAM_ANALYST]
    U -->|1. Solicita acesso com justificativa| REQ[Cria solicitação REQ-XXXX]

    %% Etapa 1 — proprietário
    REQ -->|2. Primeira etapa| AP1{APPROVER proprietário aprova?}
    AP1 -- Não / Rejeita --> REJ[Solicitação rejeitada auditada]
    AP1 -- Sim --> CISO{CISO ou ADMIN aprova etapa 2?}

    %% Etapa 2 — privilégio
    CISO -- Não / Rejeita --> REJ
    CISO -- Sim --> PROV[Identidade ativada com TTL status Ativo valid_until]

    %% Execução / ABAC
    PROV -->|5. Usuário acessa o sistema| ABAC{Motor ABAC avalia contrato MFA TTL PAM}
    ABAC -- Permitido --> OK[Sessão liberada evento AUTH_LOGIN]
    ABAC -- Negado --> NEG[Acesso negado evento ABAC_DENIED]

    %% Auditoria
    OK --> AUD[Trilha append-only hash chain SHA-256]
    NEG --> AUD
    REJ --> AUD

    %% Estilo com contraste de cor para leitura
    classDef aprovado fill:#ffffff,stroke:#0f766e,stroke-width:3px,color:#0f766e;
    classDef negado fill:#ffffff,stroke:#d71600,stroke-width:3px,color:#d71600;
    classDef decisao fill:#ffffff,stroke:#b45309,stroke-width:3px,color:#b45309;
    classDef auditoria fill:#ffffff,stroke:#2563eb,stroke-width:3px,color:#2563eb;

    class OK aprovado;
    class NEG,REJ negado;
    class AP1,CISO decisao;
    class AUD auditoria;
```

## Pontos de atenção para a banca

- **SoD (Segregação de Funções):** o solicitante não aprova a própria solicitação, mesmo sendo `ADMIN`.
- **Acesso privilegiado:** permissões como `Admin Financeiro + QA` ou `Admin Temporário DB (JIT)` exigem **CISO ou ADMIN** na segunda etapa. Qualquer decisão sobre privilégio (Manter/Reduzir/Revogar) bloqueia `APPROVER` sozinho com `403 CISO_REQUIRED`.
- **Provisionamento:** a identidade é ativada com `valid_until` (TTL) e verificada pelo job diário de TTL.
- **Auditoria:** cada evento gera `hash_anterior` e `hash` (hash chain SHA-256) para verificação de integridade.

## Rastreabilidade com o código

| Componente | Arquivo | Regra |
|---|---|---|
| Criação de solicitação | `server/routes/core.js` | `POST /api/requests` |
| Aprovação etapa 1 | `server/routes/core.js` | `POST /api/requests/:id/approve` — APPROVER proprietário |
| Aprovação etapa 2 (privilégio) | `server/routes/core.js:691-697` | `CISO_REQUIRED` para não-CISO/ADMIN |
| Motor ABAC | `server/utils.js` | `isPrivilegedPermission`, `reducedPermission` |
| Provisionamento TTL | `server/routes/core.js` | `valid_until` gravado na decisão |

## Links relacionados

- [Perfis e permissões](../comecando/perfis-permissoes.md)
- [ABAC e TTL](./abac-ttl.md)
- [Solicitações e aprovações](../guias/solicitacoes-aprovacoes.md)
