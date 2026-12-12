# Perguntas frequentes

Respostas curtas para as dúvidas mais comuns de quem vai usar, avaliar ou operar a plataforma.

## Produto e escopo

### O que é o MiniJohnson IAM Guard?

Uma plataforma de governança, certificação e recertificação de acessos de terceiros. Ela organiza o ciclo da identidade — solicitação, aprovação, provisionamento com TTL, uso monitorado, recertificação e revogação — com evidência auditável.

### Quem usa a plataforma?

Sponsors e solicitantes abrem pedidos; gerentes aprovam; o CISO aprova acesso privilegiado; analistas IAM operam a triagem; auditores consultam e exportam evidências; administradores garantem a continuidade.

### Preciso instalar algo?

Não. A plataforma é web e funciona no navegador. Você precisa de um aplicativo autenticador TOTP no celular para o segundo fator.

### Quais são as cinco abas?

1. Visão Geral & Tese
2. Inventário & Matriz
3. Ciclo de Vida & ABAC
4. Campanha de Recertificação
5. Auditoria & Exceções

A documentação é um portal separado em `/docs/`, não uma sexta aba.

### O que é o simulador?

É uma página visual pública em `/simulator/`, aberta pelo botão **Simulador** no cabeçalho. Ela demonstra o fluxo de acessos com dados fictícios, roda apenas no navegador e não faz chamadas à API. O botão **Reset** reinicia somente a simulação; não restaura a seed, a auditoria nem os dados da plataforma.

### O sistema funciona no celular?

Sim. A interface e o portal são responsivos. O portal usa um menu lateral em drawer e a aplicação mantém a navegação por abas.

## Acesso e MFA

### Por que preciso de TOTP?

Porque senha sozinha não é suficiente para acesso a terceiros. O TOTP adiciona um segundo fator e reduz o risco de credencial comprometida.

### O código TOTP não funciona. O que fazer?

Confira o relógio do celular, gere um código novo e tente novamente. O servidor aceita uma janela de tolerância de um período. Se continuar falhando, use um dos códigos de recuperação exibidos no enrolment; se também não tiver, peça ao administrador para reconfigurar o autenticador.

### Posso usar SSO ou login corporativo?

Ainda não. O MVP usa autenticação local em duas etapas, com Argon2id e **TOTP individual por usuário**. SSO/SAML/OIDC e MFA resistente a phishing (FIDO2) são fase 2.

### A senha fica gravada?

Não em texto puro. O banco guarda um hash Argon2id. Cada usuário tem um segredo TOTP próprio, cifrado com AES-256-GCM antes de ser persistido. Os códigos de recuperação são guardados apenas como hash SHA-256.

## Uso e decisões

### O que é dry-run?

É uma integração simulada de forma explícita. Jira, Entra ID, BeyondTrust PAM e ERP/RH estão modelados, mas nenhuma chamada real é feita nesta fase. A interface mostra o selo **Integrações dry-run**.

### Os dados são reais?

Não. A demonstração usa dados sintéticos. Não há dados de clientes, credenciais corporativas ou produção real no ambiente público.

### O agente decide sozinho?

Não. O agente XAI é determinístico e apenas recomenda `Manter`, `Reduzir` ou `Revogar`, com o motivo. A decisão é humana, exige justificativa e evidência, e é auditada.

### O que é a triagem de baixo risco?

É uma exceção supervisionada: `ADMIN` ou `IAM_ANALYST` pode registrar a recomendação do agente para identidades de risco baixo e decisão pendente. A triagem não altera status, permissão ou TTL; ela grava a decisão e a evidência.

### O que acontece se o gestor não decidir?

Após o fim do dia D+7 da campanha, o job de SLA das 06:30 suspende as identidades pendentes e ativas. A suspensão é preventiva; a identidade continua disponível para decisão. Também é possível simular o escalonamento pela interface.

### Por que minha aprovação foi negada?

As causas mais comuns são: você é o solicitante (`SOD_VIOLATION`), não é o proprietário (`NOT_OWNER`), a etapa exige CISO (`CISO_REQUIRED`), a solicitação já foi concluída (`REQUEST_CLOSED`) ou todas as aprovações já existem (`ALREADY_APPROVED`).

