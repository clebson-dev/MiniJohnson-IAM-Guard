# API REST

A API do MiniJohnson IAM Guard é uma API HTTP/JSON servida pelo Fastify. Ela alimenta a interface e pode ser usada por scripts, testes e integrações. Nesta fase, a autenticação é por **sessão em cookie** e o acesso é same-origin; não há OAuth, API keys ou tokens de serviço.

## Convenções

| Item | Valor |
| --- | --- |
| Base | `https://minijohnsoniamguard.clebson.dev.br/api` |
| Formato | JSON UTF-8 |
| Autenticação | Cookie de sessão `mj_sid` |
| Sessão padrão | 8 horas |
| Cookies | `HttpOnly`, `SameSite=Lax`, `Secure` atrás de HTTPS |
| Limite de corpo | 1 MB |
| Rate limit global | 300 requisições por minuto por IP |
| Rate limit de login | 10 tentativas por minuto por IP |
| CORS | Não habilitado; same-origin |
| Versionamento | Não há prefixo de versão; mudanças incompatíveis exigem nova versão do app |

### Autenticação

1. Faça `POST /api/auth/login` com e-mail e senha.
2. Se a conta ainda não tiver TOTP individual, a resposta traz `status: "enrollment_required"` com QR Code e segredo pendente.
3. Caso contrário, a resposta traz `status: "totp_required"` e o servidor grava um desafio curto no cookie `mj_mfa` (5 minutos).
4. Faça `POST /api/auth/login/totp` com o código de 6 dígitos (ou um código de recuperação).
5. O servidor valida o TOTP individual e só então cria a sessão opaca no cookie `mj_sid`.
6. Envie o cookie `mj_sid` em todas as chamadas autenticadas.
7. `POST /api/auth/logout` revoga a sessão.

```bash
# Etapa 1: senha
curl -sS -c cookies.txt \
  -H 'Content-Type: application/json' \
  -d '{"email":"seu.email@example.com","password":"SUA_SENHA"}' \
  https://minijohnsoniamguard.clebson.dev.br/api/auth/login

# Etapa 2: TOTP individual (o cookie mj_mfa vai no cookie jar)
curl -sS -b cookies.txt -c cookies.txt \
  -H 'Content-Type: application/json' \
  -d '{"token":"123456"}' \
  https://minijohnsoniamguard.clebson.dev.br/api/auth/login/totp
```

```bash
curl -sS -b cookies.txt \
  https://minijohnsoniamguard.clebson.dev.br/api/state
```

O código TOTP muda a cada 30 segundos. Em automação, gere-o com a semente **daquele usuário**; nunca coloque a semente no código-fonte. Cada conta tem um segredo próprio, configurado no primeiro login ou por um link one-time gerado pelo ADMIN. O endpoint de bootstrap `/api/setup` existe apenas em desenvolvimento (`SETUP_ENABLED=true`).

### Origem e CSRF

Requisições de mutação (`POST`, `PUT`, `PATCH`, `DELETE`) feitas pelo navegador enviam o header `Origin`. O servidor aceita a origem configurada em `APP_ORIGIN` ou a origem do próprio host. Uma origem diferente retorna `CSRF_ORIGIN`.

```bash
curl -sS -b cookies.txt -X POST \
  -H 'Origin: https://minijohnsoniamguard.clebson.dev.br' \
  -H 'Content-Type: application/json' \
  -d '{"justification":"Aprovado conforme contrato e escopo."}' \
  https://minijohnsoniamguard.clebson.dev.br/api/requests/REQ-2026-001/approve
```

O cookie `SameSite=Lax` é a primeira camada; a validação de origem é a camada complementar.

## Resumo dos endpoints

