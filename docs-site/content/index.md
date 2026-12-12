# Introdução

O **MiniJohnson IAM Guard** é uma plataforma de **governança, certificação e recertificação de acessos de terceiros**. Ela conecta o pedido de acesso ao ciclo completo de vida da identidade: solicitação, aprovação, provisionamento com prazo, uso monitorado, recertificação e revogação — com evidência auditável em cada etapa.

> **Em uma frase:** dar ao negócio uma forma rápida de conceder acesso a terceiros sem perder controle, menor privilégio, segregação de funções e rastreabilidade.

## O problema

Empresas concedem acesso a consultores, prestadores de manutenção, suporte e sistemas não humanos. Com o tempo, esse acesso se acumula:

- permissões que deveriam ser temporárias viram permanentes;
- contratos terminam, mas as contas continuam ativas;
- aprovadores votam sem contexto e desenvolvem **fadiga de recertificação**;
- auditorias dependem de planilhas e e-mails, sem prova de quem decidiu o quê;
- acessos privilegiados ficam fora do controle do PAM e do CISO.

O resultado é excesso de privilégio, risco de fraude, dificuldade de comprovar conformidade e custo operacional alto.

## A proposta

O MiniJohnson IAM Guard combina quatro ideias:

1. **Fluxo estruturado** — toda concessão nasce de uma solicitação com justificativa, contrato e proprietário.
2. **Decisão baseada em atributos** — contrato, MFA, TTL e PAM são avaliados no servidor antes de liberar a operação.
3. **Agente explicável** — uma política determinística recomenda manter, reduzir ou revogar, mas **a decisão final é humana**.
4. **Evidência imutável** — cada evento entra em uma trilha append-only com hash chain SHA-256.

## Princípios de projeto

| Princípio | Como aparece na prática |
| --- | --- |
| Menor privilégio | Permissões reduzidas por padrão; acesso privilegiado exige PAM e dupla aprovação |
| Decisão humana | O agente recomenda; o gestor, o CISO ou o auditor decide e assina |
| Segregação de funções | O solicitante não aprova a própria solicitação |
| Temporalidade | Todo provisionamento tem `valid_from` e `valid_until`; o TTL é verificado por job |
| Transparência | Integrações em dry-run são rotuladas como tal em toda a interface |
| Auditabilidade | A trilha é append-only e verificável por hash chain |
| Menor superfície | Sessão em cookie `HttpOnly`, CSP estrita, rate limit e validação de origem |

## O que o MVP entrega

O MVP v2.1.1 é uma aplicação full-stack com:

- cinco abas funcionais: Visão Geral, Inventário & Matriz, Ciclo de Vida & ABAC, Campanha e Auditoria & Exceções;
- login local em duas etapas: Argon2id + TOTP individual, com códigos de recuperação e sessões persistidas em PostgreSQL;
- 3 tipos de terceiros, 4 fornecedores e 7 identidades de demonstração (6 humanas + 1 não humana);
- ciclo de vida em 6 etapas, 4 atributos ABAC e provisionamento com TTL;
- campanha de recertificação com prazos D+5 e D+7, triagem de baixo risco e decisão humana;
- varredura de acessos órfãos, suspensão por SLA e escalonamento;
- auditoria append-only, verificação de integridade e exportação CSV;
- portal de documentação estático em `/docs/`;
- simulador visual público em `/simulator/`, sem chamadas à API, aberto pelo botão **Simulador** no cabeçalho;
- deploy em Docker Compose atrás de Cloudflare Tunnel.

<div class="callout callout-info">
<p><strong>Escopo desta documentação.</strong> Ela descreve o MVP v2.1.1 e é pública. Credenciais de demonstração, tokens, chaves e endereços internos não são publicados aqui; são entregues separadamente aos operadores.</p>
</div>

## O que é dry-run

Jira, Microsoft Entra ID, BeyondTrust PAM e ERP/RH estão modelados, mas **não executam chamadas reais** nesta fase. A interface mostra o selo **Integrações dry-run** e cada tela deixa claro o que é simulado.

Isso permite demonstrar o fluxo, o contrato de dados e a evidência sem depender de credenciais corporativas. A arquitetura já separa o ponto de integração para que a troca por conectores reais não altere as regras de negócio.

## Para quem é esta documentação

| Perfil | Comece por |
| --- | --- |
| Sponsor, gestor ou solicitante | [Primeiros passos](comecando/primeiros-passos.md) e [Solicitações e aprovações](guias/solicitacoes-aprovacoes.md) |
| CISO, auditor ou compliance | [Auditoria e evidências](conceitos/auditoria.md) e [Campanha, SLA e órfãos](conceitos/campanha-sla.md) |
| Analista IAM | [Ciclo de vida](conceitos/ciclo-vida.md), [ABAC e TTL](conceitos/abac-ttl.md) e [API REST](referencia/api.md) |
| Desenvolvedor ou integrador | [API REST](referencia/api.md) e [Dados e status](referencia/dados-status.md) |
| Operador de infraestrutura | [Arquitetura e segurança](operacao/arquitetura-seguranca.md) e [Deploy e operação](operacao/deploy-operacao.md) |

## Estado do projeto

O ambiente de demonstração está publicado em **https://minijohnsoniamguard.clebson.dev.br**. Os dados são sintéticos e a seed pode ser restaurada para o estado inicial.

O **simulador visual** fica em **/simulator/** e é público: ele roda apenas no navegador, não consulta a API e não altera a seed ou a auditoria. O portal de documentação fica em **/docs/**. Ambos podem ser abertos pelo cabeçalho da aplicação.

As limitações conscientes — MFA compartilhado na demo, hash chain local sem WORM externo, backup local e integrações dry-run — estão descritas em [Limitações e changelog](apendices/limitacoes-changelog.md). A fase 2 trata da industrialização para uso corporativo real.
