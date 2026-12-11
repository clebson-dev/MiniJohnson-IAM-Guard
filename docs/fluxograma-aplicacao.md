# Fluxograma da Aplicação — MiniJohnson IAM Guard MVP v2.0.1

Os diagramas abaixo descrevem os fluxos reais do código e da documentação. Use-os na apresentação da banca (11/12/2026).

---

## 1. Fluxo de solicitação e aprovação de acesso (RBAC + SoD)

Esse é o ciclo principal da aplicação: um terceiro solicita acesso, passa pela segregação de funções e, se for privilégio, exige dupla aprovação (proprietário + CISO/ADMIN) antes do provisionamento com TTL.

```mermaid
flowchart TD
    %% Início
    U[Usuário terceirizado / SPONSOR / IAM_ANALYST] -->|1. Solicita acesso com justificativa| REQ[Cria solicitação REQ-XXXX]

    %% Etapa 1 — proprietário
    REQ -->|2. Primeira etapa| AP1{APPROVER<br/>proprietário aprova?}
    AP1 -- Não / Rejeita --> REJ[Solicitação rejeitada<br/>auditada]
    AP1 -- Sim -->|3. Segunda etapa (se privilégio)| CISO{CISO ou ADMIN<br/>aprova etapa 2?}

    %% Etapa 2 — privilégio
    CISO -- Não / Rejeita --> REJ
    CISO -- Sim -->|4. Provisionamento| PROV[Identidade ativada com TTL<br/>status: Ativo · valid_until]

    %% Execução / ABAC
    PROV -->|5. Usuário acessa o sistema| ABAC{Motor ABAC avalia:<br/>contrato · MFA · TTL · PAM}
    ABAC -- Permitido --> OK[Sessão liberada<br/>evento AUTH_LOGIN]
    ABAC -- Negado --> NEG[Acesso negado<br/>evento ABAC_DENIED]

    %% Auditoria
    OK --> AUD[Trilha append-only<br/>hash chain SHA-256]
    NEG --> AUD
    REJ --> AUD

    %% Estilo
    classDef aprovado fill:#e7f7e8,stroke:#0f766e,stroke-width:2px;
    classDef negado fill:#fdecec,stroke:#d71600,stroke-width:2px;
    classDef decisao fill:#fffbeb,stroke:#b45309,stroke-width:2px;
    classDef auditoria fill:#eef2ff,stroke:#2563eb,stroke-width:2px;

    class OK aprovado;
    class NEG,REJ negado;
    class AP1,CISO decisao;
    class AUD auditoria;
```

**Pontos de atenção para a banca:**
- SoD: o solicitante não aprova a própria solicitação (nem sendo ADMIN).
- Acesso privilegiado (`Admin Financeiro + QA`, `Admin Temporário DB (JIT)`, etc.) exige **CISO ou ADMIN** na segunda etapa — qualquer decisão sobre privilégio (Manter/Reduzir/Revogar) bloqueia `APPROVER` sozinho com `403 CISO_REQUIRED`.
- O provisionamento grava `valid_until` (TTL) e é verificado pelo job diário de TTL.

---

## 2. Fluxo de recertificação (campanha + XAI)