| Método | Caminho | Papéis | Função |
| --- | --- | --- | --- |
| `GET` | `/healthz` | Público | Prontidão do processo (sem banco) |
| `GET` | `/api/health` | Público | Saúde da API e do banco |
| `GET` | `/api/setup?token=...` | Token de setup (dev) | Bootstrap de desenvolvimento; 404 em produção |
| `POST` | `/api/auth/login` | Público | Etapa 1: valida e-mail + senha e cria o desafio de MFA |
| `POST` | `/api/auth/login/totp` | Público + desafio | Etapa 2: valida TOTP/recovery e cria a sessão |
| `POST` | `/api/auth/enroll/verify` | Público + desafio | Confirma o enrolment e devolve recovery codes |
| `POST` | `/api/enrollment/inspect` | Público | Valida o link one-time e mascara o e-mail |
| `POST` | `/api/enrollment/start` | Público | Confirma a senha e revela o QR/segredo pendente |
| `POST` | `/api/enrollment/verify` | Público | Ativa o TOTP, cria sessão e devolve recovery codes |
| `POST` | `/api/auth/logout` | Público | Encerra a sessão |
| `GET` | `/api/auth/session` | Público | Usuário da sessão atual ou `null` |
| `GET` | `/api/admin/users` | `ADMIN` | Lista contas e estado de MFA |
| `POST` | `/api/admin/users/:id/enrollment-link` | `ADMIN` | Gera link one-time de enrolment |
| `POST` | `/api/admin/users/:id/reset-totp` | `ADMIN` | Apaga TOTP/recovery e revoga sessões |
| `GET` | `/api/config` | Público | Modo da aplicação e configuração visível |
| `GET` | `/api/state` | Autenticado | Estado completo usado pela interface |
| `GET` | `/api/requests` | Autenticado | Lista solicitações |
| `POST` | `/api/requests` | `ADMIN`, `SPONSOR`, `IAM_ANALYST` | Cria solicitação |
| `POST` | `/api/requests/:id/approve` | `ADMIN`, `APPROVER`, `CISO` | Aprova a etapa pendente |
| `POST` | `/api/requests/:id/reject` | `ADMIN`, `APPROVER`, `CISO` | Rejeita a solicitação |
| `POST` | `/api/identities/:id/decision` | `ADMIN`, `APPROVER`, `CISO` | Recertifica uma identidade |
| `POST` | `/api/campaigns/:id/triage` | `ADMIN`, `IAM_ANALYST` | Triagem de baixo risco |
| `POST` | `/api/abac/evaluate` | Autenticado | Avalia os quatro atributos ABAC |
| `POST` | `/api/lifecycle/events` | `ADMIN`, `APPROVER`, `CISO`, `IAM_ANALYST` | Aplica evento de ciclo de vida |
| `GET` | `/api/orphans/scan` | `ADMIN`, `AUDITOR`, `CISO` | Consulta órfãos sem gravar evento |
| `POST` | `/api/orphans/scan` | `ADMIN`, `AUDITOR`, `CISO` | Consulta e audita a varredura |
| `POST` | `/api/sla/simulate` | `ADMIN`, `AUDITOR`, `CISO` | Simula o escalonamento D+7 |
| `GET` | `/api/identities` | Autenticado | Lista identidades |
| `GET` | `/api/audit` | Autenticado | Lista eventos (`limit` até 2.000) |
| `GET` | `/api/audit/verify` | Autenticado | Verifica a hash chain |
| `GET` | `/api/audit/export.csv` | Autenticado | Exporta a trilha completa em CSV |
| `GET` | `/api/audit/export` | Autenticado | Redireciona para o CSV |

## Detalhes

### `GET /healthz`

Verifica apenas se o processo está de pé. Não consulta o banco. Usado pelo healthcheck do container.

```json
{
  "ok": true,
  "mode": "production"
}
```

### `GET /api/health`

Consulta o banco e retorna o horário do servidor.

```json
{
  "ok": true,
  "database": true,
  "time": "2026-12-09T12:00:00.000Z"
}
```

### `POST /api/auth/login`

Etapa 1. Valida e-mail e senha, mas **não cria sessão**.

```json
{
  "email": "seu.email@example.com",
  "password": "SUA_SENHA"
}
```

Resposta quando o TOTP já está configurado:

```json
{
  "status": "totp_required",
  "email": "seu.email@example.com",
  "challengeExpiresAt": "2026-12-11T12:05:00.000Z"
}
```

Resposta quando a conta ainda não tem TOTP (enrolment):

```json
{
  "status": "enrollment_required",
  "email": "seu.email@example.com",
  "issuer": "MiniJohnson IAM Guard",
  "challengeExpiresAt": "2026-12-11T12:05:00.000Z",
  "enrollment": {
    "secret": "BASE32SECRET",
    "uri": "otpauth://totp/...",
    "qrDataUrl": "data:image/png;base64,..."
  }
}
```