### Posso aprovar minha própria solicitação?

Não. A segregação de funções vale para todos os papéis, inclusive `ADMIN`. O solicitante também não pode ser o proprietário da própria solicitação.

## Identidades e acessos

### O que é uma NHI?

Uma identidade não humana: serviço, bot, conta de integração ou chave de API. Ela tem dono e contrato, mas não passa por MFA interativo. O controle equivalente é rotação de segredo, escopo mínimo e monitoração.

### O que é um acesso órfão?

É uma conta ativa cuja justificativa acabou: contrato encerrado ou vencido, ou inatividade acima de 30 dias. A varredura identifica e audita; a revogação é uma decisão humana ou um evento de ciclo de vida.

### O que é TTL?

É a janela máxima de validade do acesso. No provisionamento, vale o menor valor entre o fim do contrato e 90 dias. A decisão de manter ou reduzir renova por 90 dias; revogar encerra no dia.

### Qual a diferença entre RBAC e ABAC?

RBAC define o que o seu papel pode fazer. ABAC avalia atributos do acesso — contrato, MFA, TTL e PAM — para decidir se a sessão é permitida, restrita, desafiada ou negada.

### O que é PAM?

Privileged Access Management. É o controle que autoriza, grava e monitora sessões privilegiadas. No MVP, o BeyondTrust PAM está em dry-run.

### O que é SoD?

Segregação de funções. Impede que a mesma pessoa solicite e aprove, ou que concentre etapas incompatíveis. É aplicada no backend, não apenas na interface.

## Campanha e auditoria

### O que é a campanha de recertificação?

É a revisão periódica das identidades. A campanha Q4/2026 tem marcos D+5 em 09/12/2026 e D+7 em 11/12/2026. Cada identidade recebe uma recomendação e uma decisão humana.

### A auditoria é realmente imutável?

A trilha é append-only no banco, com trigger que bloqueia `UPDATE` e `DELETE`, e hash chain SHA-256. Isso prova integridade local. WORM externo, timestamp autoritativo e SIEM são fase 2.

### Como exporto evidências?

Na aba **Auditoria & Exceções**, use **Exportar CSV**. A API também expõe `GET /api/audit/export.csv`. O arquivo inclui todos os eventos, com BOM UTF-8 e hashes.

### Posso apagar um evento de auditoria?

Não pela aplicação. O trigger bloqueia alterações. Correções devem ser registradas como um novo evento. Um administrador com acesso direto ao banco poderia desativar o trigger; por isso a custódia externa é importante na fase 2.

### O que a verificação de integridade faz?

Recalcula a cadeia inteira, compara com os hashes persistidos e retorna `valid`, `checked`, `total`, `brokenAt` e o `head`. A verificação também gera um evento `AUDIT_VERIFIED`.

## Operação e limitações

### A documentação é pública? Tem segredos?

O portal `/docs/` é público e sanitizado. Ele não inclui senhas, segredos TOTP, tokens de setup, chaves, IPs internos ou detalhes sensíveis de operação. A aplicação exige login.

### Como restauro a demonstração?

A restauração da seed é um procedimento operacional destrutivo, executado pelo operador com backup e confirmação explícita. Não há botão de reset na interface de produção.

### O sistema tem API?

Sim. A API REST está documentada em [API REST](../referencia/api.md). Ela usa sessão em cookie, same-origin e TOTP; não há OAuth ou API key nesta fase.

### O que fica para a fase 2?

SSO/MFA individual, integrações reais, WORM/SIEM, cópia off-site, CI/CD, monitoração, campanhas configuráveis, catálogo real de entitlements, criação de NHI pelo portal e pentest.

### O sistema substitui um IAM corporativo?

Não. Ele demonstra o fluxo de governança de terceiros e produz evidências. Para uso corporativo real, precisa integrar os sistemas de identidade, PAM, RH e service desk da organização.

### Como reporto um problema?

Acione o operador ou administrador da plataforma. O MVP não tem canal público de incidentes nem bug bounty.

## Próximas leituras

- [Introdução](../index.md)
- [Primeiros passos](../comecando/primeiros-passos.md)
- [Limitações e changelog](limitacoes-changelog.md)
