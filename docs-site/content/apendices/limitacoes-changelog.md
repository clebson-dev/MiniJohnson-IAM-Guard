# Limitações e changelog

Esta página separa o que é real, o que é simulado e o que fica para a próxima fase. Ela existe para evitar que a demonstração seja confundida com um produto corporativo completo — e para dar ao leitor uma visão honesta do escopo.

## O que é real

- Backend Fastify com rotas, validação Zod, transações e PostgreSQL 16.
- Login em duas etapas com Argon2id, TOTP individual, códigos de recuperação, sessões persistidas e cookie `HttpOnly`.
- Aba **Administração** para `ADMIN`, com lista de contas, link one-time de enrolment e reset assistido de MFA.
- Enrolment por link one-time com token no fragmento da URL, hash no banco, validade curta, uso único e confirmação de senha.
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

1. **Sem SSO/SAML/OIDC.** O login é local, com TOTP individual.
2. **Papel `THIRD_PARTY` não usado.** Existe no schema, mas não no fluxo.
3. **Criação de NHI pelo portal não existe.** A NHI da seed é o exemplo; o provisionamento cria identidades humanas.
4. **Detecção textual de privilégio.** Depende de palavras como `admin`, `root`, `global`, `privilegiad` e `superuser`.
5. **Redução de permissão por regras textuais.** Não há catálogo real de entitlements.

### Processo

6. **Status `Aprovada` e `Cancelada` não são usados.** A solicitação permanece `Pendente` enquanto aguarda CISO.
7. **Triagem não aplica efeito operacional.** Ela grava decisão e evidência; status, permissão e TTL dependem das decisões formais e dos jobs.
8. **Não há cancelamento de solicitação pela interface.**
9. **Não há delegação de aprovação.** O `ADMIN` atua como contingência.
10. **Não há notificações reais.** D+5 é um marco operacional; não há e-mail, Teams ou Jira real.
11. **Não há reavaliação XAI em tempo real.** A recomendação é persistida e atualizada por eventos.

### Dados e auditoria

12. **WORM externo não existe.** A trilha é append-only no banco, com trigger e hash chain.
13. **Sem timestamp autoritativo de terceiro.**
14. **Sem SIEM.** Não há envio contínuo de eventos.
15. **Backup local de 14 dias.** Não há cópia off-site no MVP.
16. **Sem retenção formal de dados.** Uso com dados reais exige política de retenção e LGPD.
17. **CSV não é assinado digitalmente.**

### Operação e segurança

18. **Sem HA, réplica ou failover.** Um host, um banco.
19. **Sem CI/CD nem imagem versionada por tag.**
20. **Sem pentest formal.**
21. **Sem MFA resistente a phishing (FIDO2).**
22. **Sem CAPTCHA ou bloqueio geográfico.**
23. **Sem catálogo de integrações reais.**
24. **Sem observabilidade dedicada.** Logs do Docker e `/healthz`.
25. **Sem testes de carga.**
26. **Sem acessibilidade certificada.** Há skip link, foco, contraste e responsividade, mas não uma auditoria WCAG formal.
27. **Sem envio automático de e-mail.** O ADMIN copia o link ou usa a ação `mailto:`; a entrega por SMTP fica para uma próxima fase.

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
- FIDO2/WebAuthn.
- Painel administrativo expandido na SPA: usuários, NHI, contratos, conectores, cofre, jobs e branding.
- Criação, rotação e revogação de NHI com proprietário humano responsável.
- Catálogo real de entitlements.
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

### v2.1.1 — dezembro/2026 (enrolment seguro e links one-time)

- `/setup.html` e `/api/setup` passam a ser exclusivos de desenvolvimento (`SETUP_ENABLED=false` por padrão); em produção retornam 404.
- Seed de produção em `SEED_TOTP_MODE=pending`: contas nascem sem segredo e configuram o autenticador no primeiro login.
- Aba **Administração** restrita a `ADMIN`, com lista de contas, geração de link one-time e reset de TOTP.
- Links de enrolment com 256 bits, hash no banco, validade de 15 minutos (5–60), uso único, 5 tentativas e confirmação de senha.
- Token do link no fragmento (`/enroll.html#token=...`), fora dos logs de servidor e proxy; o segredo só aparece após a senha.
- Reset de MFA apaga TOTP/recovery, invalida links pendentes e revoga sessões.
- Novos eventos de auditoria para geração de link, enrolment por link e reset administrativo.
- Schema `2026.12.3`: tabela `enrollment_tokens`, `password_verified_at` e `totp_pending_created_at`.

### v2.1.0 — dezembro/2026 (TOTP individual e login em duas etapas)

- Login em duas etapas: e-mail + senha, depois TOTP individual. A sessão só é criada após os dois fatores.
- Cada usuário tem segredo TOTP próprio, cifrado com AES-256-GCM; a seed gera um segredo por conta.
- Enrolment pelo próprio login, com QR Code, confirmação e **códigos de recuperação** exibidos uma única vez.
- Desafio de MFA com cookie `HttpOnly`, validade de 5 minutos, limite de 5 tentativas e poda agendada.
- Novos eventos de auditoria: `AUTH_TOTP_ENROLLED` e login por código de recuperação.
- `/setup.html` agora mostra os QR Codes e segredos individuais de todas as contas.
- Schema `2026.12.2`: colunas de enrolment/recovery em `users` e tabela `auth_challenges`.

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

A versão atual do app é `2.1.1`; o schema é `2026.12.3`; a política XAI é `2026.12-v1`. Mudanças de política devem atualizar a versão e o changelog.

## Próximas leituras

- [Introdução](../index.md)
- [Arquitetura e segurança](../operacao/arquitetura-seguranca.md)
- [Perguntas frequentes](faq.md)
