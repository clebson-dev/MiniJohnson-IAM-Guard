# Fluxo de Recertificação (Campanha + XAI)

Este fluxo descreve o ciclo de recertificação de acessos no MiniJohnson IAM Guard MVP v2.0.1: da campanha à decisão humana, passando pela recomendação do agente XAI e pelos jobs automáticos de TTL, órfãos e SLA.

## Diagrama do fluxo

```mermaid
flowchart TD
    CAMP[Campanha CAMP-Q4-2026 04 a 19/12/2026]
    CAMP -->|D+5 09/12 D+7 11/12| XAI[Agente XAI recomenda Manter Reduzir Revogar apenas baixo risco na triagem]

    XAI -->|Decisão humana| DEC{Manter Reduzir Revogar}

    DEC -- Privilégio --> CISO{CISO ou ADMIN obrigatório}
    DEC -- Não privilégio --> APP[APPROVER proprietário decide sozinho]

    CISO -- Registra --> DECID[Decisão gravada evento RECERTIFICATION_DECISION]
    APP -- Registra --> DECID

    DECID -- Manter --> MANT[Status Ativo TTL +90 dias]
    DECID -- Reduzir --> RED[Troca permissão status Ativo TTL +90 dias previous_permission preservado]
    DECID -- Revogar --> REV[Status Revogado validUntil hoje]

    %% Jobs automáticos
    JOBTTL[Job 06:00 TTL] -->|vence TTL| SUSP[Suspenso]
    JOBORF[Job 06:15 Órfãos] -->|contrato encerrado inatividade >30d| SUSP
    JOBSLA[Job 06:30 SLA D+7] -->|Pendente Ativo| SUSP

    SUSP -->|pode ser reativado por decisão| DECID

    classDef decisoes fill:#ffffff,stroke:#b45309,stroke-width:3px,color:#b45309;
    classDef jobs fill:#ffffff,stroke:#2563eb,stroke-width:3px,color:#2563eb;
    classDef resultado fill:#ffffff,stroke:#0f766e,stroke-width:3px,color:#0f766e;

    class CISO,DEC decisoes;
    class JOBTTL,JOBORF,JOBSLA jobs;
    class MANT,RED,REV,SUSP resultado;
```

## Pontos de atenção para a banca

- **Triagem XAI:** só se aplica a identidades de **risco Baixo** e decisão `Pendente`, executada por `ADMIN` ou `IAM_ANALYST`.
- **Decisão sobre privilégio:** qualquer decisão (Manter, Reduzir ou Revogar) sobre identidade com permissão privilegiada exige **CISO ou ADMIN**.
- **Job de SLA D+7:** executa às 06:30 (America/Sao_Paulo) em 11/12/2026 e suspende preventivamente identidades ainda `Pendente` e `Ativo`.
- **Suspensão preventiva:** o acesso é bloqueado, mas a identidade não é apagada — proprietário e CISO ainda podem decidir depois.

## Rastreabilidade com o código

| Componente | Arquivo | Regra |
|---|---|---|
| Decisão de recertificação | `server/routes/core.js` | `POST /api/identities/:id/decision` — CISO_REQUIRED para privilégio |
| Triagem XAI | `server/routes/core.js` | `POST /api/campaigns/:id/triage` — ADMIN / IAM_ANALYST |
| Job TTL | `server/jobs.js` | 06:00 — suspende TTL vencido |
| Job Órfãos | `server/jobs.js` | 06:15 — contrato encerrado / inatividade >30d |
| Job SLA D+7 | `server/jobs.js` | 06:30 — suspende Pendente + Ativo |

## Links relacionados

- [Campanha, SLA e órfãos](./campanha-sla.md)
- [Agente XAI](./xai.md)
- [Recertificação e exceções](../guias/recertificacao-excecoes.md)
