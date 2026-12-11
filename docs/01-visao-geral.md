# Visão geral

## 1. Objetivo

O **MiniJohnson IAM Guard** é um MVP full-stack para demonstrar, em uma única
plataforma, como governar o ciclo de vida de acessos de terceiros combinando:

- solicitação estruturada com rastreabilidade de ticket;
- decisão baseada em atributos (**ABAC**);
- provisionamento com prazo de validade (**TTL**) e menor privilégio;
- acesso privilegiado mediado por **PAM**;
- recertificação assistida por um agente explicável;
- auditoria append-only com hash chain;
- resposta a eventos de contrato, mudança de função e inatividade.

O objetivo é demonstrar o fluxo completo com backend, banco e autenticação
reais, usando dados sintéticos e integrações em dry-run.

## 2. Problema de negócio

| Problema | Consequência |
| --- | --- |
| Contrato encerrado, conta ainda ativa | Acesso órfão e risco de uso indevido |
| Revisão manual extensa | Fadiga de recertificação e aprovação automática (*rubber-stamping*) |
| Papéis estáticos (RBAC) | Permissões que não acompanham contrato ou uso real |
| Identidades Não-Humanas (NHI) sem dono | Chaves e service accounts esquecidas |
| Acessos privilegiados sem rastreabilidade | Dificuldade de auditoria e responsabilização |
| Aprovações sem segregação | Solicitante aprova a própria solicitação |

## 3. Proposta da solução

A aplicação combina controles preventivos, detectivos e corretivos:

1. **Preventivo:** todo acesso nasce de uma solicitação com justificativa,
   fornecedor, sistema, proprietário e data de fim de contrato.
2. **Preventivo:** o motor ABAC valida contrato, MFA, TTL e PAM antes de conceder ou renovar o acesso.
3. **Preventivo:** acesso privilegiado exige aprovação do proprietário **e** do
   CISO.
4. **Detectivo:** o agente XAI avalia contrato, inatividade, privilégio, MFA e
   tipo de identidade, recomendando manter, reduzir ou revogar.
5. **Corretivo:** o gestor decide; a decisão atualiza a permissão/status e gera
   evidência auditável.
6. **Detectivo:** varreduras localizam acessos órfãos e o SLA suspende
   preventivamente contas sem revisão.
7. **Detectivo:** eventos de ciclo de vida disparam suspensão e recertificação
   extraordinária.

## 4. Atores e personas

| Papel no sistema | Responsabilidade |
| --- | --- |
| `ADMIN` | Administra a plataforma, enxerga tudo e pode substituir o proprietário em aprovações |
| `SPONSOR` | Abre solicitações de acesso com justificativa de negócio |
| `APPROVER` | Aprova solicitações e recertifica identidades do próprio sistema |
| `CISO` | Aprova acesso privilegiado e acompanha riscos residuais |
| `AUDITOR` | Executa varredura de órfãos, SLA, verificação de integridade e exportação |
| `IAM_ANALYST` | Opera a triagem XAI e o ciclo de vida |
| `THIRD_PARTY` | Papel previsto para o terceiro; a seed não cria usuário com esse papel |

A seed possui oito contas: um administrador, um sponsor, três aprovadores, um
CISO, um auditor e um analista IAM.

## 5. As seis abas

| Aba | ID da seção | Propósito |
| --- | --- | --- |
| Visão Geral & Tese | `tab-overview` | KPIs, gráficos e os quatro pilares da tese |
| Inventário & Matriz | `tab-matrix` | Perfis de terceiros, inventário de identidades e matriz Terceiro × Sistema × Permissão × Prazo × Aprovador |
| Ciclo de Vida & ABAC | `tab-lifecycle` | Fluxograma de seis etapas, eventos reais e simulador ABAC |
| Campanha de Recertificação | `tab-campaign` | Revisão das sete identidades, triagem XAI e solicitações |
| Auditoria & Exceções | `tab-audit` | Órfãos, SLA, integridade da cadeia, log e exportação CSV |
| Roteiro da Banca | `tab-presentation` | Divisão da apresentação e respostas às perguntas orientadoras |

A navegação é feita por abas no cabeçalho. A sessão é validada no bootstrap; sem
sessão, o usuário é redirecionado para `/login.html`.

## 6. Fluxo fim a fim