Erros de credencial são genéricos (`INVALID_CREDENTIALS`) para não revelar se o e-mail existe.

### `POST /api/auth/login/totp`

Etapa 2. Envie o cookie `mj_mfa` recebido na etapa 1.

```json
{
  "token": "123456"
}
```

Também aceita um código de recuperação no formato `XXXX-XXXX`. Em caso de sucesso, retorna o usuário, o método (`TOTP` ou `RECOVERY_CODE`) e grava o cookie de sessão `mj_sid`. O evento `AUTH_LOGIN` é registrado na auditoria. O desafio tem no máximo 5 tentativas e expira em 5 minutos.

### `POST /api/auth/enroll/verify`

Conclui o enrolment iniciado pela etapa 1. Envie o cookie `mj_mfa` e o primeiro código gerado pelo autenticador.

```json
{
  "token": "123456"
}
```

Resposta:

```json
{
  "user": { "id": "...", "name": "...", "totpEnabled": true },
  "recoveryCodes": ["ABCD-EFGH", "..."]
}
```

Os códigos de recuperação são exibidos **uma única vez**; o banco guarda apenas o hash SHA-256 de cada um. O evento `AUTH_TOTP_ENROLLED` é auditado.

### `POST /api/enrollment/inspect`

Valida um link one-time de enrolment gerado pelo ADMIN. O token de 256 bits é
enviado no corpo, nunca na URL do servidor.

```json
{
  "token": "TOKEN_ONE_TIME"
}
```

Resposta: `{ "emailMasked": "fe***@minijohnson.local", "expiresAt": "..." }`.
O e-mail completo não é revelado. Link inválido, expirado ou já usado retorna
404; tentativas excessivas retornam 429.

### `POST /api/enrollment/start`

Confirma a senha atual do próprio usuário e inicia o enrolment.

```json
{
  "token": "TOKEN_ONE_TIME",
  "password": "SUA_SENHA"
}
```

Resposta: `{ "status": "totp_required", "enrollment": { "secret": "...", "uri": "...", "qrDataUrl": "data:image/png;base64,..." } }`.
O segredo só aparece depois da senha correta. Cada token aceita no máximo 5
tentativas e expira em `ENROLLMENT_LINK_MINUTES` (15 por padrão).

### `POST /api/enrollment/verify`

Ativa o TOTP com o primeiro código do autenticador.

```json
{
  "token": "TOKEN_ONE_TIME",
  "code": "123456"
}
```

Resposta: `{ "user": { ... }, "recoveryCodes": ["ABCD-EFGH", "..."] }`. O token
é consumido, as sessões antigas são revogadas, uma nova sessão é criada e o
evento é auditado. O link é de uso único.

### `GET /api/admin/users`

Lista contas com papel, título, estado de MFA, data de enrolment e validade do
link ativo. Exige `ADMIN`; qualquer outro papel autenticado recebe 403.

### `POST /api/admin/users/:id/enrollment-link`

Gera um link one-time `/enroll.html#token=...`. O token fica no fragmento da URL
e não é enviado ao servidor nem registrado em logs de proxy. A resposta inclui
`link`, `expiresAt` e os dados públicos do usuário. Requer `ADMIN`.

### `POST /api/admin/users/:id/reset-totp`

Apaga o segredo TOTP, os códigos de recuperação e os links pendentes do usuário,
revoga todas as sessões e registra auditoria. O próximo login volta ao enrolment.
Requer `ADMIN`.

### `POST /api/auth/logout`

Encerra a sessão, revoga o token no banco e limpa o cookie. Retorna `{ "ok": true }`.

### `GET /api/auth/session`

Retorna o usuário da sessão ou `null`. Não exige autenticação, mas também não cria sessão.

### `GET /api/config`

Retorna o modo da aplicação, o emissor TOTP e a configuração pública. **Em produção, mantenha `DEMO_HINTS=false`**: quando habilitado, esse endpoint inclui dados de demonstração que não devem ser expostos.

### `GET /api/state`

É o endpoint agregado da interface. Retorna:

- usuário atual e papel;
- identidades;
- solicitações e aprovações;
- usuários, fornecedores e sistemas;
- campanha;
- os 400 eventos de auditoria mais recentes;
- metadados (`appMode`, conectores, política XAI, hora do servidor).

