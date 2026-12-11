# Terceiros e identidades

O MiniJohnson IAM Guard governa o acesso de **terceiros** — pessoas e sistemas que não fazem parte do quadro próprio, mas precisam operar sistemas da empresa. A unidade de controle é a **identidade**: o registro que liga uma pessoa ou um serviço a um fornecedor, um contrato, um sistema, uma permissão, um proprietário e um prazo.

O MVP trabalha com **3 tipos de terceiros**, **4 fornecedores** e **7 identidades** de demonstração: 6 humanas e 1 não humana (NHI).

## Os três tipos de terceiros

| Tipo | O que cobre | Fornecedores na seed | Riscos típicos | Controles aplicados |
| --- | --- | --- | --- | --- |
| **Consultoria de TI & Cloud** | Projetos, migrações, administração de banco, ERP e auditoria externa | TechNova Consultoria, CyberAudit Partners | Acesso administrativo amplo, credenciais compartilhadas, projeto que termina e conta que continua ativa | PAM com sessão gravada, TTL, dupla aprovação, revisão do proprietário |
| **Manutenção Predial & IoT** | BMS/SCADA, HVAC, sensores e gateways de telemetria | ClimaFrio Engenharia | Acesso a sistemas operacionais e IoT, chaves de API sem rotação, impacto físico | Dono de Facilities, acesso JIT, segmentação de rede, inventário de NHI |
| **Suporte Técnico & Service Desk** | Atendimento N1/N2, reset de senha e filas do Jira | HelpDesk Pro | Reset de credenciais, excesso de filas, rotatividade alta | Menor privilégio, MFA, SoD, revisão por campanha |

Os tipos não são apenas rótulos: eles definem o contexto de risco, os sistemas normalmente envolvidos e o tipo de evidência esperada. O campo `type` da identidade é copiado do fornecedor no momento da solicitação.

## Inventário de demonstração

| ID | Identidade | Fornecedor | Sistema | Permissão | Proprietário | Risco | Recomendação |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `ID-001` | Lucas Ferreira | TechNova | BeyondTrust PAM (Banco PRD) | Admin Temporário DB (JIT) | Mariana Costa | Médio | Manter |
| `ID-002` | Camila Duarte | TechNova | ERP SAP S/4HANA | Admin Financeiro + QA | Mariana Costa | Alto | Reduzir |
| `ID-003` | Marcos Vinicius | ClimaFrio | Sistema Predial BMS/SCADA | Operador HVAC Unidade SP | Roberto Almeida | Crítico | Revogar |
| `ID-004` | svc-iot-telemetry-sp | ClimaFrio | Gateway IoT / API Interna | API Key Leitura/Escrita | Roberto Almeida | Médio | Reduzir |
| `ID-005` | Juliana Ribeiro | HelpDesk Pro | Jira Service Management | Agente N1 Atendimento | Fernanda Lima | Baixo | Manter |
| `ID-006` | Bruno Santana | HelpDesk Pro | Microsoft Entra ID | Reset de Senha N1 | Fernanda Lima | Alto | Revogar |
| `ID-007` | Thiago Nogueira | CyberAudit | BeyondTrust PAM + Logs SIEM | Leitor de Logs (Auditoria) | Fernanda Lima | Crítico | Revogar |

<div class="callout callout-info">
<p><strong>Leia a coluna de risco com o contexto.</strong> Na seed, todas as identidades estão com status <code>Ativo</code>; o risco e a recomendação antecipam problemas que a campanha, a varredura de órfãos e os eventos de ciclo de vida vão tratar. Não confunda “Ativo” com “saudável”.</p>
</div>

### O que cada identidade ensina

- **ID-001** é o caso de uso ideal: contrato vigente, MFA, PAM JIT e uso recente. A recomendação inicial da seed é manter, mas a renovação continua sujeita à decisão humana.
- **ID-002** tem permissão administrativa no ERP, mas o uso observado é de QA. É o exemplo clássico de **excesso de privilégio**: a recomendação é reduzir, não revogar.
- **ID-003** tem contrato encerrado e conta ativa. É um **acesso órfão**, com risco crítico e recomendação de revogação imediata.
- **ID-004** é uma **identidade não humana**: uma chave de API de telemetria, sem MFA, com permissão de leitura/escrita e rotação pendente. O tratamento é reduzir escopo e rotacionar o segredo.
- **ID-005** é o caso de baixo risco: uso diário compatível com a função e MFA. Pode passar pela triagem supervisionada.
- **ID-006** está inativa há 47 dias. A recomendação é revogar e abrir a discussão sobre mudança de função no fornecedor.
- **ID-007** é uma conta de auditoria externa cujo projeto terminou, mas que ainda consultou logs recentemente. Outro caso de órfão, este com acesso a evidências sensíveis. O proprietário agora é Fernanda Lima, separando a operação de auditoria da decisão de segurança do CISO.

## Identidades humanas e não humanas

O MVP diferencia os dois casos pelo campo `is_nhi` e por alguns atributos operacionais.

