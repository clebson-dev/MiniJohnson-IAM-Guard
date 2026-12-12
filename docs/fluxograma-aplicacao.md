# Fluxograma da Aplicação — MiniJohnson IAM Guard MVP v2.1.0

Os diagramas abaixo descrevem os fluxos reais do código e da documentação.

---

## 1. Fluxo de solicitação e aprovação de acesso (RBAC + SoD)

Esse é o ciclo principal da aplicação: um terceiro solicita acesso, passa pela segregação de funções e, se for privilégio, exige dupla aprovação (proprietário + CISO/ADMIN) antes do provisionamento com TTL.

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

**Pontos de atenção:**
- SoD: o solicitante não aprova a própria solicitação (nem sendo ADMIN).
- Acesso privilegiado (`Admin Financeiro + QA`, `Admin Temporário DB (JIT)`, etc.) exige **CISO ou ADMIN** na segunda etapa — qualquer decisão sobre privilégio (Manter/Reduzir/Revogar) bloqueia `APPROVER` sozinho com `403 CISO_REQUIRED`.
- O provisionamento grava `valid_until` (TTL) e é verificado pelo job diário de TTL.

---

## 2. Fluxo de recertificação (campanha + XAI)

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

**Pontos de atenção:**
- A triagem XAI só se aplica a identidades de **risco Baixo** e decisão `Pendente`, por `ADMIN` ou `IAM_ANALYST`.
- Qualquer decisão sobre identidade com permissão privilegiada exige **CISO ou ADMIN**.
- O job de SLA D+7 (06:30, 11/12/2026) suspende preventivamente identidades ainda `Pendente` e `Ativo`.

---

## 3. Arquitetura de implantação (produção CT 180)

```mermaid
flowchart LR
    subgraph Internet["Internet / HTTPS"]
        U[Usuário externo]
    end

    subgraph CF["Cloudflare Tunel nomeado"]
        CF1[minijohnsoniamguard.clebson.dev.br]
    end

    subgraph CT180["CT 180 Debian 12 LXC 2 vCPU 4 GB 20 GB"]
        APP[Container app Node.js 22 porta 3000 APP_BIND_IP=0.0.0.0]
        DB[(Container db PostgreSQL 16 volume db-data)]
        BK[./backups pg_dump diário retenção 14 dias]
    end

    U -->|HTTPS estável| CF1
    CF1 -->|HTTP 10.10.10.180:3000| APP
    APP --> DB
    APP --> BK
    APP -.->|simulator| SIM[Simulador estático /simulator/]
    APP -.->|docs| DOCS[Portal docs estático /docs/]

    classDef net fill:#ffffff,stroke:#2563eb,stroke-width:3px,color:#2563eb;
    classDef infra fill:#ffffff,stroke:#0f766e,stroke-width:3px,color:#0f766e;
    classDef service fill:#ffffff,stroke:#b45309,stroke-width:3px,color:#b45309;

    class U,CF1 net;
    class APP,DB,BK infra;
    class SIM,DOCS service;
```