A resposta é grande e muda com frequência. Para integrações, prefira os endpoints específicos.

### `GET /api/requests`

Lista solicitações com fornecedor, sistema, proprietário, solicitante e aprovações.

```json
{
  "requests": [
    {
      "id": "REQ-2026-001",
      "ticket": "JIRA-5120",
      "identityName": "Rafael Mendes (Consultoria Alpha)",
      "status": "Pendente",
      "privileged": false,
      "approvals": []
    }
  ]
}
```

### `POST /api/requests`

```json
{
  "identityName": "Priscila Nunes (DBA)",
  "vendorId": "00000000-0000-0000-0000-000000000000",
  "systemId": "00000000-0000-0000-0000-000000000000",
  "permission": "Admin Temporário DB (JIT)",
  "justification": "Migração do banco de produção no fim de semana; sessão gravada e janela de 4h.",
  "contractEndDate": "2027-03-15",
  "ownerId": "00000000-0000-0000-0000-000000000000",
  "privileged": true
}
```

Resposta: `{ "request": { ... } }`, com status `Pendente` e ticket gerado.

Erros: `VALIDATION`, `CONTRACT_END`, `INVALID_REFERENCE`, `SOD_VIOLATION`.

### `POST /api/requests/:id/approve`

```json
{
  "justification": "Aprovado conforme contrato e escopo de menor privilégio."
}
```

Resposta quando a etapa do proprietário é concluída e ainda falta CISO:

```json
{
  "ok": true,
  "fullyApproved": false,
  "awaitingCiso": true,
  "identityId": null,
  "request": {
    "id": "REQ-2026-002",
    "status": "Pendente",
    "approvals": [
      {
        "stage": "OWNER",
        "decision": "Aprovado",
        "approver": "Mariana Costa",
        "justification": "Aprovado conforme contrato e escopo de menor privilégio.",
        "createdAt": "09/12/2026 10:00:00"
      }
    ]
  }
}
```

Quando a última etapa é concluída:

```json
{
  "ok": true,
  "fullyApproved": true,
  "awaitingCiso": false,
  "identityId": "ID-008",
  "request": {
    "id": "REQ-2026-002",
    "status": "Provisionada"
  }
}
```

Erros: `SOD_VIOLATION`, `NOT_OWNER`, `CISO_REQUIRED`, `ALREADY_APPROVED`, `REQUEST_CLOSED`.

### `POST /api/requests/:id/reject`

```json
{
  "justification": "Fora do escopo contratado; necessário renegociar o aditivo."
}
```

Resposta: `{ "ok": true, "request": { ... } }`, com status `Rejeitada`.

### `POST /api/identities/:id/decision`

```json
{
  "action": "Reduzir",
  "deadline": "90 dias",
  "justification": "O uso real é de QA; a permissão administrativa não se justifica.",
  "evidence": "JIRA-5120 / revisão de acessos Q4"
}
```

Resposta:

```json
{
  "identity": {
    "id": "ID-002",
    "status": "Ativo",
    "permission": "Operador Financeiro (somente leitura)",
    "previousPermission": "Admin Financeiro + QA",
    "decision": "Reduzir",
    "validUntil": "2027-03-09"
  }
}
```

Erros: `NOT_OWNER`, `CISO_REQUIRED`, `ALREADY_REVOKED`, `VALIDATION`, `NOT_FOUND`.

### `POST /api/campaigns/:id/triage`

```json
{}
```

Resposta:

```json
{
  "ok": true,
  "count": 1,
  "names": ["Juliana Ribeiro"],
  "message": "1 conta(s) de baixo risco triada(s) pelo Agente."
}
```

A triagem grava a decisão e a evidência, mas não altera status, permissão ou TTL.

### `POST /api/abac/evaluate`

```json
{
  "contractActive": true,
  "mfaValid": true,
  "ttlValid": true,
  "pamAccess": false,
  "identityId": "ID-004"
}
```

Resposta:

```json
{
  "tone": "amber",
  "decision": "RESTRITO",
  "title": "ACESSO RESTRITO (SEM PRIVILÉGIO):",
  "message": "Permitido apenas em nível padrão (Jira/QA). Operações administrativas bloqueadas fora do BeyondTrust PAM."
}
```

### `POST /api/lifecycle/events`

```json
{
  "type": "fim_contrato",
  "identityId": "ID-003"
}
```