```mermaid
flowchart TD
    CAMP[Campanha CAMP-Q4-2026<br/>04 a 19/12/2026] -->|D+5 09/12 · D+7 11/12| XAI[Agente XAI recomenda<br/>Manter / Reduzir / Revogar<br/>apenas baixo risco na triagem]

    XAI -->|Decisão humana| DEC{Manter / Reduzir / Revogar}
    
    DEC -- Privilégio --> CISO{CISO ou ADMIN<br/>obrigatório}
    DEC -- Não privilégio --> APP[APPROVER proprietário<br/>decide sozinho]

    CISO -- Registra --> DECID[Decisão gravada<br/>evento RECERTIFICATION_DECISION]
    APP -- Registra --> DECID

    DECID -->|Manter| MANT[Status Ativo · TTL +90 dias]
    DECID -- Reduzir | RED[Troca permissão · status Ativo · TTL +90 dias<br/>previous_permission preservado]
    DECID -- Revogar | REV[Status Revogado · validUntil hoje]

    %% Jobs automáticos
    JOBTTL[Job 06:00 TTL] -->|vence TTL| SUSP[Suspenso]
    JOBORF[Job 06:15 Órfãos] -->|contrato encerrado / inatividade >30d| SUSP
    JOBSLA[Job 06:30 SLA D+7] -->|Pendente + Ativo| SUSP

    SUSP -->|pode ser reativado por decisão| DECID

    classDef decisoes fill:#fffbeb,stroke:#b45309,stroke-width:2px;
    classDef jobs fill:#eef2ff,stroke:#2563eb,stroke-width:2px;
    classDef resultado fill:#e7f7e8,stroke:#0f766e,stroke-width:2px;

    class CISO,DEC decisoes;
    class JOBTTL,JOBORF,JOBSLA jobs;
    class MANT,RED,REV,SUSP resultado;
```

**Pontos de atenção para a banca:**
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

    subgraph CF["Cloudflare<br/>Túnel nomeado"]
        CF1[minijohnsoniamguard.<br/>clebson.dev.br]
    end

    subgraph CT180["CT 180 — Debian 12<br/>LXC 2 vCPU / 4 GB / 20 GB"]
        APP["Container app<br/>Node.js 22 · :3000<br/>APP_BIND_IP=0.0.0.0"]
        DB[("Container db<br/>PostgreSQL 16<br/>volume db-data")]
        BK["./backups<br/>pg_dump diário<br/>retenção 14 dias"]
    end

    U -->|HTTPS estável| CF1
    CF1 -->|HTTP 10.10.10.180:3000| APP
    APP --> DB
    APP --> BK
    APP -.->|/simulator/ | SIM[(Simulador<br/>estático · /simulator/)]
    APP -.->|/docs/ | DOCS[(Portal docs<br/>estático · /docs/)]
```

---

## 4. Fluxo resumido para fala de 3 minutos

Se precisar de uma versão linear para a fala:

1. **Login** — Usuário entra com e-mail + senha + TOTP (6 dígitos). Sessão `HttpOnly`, `SameSite=Lax`, `Secure`.
2. **Solicitação** — SPONSOR ou IAM_ANALYST cria solicitação com justificativa, fornecedor, sistema e fim de contrato.
3. **Aprovação 1** — APPROVER proprietário aprova. SoD: solicitante não aprova a própria solicitação.
4. **Aprovação 2 (privilégio)** — Se a permissão for privilegiada, CISO ou ADMIN deve aprovar. Caso contrário, `403 CISO_REQUIRED`.
5. **Provisionamento** — Identidade ativada com TTL (`valid_until`). Motor ABAC avalia contrato, MFA, TTL e PAM antes de liberar a sessão.
6. **Recertificação** — Campanha com D+5 (09/12) e D+7 (11/12). XAI recomenda; decisão humana registra `Manter`, `Reduzir` ou `Revogar`. Privilégio exige CISO/ADMIN.
7. **Auditoria** — Cada evento grava `hash_anterior` e `hash` (hash chain SHA-256). CSV exportável com verificação de integridade.
8. **Simulador** — Página pública em `/simulator/`, dados fictícios, sem chamadas à API, aberta pelo botão do cabeçalho.

---

## Como usar na apresentação

- **Mermaid:** copie os blocos `flowchart` acima para qualquer visualizador Mermaid (GitHub, Notion, Obsidian, mermaid.live).
- **PowerPoint:** recria os blocos com formas de fluxograma usando as cores da identidade J&J 2023:
  - Vermelho J&J: `#D71600` (decisão / ação)
  - Verde: `#0f766e` (aprovado / resultado)
  - Azul: `#2563eb` (auditoria / jobs)
  - Âmbar: `#b45309` (decisões)

O arquivo foi salvo em `docs/fluxograma-aplicacao.md` e pode ser versionado no commit da documentação, se desejar.