```text
1. Solicitação            2. Aprovação              3. Provisionamento
   Jira (dry-run)            ABAC + Gestor + CISO      Entra ID / PAM (dry-run)
        │                         │                         │
        └──────────────┬──────────┴─────────────┬───────────┘
                       ▼                        ▼
4. Uso monitorado  ──────────────────────────────────────────┐
   MFA + sessão PAM gravada (evidência)                      │
                                                             ▼
5. Recertificação  ◄──── telemetria, contrato, inatividade ──┘
   Agente XAI + decisão humana
        │
        ▼
6. Alteração / revogação + auditoria append-only com hash chain
```

### 6.1 Critérios da banca atendidos

| Critério | Onde demonstrar |
| --- | --- |
| Três tipos de terceiros | Aba Inventário: Consultoria de TI & Cloud, Manutenção Predial & IoT e Suporte Técnico & Service Desk |
| Sete identidades (6 humanas + 1 NHI) | Campanha: `ID-001` a `ID-007`; `ID-004` é a NHI |
| Ciclo de seis etapas | Aba Ciclo de Vida |
| Quatro atributos ABAC | Contrato, MFA, TTL e PAM no simulador |
| TTL | Coluna de validade e provisionamento com `valid_until` |
| Campanha | `CAMP-Q4-2026`, D+5 em 09/12/2026 e D+7 em 11/12/2026 |
| Auditoria | Aba Auditoria, verificação de hash chain e CSV |
| SLA D+5/D+7 | Card da campanha e simulação de SLA |
| Órfãos | Varredura na aba Auditoria |
| Evidências | Tickets, hashes, justificativas e CSV |
| Fim de contrato | Evento de ciclo de vida e varredura de órfãos |
| Permissões sensíveis | Solicitação privilegiada com dupla aprovação |
| Recertificação | Decisão humana com prazo, justificativa e evidência |

## 7. Funcionalidades transversais

- **KPIs:** identidades monitoradas, pendentes, riscos/órfãos e eventos
  auditáveis.
- **Gráficos:** distribuição das decisões e comparativo manual versus agente.
- **Solicitações:** criação, aprovação, rejeição e provisionamento com TTL.
- **Campanha:** filtro por status, cards por identidade e decisão humana.
- **XAI:** triagem apenas de baixo risco e sempre supervisionada.
- **Auditoria:** log com os 400 eventos mais recentes, verificação de integridade e CSV com hashes.
- **SLA:** suspensão preventiva de pendentes e escalonamento ao CISO.
- **Órfãos:** detecção por contrato encerrado ou inatividade superior a 30 dias.
- **Ciclo de vida:** fim de contrato, mudança de função e inatividade.
- **Toasts e estados vazios:** feedback consistente na interface.
- **Logout:** revoga a sessão no banco e limpa o cookie.

## 8. O que é real e o que é simulado

| Elemento | Implementação atual |
| --- | --- |
| Interface e interações | Reais |
| Autenticação e sessão | Reais: Argon2id + TOTP + sessão em PostgreSQL |
| Persistência | Real em PostgreSQL 16 |
| Multiusuário e autorização por papel | Reais no backend |
| Solicitações e aprovações | Reais, com SoD e dupla aprovação |
| Motor ABAC | Real, executado no servidor e persistido |
| Campanha e decisões | Reais e persistidas |
| Agente XAI | Determinístico e versionado; não é um LLM |
| Auditoria | Append-only com hash chain; WORM externo ainda não |
| Jira, Entra ID, BeyondTrust e ERP/RH | Dry-run explícito, sem chamadas reais |
| Dados de identidades | Sintéticos |
| Reset da demonstração | Sem botão na interface; restauração apenas por procedimento com variáveis explícitas |

## 9. Stack

| Camada | Tecnologia |
| --- | --- |
| Estrutura | HTML5 + ES Modules |
| Estilo | Tailwind CSS 3.4.17 compilado localmente |
| Gráficos | Chart.js local |
| Ícones | Lucide local |
| Tipografia | Inter local |
| Backend | Node.js 22 + Fastify 5 + Zod |
| Banco | PostgreSQL 16 |
| Autenticação | Argon2id + TOTP + sessões |
| Deploy | Docker Compose + Cloudflare Tunnel |

Não há dependência de CDN em produção.

## 10. Limites do escopo

- As integrações corporativas são dry-run; não há provisionamento real em Entra
  ID, Jira ou BeyondTrust.
- O TOTP é compartilhado entre as contas de demonstração.
- A auditoria é append-only no banco, mas não há WORM externo nem SIEM.
- O backup é local no CT; retenção off-site ainda não foi definida.
- O simulador visual é estático: não consulta a API nem grava dados.
- A decisão final é sempre humana; o agente apenas recomenda.