Tipos: `fim_contrato`, `mudanca_funcao`, `inatividade`.

Resposta: `{ "ok": true, "message": "...", "identity": { ... } }`.

### `GET /api/orphans/scan`

```json
{
  "orphans": [
    {
      "id": "ID-003",
      "name": "Marcos Vinicius",
      "status": "Ativo",
      "risk": "Crítico"
    }
  ]
}
```

### `POST /api/orphans/scan`

Mesma resposta, mas grava `ORPHAN_SCAN` com a lista de IDs e a contagem. Não suspende nem revoga.

### `POST /api/sla/simulate`

```json
{
  "ok": true,
  "count": 3,
  "names": ["Camila Duarte", "Juliana Ribeiro", "Lucas Ferreira"],
  "message": "3 conta(s) sem revisão no prazo tiveram privilégios suspensos temporariamente e foram escalonadas para o CISO."
}
```

### `GET /api/identities`

Lista as identidades no formato usado pela interface.

### `GET /api/audit?limit=400`

Retorna os eventos mais recentes. O limite padrão é 400 e o máximo é 2.000.

### `GET /api/audit/verify`

```json
{
  "valid": true,
  "checked": 5,
  "total": 5,
  "brokenAt": null,
  "head": "4f0c..."
}
```

A verificação grava `AUDIT_VERIFIED`.

### `GET /api/audit/export.csv`

Retorna `text/csv; charset=utf-8` com BOM, em anexo. Colunas: `ID`, `DataHoraUTC`, `Evento`, `Identidade`, `Acao`, `Ator`, `Justificativa`, `Evidencia`, `HashAnterior`, `Hash`.

## Formato de erro

```json
{
  "error": "Mensagem legível.",
  "code": "CODIGO"
}
```

| Código | HTTP | Quando ocorre |
| --- | --- | --- |
| `VALIDATION` | 400 | Corpo inválido segundo o schema Zod |
| `CONTRACT_END` | 400 | Data de contrato ausente, inválida ou passada |
| `INVALID_REFERENCE` | 400 | Fornecedor, sistema ou proprietário inexistente |
| `INVALID_LOGIN` | 400 | Corpo da etapa 1 incompleto |
| `INVALID_CREDENTIALS` | 401 | E-mail ou senha inválidos |
| `INVALID_MFA` | 401 | TOTP ou código de recuperação inválido/expirado |
| `MFA_CHALLENGE_EXPIRED` | 401 | Desafio ausente ou expirado; refaça a etapa 1 |
| `MFA_TOO_MANY_ATTEMPTS` | 429 | Limite de 5 tentativas do desafio excedido |
| `UNAUTHENTICATED` | 401 | Sessão ausente, expirada ou revogada |
| `FORBIDDEN` | 403 | Papel sem permissão para a operação |
| `SOD_VIOLATION` | 403 | Conflito de segregação de funções |
| `NOT_OWNER` | 403 | Aprovador não é o proprietário |
| `CISO_REQUIRED` | 403 | Etapa privilegiada sem CISO |
| `CSRF_ORIGIN` | 403 | Origem da mutação não permitida |
| `NOT_FOUND` | 404 | Recurso inexistente |
| `REQUEST_CLOSED` | 409 | Solicitação já concluída |
| `ALREADY_APPROVED` | 409 | Etapas já registradas |
| `ALREADY_REVOKED` | 409 | Identidade já revogada |
| — | 429 | Rate limit excedido |
| `ERROR` | 500 | Erro interno; em produção a mensagem é genérica |

## Limites e comportamento

- **Sem paginação** para identidades, solicitações e estado. A auditoria tem `limit`.
- **Sem idempotency key**. Repetir uma criação pode gerar outra solicitação.
- **Sem versionamento de API**. Fixe a versão do app no cliente.
- **Sem CORS**. A API é para a mesma origem da interface.
- **Sem token de serviço**. Automação precisa manter uma sessão e renovar o TOTP.
- **Sem chamadas reais** a Jira, Entra ID, PAM ou ERP.
- **Erros 500** não expõem detalhes em produção.

## Próximas leituras

- [Dados e status](dados-status.md)
- [Arquitetura e segurança](../operacao/arquitetura-seguranca.md)
- [Solicitações e aprovações](../guias/solicitacoes-aprovacoes.md)
