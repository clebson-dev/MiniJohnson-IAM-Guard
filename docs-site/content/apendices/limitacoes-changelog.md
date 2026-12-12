# Limitações e changelog

Esta página separa o que é real, o que é simulado e o que fica para a próxima fase. Ela existe para evitar que a demonstração seja confundida com um produto corporativo completo — e para dar ao leitor uma visão honesta do escopo.

## O que é real

- Backend Fastify com rotas, validação Zod, transações e PostgreSQL 16.
- Login com Argon2id, TOTP, sessões persistidas e cookie `HttpOnly`.
- RBAC, segregação de funções, ownership e dupla aprovação para privilégio.
- Solicitações, aprovações, provisionamento, TTL e campanha persistidos.
- Motor ABAC executado e persistido no servidor.
- Agente XAI determinístico e versionado.
- Jobs de TTL, órfãos e SLA.
- Auditoria append-only com hash chain SHA-256, verificação e CSV.
- Portal de documentação estático, com busca, tema e navegação.
- Simulador visual estático em `/simulator/`, público e sem chamadas à API.
- Docker Compose com app, banco e backup.
- Testes unitários e smoke test E2E.

## O que é dry-run

| Integração | O que é simulado | O que seria real na fase 2 |
| --- | --- | --- |
| Jira Service Management | Criação e transição de tickets | API do Jira, webhooks e SLA nativo |
| Microsoft Entra ID | Provisionamento e revogação de contas | Graph API, grupos, licenças e lifecycle |
| BeyondTrust PAM | Sessão JIT, cofre e gravação | Sessão real, gravação e rotação de credenciais |
| ERP/RH | Status de contrato e eventos | Sincronização de admissão, demissão e mudança de função |
| Telemetria de uso | `last_login_at` da seed ou simulação | Logs reais de acesso e análise de comportamento |

O selo **Integrações dry-run** aparece na interface. Nenhuma credencial corporativa real é usada no MVP.

## Limitações conhecidas

### Identidade e acesso

1. **TOTP compartilhado na demonstração.** Todos os perfis usam o mesmo segredo. Em produção real, cada usuário precisa de segredo e enrolment individuais.
2. **Sem SSO/SAML/OIDC.** O login é local.
3. **Papel `THIRD_PARTY` não usado.** Existe no schema, mas não no fluxo.
4. **Criação de NHI pelo portal não existe.** A NHI da seed é o exemplo; o provisionamento cria identidades humanas.
5. **Detecção textual de privilégio.** Depende de palavras como `admin`, `root`, `global`, `privilegiad` e `superuser`.
6. **Redução de permissão por regras textuais.** Não há catálogo real de entitlements.

### Processo

7. **Status `Aprovada` e `Cancelada` não são usados.** A solicitação permanece `Pendente` enquanto aguarda CISO.
8. **Triagem não aplica efeito operacional.** Ela grava decisão e evidência; status, permissão e TTL dependem das decisões formais e dos jobs.
9. **Não há cancelamento de solicitação pela interface.**
10. **Não há delegação de aprovação.** O `ADMIN` atua como contingência.
11. **Não há notificações reais.** D+5 é um marco operacional; não há e-mail, Teams ou Jira real.
12. **Não há reavaliação XAI em tempo real.** A recomendação é persistida e atualizada por eventos.

### Dados e auditoria

13. **WORM externo não existe.** A trilha é append-only no banco, com trigger e hash chain.
14. **Sem timestamp autoritativo de terceiro.**
15. **Sem SIEM.** Não há envio contínuo de eventos.
16. **Backup local de 14 dias.** Não há cópia off-site no MVP.
17. **Sessões não têm poda agendada.** A função existe, mas não está no cron.
18. **Sem retenção formal de dados.** Uso com dados reais exige política de retenção e LGPD.
19. **CSV não é assinado digitalmente.**

### Operação e segurança

20. **Sem HA, réplica ou failover.** Um host, um banco.
21. **Sem CI/CD nem imagem versionada por tag.**
22. **Sem pentest formal.**
23. **Sem MFA resistente a phishing (FIDO2).**
24. **Sem CAPTCHA ou bloqueio geográfico.**
25. **Sem catálogo de integrações reais.**
26. **Sem observabilidade dedicada.** Logs do Docker e `/healthz`.
27. **Sem testes de carga.**
28. **Sem acessibilidade certificada.** Há skip link, foco, contraste e responsividade, mas não uma auditoria WCAG formal.

## O que o produto não é

