# Glossário

Termos de IAM, governança, auditoria e operação usados na plataforma e nesta documentação.

## A–C

| Termo | Definição |
| --- | --- |
| **ABAC** | Attribute-Based Access Control. Controle de acesso baseado em atributos, como contrato, MFA, TTL e PAM. |
| **Acesso órfão** | Conta ativa cuja justificativa terminou: contrato encerrado, contrato vencido ou inatividade prolongada. |
| **Aprovação** | Registro formal de uma etapa de decisão. No MVP, as etapas são `OWNER` e `CISO`. |
| **Argon2id** | Algoritmo de hash de senha resistente a GPU e side-channel, usado para armazenar senhas. |
| **Auditoria** | Trilha de eventos que registra quem fez o quê, quando, com qual justificativa e evidência. |
| **Campanha** | Ciclo periódico de recertificação de acessos. No MVP, `CAMP-Q4-2026`. |
| **CISO** | Chief Information Security Officer. Papel responsável por aprovar acesso privilegiado e decidir sobre privilégios na recertificação. |
| **Contrato** | Vínculo temporal entre fornecedor e empresa; define a base legal e o prazo máximo do acesso. |
| **CSV** | Formato de exportação da trilha de auditoria, com BOM UTF-8 e hashes. |

## D–H

| Termo | Definição |
| --- | --- |
| **Decisão** | Resultado humano da recertificação: `Manter`, `Reduzir` ou `Revogar`. |
| **Dry-run** | Integração simulada de forma explícita, sem chamada real ao sistema externo. |
| **D+5 / D+7** | Marcos de SLA da campanha: alerta/cobrança e escalonamento com suspensão. |
| **Entitlement** | Permissão ou direito específico dentro de um sistema. |
| **Entra ID** | Microsoft Entra ID, provedor de identidade corporativo. No MVP, integração dry-run. |
| **Evidência** | Referência verificável que sustenta uma decisão: ticket, log, contrato, sessão PAM. |
| **Fastify** | Framework HTTP em Node.js usado pela API. |
| **Hash chain** | Encadeamento de hashes em que cada evento cobre o hash anterior, permitindo detectar adulteração. |
| **Helmet** | Middleware de headers de segurança do Fastify. |

## I–M

| Termo | Definição |
| --- | --- |
| **IAM** | Identity and Access Management. Gestão de identidades e acessos. |
| **Identidade** | Registro de uma pessoa ou serviço que acessa sistemas; no MVP, `ID-001`... |
| **IdP** | Identity Provider. Provedor de identidade, como Entra ID. |
| **JIT** | Just-in-time access. Concessão temporária e sob demanda de privilégio. |
| **Jira Service Management** | Sistema de tickets e fluxo de atendimento; no MVP, conector dry-run. |
| **LGPD** | Lei Geral de Proteção de Dados. O MVP usa dados sintéticos; uso real exige avaliação jurídica. |
| **Menor privilégio** | Conceder apenas o acesso necessário para a função e pelo menor tempo possível. |
| **MFA** | Autenticação multifator. No MVP, senha + TOTP. |
| **MVP** | Minimum Viable Product. Versão mínima funcional para demonstrar valor e validar o fluxo. |

## N–R

| Termo | Definição |
| --- | --- |
| **NHI** | Non-Human Identity. Identidade não humana: serviço, bot, chave de API ou conta de integração. |
| **PAM** | Privileged Access Management. Controle de sessões privilegiadas, cofres e gravação. |
| **PEP** | Policy Enforcement Point. Ponto que aplica uma decisão de política de acesso. |
| **PostgreSQL** | Banco de dados relacional usado para persistência. |
| **RBAC** | Role-Based Access Control. Controle de acesso baseado em papéis. |
| **Recertificação** | Revisão periódica que confirma, reduz ou revoga um acesso existente. |
| **Reduzir** | Decisão que mantém o acesso com permissão menor e novo TTL. |
| **Revogar** | Decisão que encerra o acesso e marca a identidade como `Revogado`. |
| **Risco** | Classificação `Baixo`, `Médio`, `Alto` ou `Crítico` atribuída à identidade. |

## S–Z

| Termo | Definição |
| --- | --- |
| **SLA** | Service Level Agreement. Prazo e consequência para uma decisão; na campanha, D+5 e D+7. |
| **SoD** | Segregation of Duties. Impede que a mesma pessoa concentre etapas incompatíveis. |
| **Sponsor** | Papel que patrocina e solicita o acesso de um terceiro. |
| **Suspenso** | Estado em que o acesso está bloqueado preventivamente, mas a identidade não foi revogada. |
| **Ticket** | Identificador da solicitação no service desk; no MVP, `JIRA-5xxx`. |
| **TOTP** | Time-based One-Time Password. Código de 6 dígitos que muda a cada 30 segundos. |
| **TTL** | Time To Live. Janela máxima de validade do acesso. |
| **WORM** | Write Once, Read Many. Armazenamento que não permite alteração após a escrita. |
| **XAI** | Explainable AI. No MVP, motor determinístico que explica a recomendação com os atributos que a dispararam. |
| **Zod** | Biblioteca de validação de schemas usada nas rotas. |

## Próximas leituras

- [Conceitos](../conceitos/terceiros-identidades.md)
- [API REST](../referencia/api.md)
- [Perguntas frequentes](faq.md)