| Aspecto | Identidade humana | Identidade não humana (NHI) |
| --- | --- | --- |
| Exemplos | Consultor, técnico de campo, agente de service desk | Serviço, bot, conta de integração, chave de API |
| Autenticação | Senha + TOTP; MFA é pré-requisito | Chave/token gerenciado; MFA interativo não se aplica |
| Uso esperado | Interativo e identificável | Automatizado e frequente |
| Dono | Gestor interno do sistema | Dono técnico responsável pelo serviço |
| Riscos específicos | Compartilhamento de credencial, saída sem revogação | Chave sem rotação, escopo amplo, segredo em código |
| Controles | SoD, MFA, PAM, TTL, campanha | Rotação, cofre de segredos, escopo mínimo, monitoração |

A NHI `ID-004` representa o segundo caso: ela aparece no inventário, tem dono, contrato, sistema, permissão e recomendação, mas **não passa por MFA**. O motor XAI trata NHI com permissão ampla como caso de redução de escopo, não como conta humana esquecida.

<div class="callout callout-warning">
<p><strong>Limitação do MVP.</strong> O fluxo de solicitação atual cria identidades humanas: o provisionamento grava <code>is_nhi=false</code>. A NHI de demonstração faz parte da seed. Criação e rotação de NHI pelo portal ficam para a fase 2.</p>
</div>

## Proprietários e responsabilidade

Toda identidade e toda solicitação têm um **proprietário interno** (`owner_id`). O proprietário é quem conhece a necessidade de negócio e responde por ela:

- aprova a solicitação na etapa `OWNER`;
- recertifica a identidade na campanha;
- pode reduzir ou revogar o acesso;
- não pode aprovar a própria solicitação (segregação de funções);
- para acesso privilegiado, divide a decisão com o CISO.

Na interface, o proprietário é escolhido entre usuários com papel `APPROVER`, `CISO` ou `ADMIN`. O backend também impede que o solicitante seja o proprietário da própria solicitação.

Os sistemas da seed têm donos explícitos: Roberto Almeida responde por ERP, BMS/SCADA e Gateway IoT; Fernanda Lima responde por Entra ID, SIEM e Jira; Mariana Costa responde por PAM. Uma mesma pessoa pode responder por mais de um sistema, mas nenhum sistema crítico concentra dono e decisor de segurança na mesma pessoa.

## Contratos: a fonte de verdade temporal

Cada identidade está ligada a um contrato. O contrato tem código, início, fim e status (`Ativo`, `Encerrado` ou `Suspenso`). O fim do contrato é uma das condições mais importantes do modelo:

- o TTL do provisionamento é limitado pela data de término do contrato;
- contrato encerrado ou vencido classifica a conta ativa como **órfã**;
- o evento de **fim de contrato** encerra o contrato, suspende a identidade e recomenda revogação;
- a data de término é exibida na interface ao lado do status da identidade.

Contratos da seed usam o padrão `CT-2026-00N`. Quando uma solicitação é provisionada, o sistema cria um contrato com o código `CT-<ticket>` — por exemplo, `CT-JIRA-5122`.

## Como uma identidade nasce

No MVP, identidades não são criadas diretamente no banco pela interface. O caminho é sempre uma **solicitação**:

1. Um `SPONSOR`, `ADMIN` ou `IAM_ANALYST` cria a solicitação com identidade, fornecedor, sistema, permissão, justificativa, fim de contrato e proprietário.
2. O proprietário aprova; se a permissão for privilegiada, o CISO também aprova.
3. O provisionamento cria o contrato, gera o próximo `ID-00N`, calcula o TTL e grava a identidade com status `Ativo`, decisão `Pendente` e recomendação do agente.
4. O evento `IDENTITY_PROVISIONED` entra na trilha de auditoria.

O provisionamento é **dry-run** para Entra ID e BeyondTrust PAM: o sistema registra a intenção, o TTL e a evidência, mas não chama os tenants reais nesta fase.

## Evidências por identidade

| Evidência | Onde aparece |
| --- | --- |
| Ticket da solicitação | `requests.ticket`, no formato `JIRA-5xxx` |
| Contrato | `contracts.code`, status e datas |
| Aprovações | `approvals`, com etapa, decisor, justificativa e data |
| Decisão de recertificação | `identities.decision_*` e evento `RECERTIFICATION_DECISION` |
| Recomendação do agente | `ai_recommendation`, `ai_reason` e política `2026.12-v1` |
| Sessão privilegiada | `controls`, `pam_jit` e eventos de PAM em dry-run |
| Trilha imutável | `audit_log`, com hash chain SHA-256 |

## Próximas leituras

- [Ciclo de vida](ciclo-vida.md) — o que acontece em cada etapa e quais eventos alteram o estado.
- [ABAC e TTL](abac-ttl.md) — como contrato, MFA, TTL e PAM são avaliados.
- [Campanha, SLA e órfãos](campanha-sla.md) — como as identidades acima são revisadas.
- [Dados e status](../referencia/dados-status.md) — tabelas, enums e convenções de ID.