- Não é um IAM corporativo completo.
- Não é um substituto de Entra ID, Okta ou BeyondTrust.
- Não é uma ferramenta de detecção de ameaças em tempo real.
- Não é um cofre de segredos.
- Não é um sistema certificado ou auditado por terceiros.
- Não é pronto para dados pessoais reais sem avaliação jurídica, de segurança e de privacidade.

## Fase 2

### Identidade e acesso

- SSO/SAML/OIDC com MFA individual.
- Enrolment e recovery de TOTP por usuário.
- FIDO2/WebAuthn.
- Catálogo real de entitlements.
- Criação e rotação de NHI.
- Delegação e ausência de aprovadores.

### Integrações

- Jira real com webhooks e SLA nativo.
- Entra ID Graph para provisionamento e revogação.
- BeyondTrust PAM com sessão e gravação reais.
- ERP/RH para admissão, demissão e mudança de função.
- SIEM e exportação contínua.

### Auditoria e dados

- WORM externo.
- Timestamp autoritativo.
- Assinatura digital do CSV.
- Retenção formal e LGPD.
- Cópia off-site e teste de restauração automatizado.

### Operação

- CI/CD com imagem versionada e rollback.
- Observabilidade (métricas, traces, alertas).
- HA e réplica de banco.
- Testes de carga e caos.
- Pentest e hardening contínuo.
- Runbooks de incidente e resposta.

### Produto

- Campanhas configuráveis.
- Notificações e lembretes.
- Dashboard executivo.
- Relatórios de conformidade.
- Integração com GRC.
- Auditoria de acessibilidade WCAG.

## Changelog

### v2.0.2 — dezembro/2026 (limpeza pós-avaliação e preparação da fase 2)

- Removida a aba de roteiro interno e os materiais de demonstração; a aplicação passa a ter **cinco abas**.
- Documentação revisada para refletir as **cinco abas** e o estado atual de produção.
- Diagramas Mermaid do portal passaram a usar bundle local, com CSP estrita e renderização validada.
- Botão **Simulador** no cabeçalho da aplicação; retorno do simulador para `/docs/`.
- Roadmap da fase 2 consolidado em [Limitações e changelog](#fase-2) e no README.

### v2.0.1 — dezembro/2026 (correções de SoD, ownership e simulador)

- **ID-007**: proprietário alterado de `ciso` para `fernanda` (APPROVER), separando a operação de auditoria da decisão de segurança do CISO.
- **Ownership de sistemas críticos**: ERP, BMS/SCADA e Gateway IoT com Roberto Almeida; PAM com Mariana Costa; Entra ID, SIEM e Jira com Fernanda Lima. Nenhum sistema crítico concentra dono e decisor de segurança na mesma pessoa.
- **Recertificação de privilégio**: CISO ou ADMIN agora é obrigatório para **qualquer decisão** (Manter, Reduzir ou Revogar) sobre identidade com permissão privilegiada. Antes era exigido apenas para "Manter".
- **Simulador visual**: página estática em `/simulator/`, com CSS próprio, assets locais e sem chamadas à API; botão **Simulador** no cabeçalho.
- Documentação atualizada em `campanha-sla.md`, `ciclo-vida.md`, `terceiros-identidades.md`, `solicitacoes-aprovacoes.md`, `recertificacao-excecoes.md` e `primeiros-passos.md`.

### v2.0.0 — dezembro/2026

- Backend Fastify com PostgreSQL 16, migrações e seed.
- Autenticação local com Argon2id, TOTP e sessões em banco.
- Seis abas preservadas e conectadas ao backend.
- Solicitações, aprovações com SoD, provisionamento com TTL e campanha.
- Motor ABAC, agente XAI determinístico e eventos de ciclo de vida.
- Varredura de órfãos, SLA D+5/D+7 e jobs agendados.
- Auditoria append-only com hash chain, verificação e CSV.
- Docker Compose com app, banco, backup e perfil de túnel.
- Portal de documentação em `/docs/`, com busca, tema, TOC e referência de API.
- Smoke test E2E e testes unitários.

### v1.x — protótipo

- Interface estática com seis abas.
- Dados em memória.
- Sem autenticação, banco ou auditoria persistida.
- Sem portal de documentação.

## Política de versionamento

- **Major** — mudança incompatível em API, schema ou fluxo.
- **Minor** — nova funcionalidade compatível.
- **Patch** — correção, documentação ou ajuste interno.

A versão atual do app é `2.0.2`; o schema é `2026.12.1`; a política XAI é `2026.12-v1`. Mudanças de política devem atualizar a versão e o changelog.

## Próximas leituras

- [Introdução](../index.md)
- [Arquitetura e segurança](../operacao/arquitetura-seguranca.md)
- [Perguntas frequentes](faq.md)
