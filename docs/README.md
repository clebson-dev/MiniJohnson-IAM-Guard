# Documentação — MiniJohnson IAM Guard

Documentação funcional e técnica do MVP **MiniJohnson IAM Guard**, uma aplicação
full-stack para demonstrar governança, certificação e recertificação de acessos
de terceiros com ABAC, PAM, identidades não-humanas, agente de triagem
explicável e auditoria encadeada.

## Índice

| Documento | O que cobre |
| --- | --- |
| [Visão geral](./01-visao-geral.md) | Problema, proposta, personas, abas, fluxo fim a fim e o que é real |
| [Arquitetura](./02-arquitetura.md) | Camadas, backend, autenticação, auditoria, jobs, deploy e decisões |
| [Componentes e páginas](./03-componentes.md) | Catálogo do frontend, contratos, IDs do DOM e módulos do backend |
| [Dados e regras de negócio](./04-dados-e-regras.md) | Schema, seed, ABAC, ciclo de vida, campanha, SLA, XAI e auditoria |
| [Desenvolvimento e operação](./05-desenvolvimento.md) | Execução local, variáveis, testes, deploy, backup e diagnóstico |

## Resumo em 30 segundos

- **Tipo:** MVP full-stack com dados sintéticos de demonstração.
- **Frontend:** HTML, Tailwind compilado, JavaScript puro com ES Modules,
  Chart.js e Lucide locais.
- **Backend:** Node.js 22, Fastify 5, Zod, `pg` e `node-cron`.
- **Banco:** PostgreSQL 16 com migrações idempotentes.
- **Autenticação:** senha Argon2id + TOTP, sessão opaca em banco e cookie
  `HttpOnly`.
- **Persistência:** solicitações, aprovações, identidades, campanha, avaliações
  ABAC e auditoria sobrevivem a reinícios.
- **Auditoria:** append-only com hash chain SHA-256, verificação de integridade e
  CSV.
- **Integrações:** Jira, Entra ID, BeyondTrust e ERP/RH em dry-run explícito.
- **Deploy:** Docker Compose em CT LXC 180, atrás de Cloudflare Tunnel.
- **Demonstração:** oito contas, sete identidades (seis humanas + uma NHI) e três
  tipos de terceiros.

## Estado atual

| Item | Situação |
| --- | --- |
| Cinco abas e layout original | Preservados |
| Backend e banco | Implementados e validados |
| Login/TOTP e sessões | Implementados e validados |
| Solicitações, SoD e CISO | Implementados e validados |
| ABAC, ciclo, campanha, SLA e órfãos | Implementados e validados |
| Hash chain e CSV | Implementados e validados |
| Smoke test E2E | Verde em produção |
| Portal de documentação | Ativo em `/docs/`, gerado por `npm run build:docs` |
| Simulador visual | Ativo em `/simulator/`, público e sem chamadas de API |
| Deploy público | Ativo em `https://minijohnsoniamguard.clebson.dev.br` por túnel nomeado |
| Domínio permanente | `minijohnsoniamguard.clebson.dev.br` (Cloudflare Tunnel ativo) |
| Backup off-site/WORM | Pendente de definição |

## Credenciais de demonstração

- Senha: `MiniJohnson#2026`
- TOTP: individual por usuário; configurado no primeiro login ou por link
  one-time gerado pelo ADMIN
- Bootstrap `/setup.html?token=<SETUP_TOKEN>`: somente desenvolvimento
  (`SETUP_ENABLED=true`)
- Códigos de recuperação: exibidos uma única vez no enrolment

As contas e seus papéis estão no [README](../README.md#credenciais-de-demonstração).
