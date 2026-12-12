# Primeiros passos

Este guia leva você do login à primeira tarefa em cada perfil. A plataforma foi desenhada para ser usada no navegador, sem instalação de cliente.

## Acesso

**URL de demonstração:** <https://minijohnsoniamguard.clebson.dev.br>

As credenciais são nominais e fornecidas pelo administrador da plataforma. Esta documentação é pública e **não reproduz senhas, segredos TOTP, tokens de setup ou chaves de criptografia**.

<div class="callout callout-warning">
<p><strong>Nunca compartilhe seu código TOTP.</strong> O código de seis dígitos é pessoal e muda a cada 30 segundos. Em caso de perda do autenticador, acione o administrador para reconfigurar o segundo fator.</p>
</div>

## Login em duas etapas

1. Abra a URL da plataforma.
2. Informe o **e-mail corporativo** e a **senha**.
3. Clique em **Continuar**.
4. Gere o código de **6 dígitos** no aplicativo autenticador **daquela conta** e informe na segunda etapa.
5. Clique em **Entrar com MFA**.

O servidor valida a senha com Argon2id, cria um desafio curto e só cria a sessão depois de validar o TOTP individual. O cookie de sessão é `HttpOnly`, `SameSite=Lax` e `Secure` quando a aplicação está atrás de HTTPS. O desafio expira em 5 minutos e aceita no máximo 5 tentativas.

**Primeiro acesso sem TOTP:** a própria tela de login exibe o QR Code, pede a confirmação de um código e mostra os **códigos de recuperação** uma única vez. Guarde-os fora do navegador. Cada usuário tem um segredo próprio; não existe segredo compartilhado entre perfis.

| Situação | O que fazer |
| --- | --- |
| `INVALID_CREDENTIALS` | Confira e-mail e senha |
| `INVALID_MFA` | Gere um novo TOTP; confira o relógio do celular ou use um código de recuperação |
| `MFA_CHALLENGE_EXPIRED` | Informe e-mail e senha novamente |
| Sessão expirada | Faça login novamente; a sessão padrão dura 8 horas |
| TOTP sempre inválido | Use um código de recuperação ou peça ao administrador para reconfigurar o autenticador |
| Login em loop | Verifique `COOKIE_SECURE` e `APP_ORIGIN` no deploy |

## As cinco abas

| Aba | Para que serve |
| --- | --- |
| **Visão Geral & Tese** | KPIs, gráficos de decisão, pilares da tese e indicadores de fadiga |
| **Inventário & Matriz** | Tipos de terceiros, inventário de identidades e matriz terceiro × sistema × permissão × prazo × aprovador |
| **Ciclo de Vida & ABAC** | Seis etapas do ciclo, simulador ABAC, eventos de contrato, função e inatividade |
| **Campanha de Recertificação** | Fila de revisão, recomendações do agente, decisões e solicitações pendentes |
| **Auditoria & Exceções** | Órfãos, SLA, verificação da hash chain, log e exportação CSV |

O botão **Nova Solicitação (Jira)** aparece para ADMIN, SPONSOR e IAM_ANALYST. O botão **Sair** encerra a sessão no servidor e limpa o cookie.

## Simulador visual

O botão **Simulador** no cabeçalho abre `/simulator/` em uma nova aba. A página é
pública, não exige login e não faz chamadas à API.

- A simulação começa animada; use **Pausar** para congelar antes de explicar.
- **Campanha Agora**, **Log**, velocidade e alternância ABAC/RBAC são controles
  locais da demonstração.
- **Reset** reinicia apenas o estado da simulação. Ele **não** restaura a seed,
  a auditoria ou os dados da plataforma.
- O aviso “dados fictícios” permanece visível na página.

## Primeiras tarefas por perfil

### Sponsor ou solicitante

1. Abra **Nova Solicitação (Jira)**.
2. Preencha nome da identidade, fornecedor, sistema, proprietário, permissão, fim de contrato e justificativa.
3. Envie e acompanhe o ticket gerado em **Campanha de Recertificação**.
4. Não aprove a própria solicitação: a segregação de funções bloqueia essa ação.

### Aprovador (proprietário)

1. Abra **Campanha de Recertificação** e localize a solicitação pendente.
2. Confira o contexto, o contrato e a justificativa.
3. Aprove ou rejeite com justificativa.
4. Se a solicitação for privilegiada, a etapa CISO será exigida depois.

### CISO

1. Revise a solicitação privilegiada após a aprovação do proprietário.
2. Registre a aprovação CISO com justificativa.
3. Acompanhe a campanha e as exceções.
4. Execute a simulação de SLA quando necessário.

### Auditor

1. Abra **Auditoria & Exceções**.
2. Execute a varredura de órfãos.
3. Verifique a integridade da hash chain.
4. Exporte o CSV com a trilha completa.

### Analista IAM

1. Use **Ciclo de Vida & ABAC** para simular eventos e avaliar atributos.
2. Aplique a triagem supervisionada de baixo risco na campanha.
3. Crie solicitações quando necessário.

## Navegação e atalhos

- A barra de abas permanece no topo; o estado é persistido no servidor a cada ação.
- Filtros de inventário e campanha são locais e não alteram os dados.
- O botão **Documentação** abre este portal em uma nova aba, sem sair da aplicação.
- O botão **Simulador** abre a simulação visual em outra aba, também sem sair da aplicação.
- Em telas menores, o menu lateral da documentação vira um drawer.

## O que fazer depois

| Objetivo | Próxima leitura |
| --- | --- |
| Entender papéis e regras de aprovação | [Perfis e permissões](perfis-permissoes.md) |
| Entender o modelo de dados | [Terceiros e identidades](../conceitos/terceiros-identidades.md) |
| Criar e aprovar uma solicitação | [Solicitações e aprovações](../guias/solicitacoes-aprovacoes.md) |
| Conduzir a recertificação | [Recertificação e exceções](../guias/recertificacao-excecoes.md) |
| Integrar via API | [API REST](../referencia/api.md) |
