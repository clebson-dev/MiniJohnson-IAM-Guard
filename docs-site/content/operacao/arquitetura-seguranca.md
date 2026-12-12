# Arquitetura e segurança

O MiniJohnson IAM Guard é uma aplicação web monolítica modular: um frontend estático, uma API Fastify, um PostgreSQL e um container de backup. A separação é simples de operar e suficiente para o MVP, sem introduzir filas, cache distribuído ou microsserviços.

## Visão de contexto

```text
┌──────────────┐        HTTPS        ┌────────────────────┐
│  Navegador   │ ──────────────────► │  Cloudflare        │
│  (usuário)   │                     │  DNS + TLS + Tunnel│
└──────────────┘                     └─────────┬──────────┘
                                               │ HTTP privado
                                               ▼
                                    ┌────────────────────┐
                                    │  Fastify (Node 22) │
                                    │  API + estáticos   │
                                    │  auth + XAI + jobs │
                                    └─────────┬──────────┘
                                              │ SQL
                                              ▼
                                    ┌────────────────────┐
                                    │  PostgreSQL 16     │
                                    └─────────┬──────────┘
                                              │ pg_dump diário
                                              ▼
                                    ┌────────────────────┐
                                    │  Backups locais    │
                                    │  retenção 14 dias  │
                                    └────────────────────┘
```

- O navegador fala HTTPS com o domínio público.
- O Cloudflare termina o TLS e encaminha para a aplicação por um túnel privado.
- A aplicação não expõe o banco; o PostgreSQL só é acessível na rede interna do Compose.
- O backup roda ao lado do banco, com volume local.

## Componentes

| Componente | Responsabilidade |
| --- | --- |
| Frontend | HTML, CSS compilado, JavaScript puro com ES Modules, Chart.js e Lucide locais |
| Simulador | Página estática em `/simulator/`, com CSS próprio e sem chamadas à API |
| Portal de docs | Site estático gerado a partir de Markdown, servido em `/docs/` |
| Fastify | Rotas REST, arquivos estáticos, autenticação, validação, XAI e jobs |
| PostgreSQL | Usuários, sessões, inventário, solicitações, aprovações, avaliações e auditoria |
| Backup | `pg_dump` diário comprimido, retenção local de 14 dias |
| Cloudflare Tunnel | Publicação do app sem abrir porta pública no host |
| Jobs | TTL, varredura de órfãos e SLA, no fuso `America/Sao_Paulo` |

## Fluxo de uma requisição

1. O navegador envia a requisição HTTPS ao domínio público.
2. O Cloudflare encaminha pelo túnel para o Fastify.
3. O Fastify aplica headers de segurança, rate limit e, para `/api/`, validação de origem.
4. A rota verifica a sessão (`mj_sid`) e o papel RBAC.
5. O corpo é validado com Zod; o acesso ao banco usa consultas parametrizadas.
6. A regra de negócio roda em transação quando há mais de uma escrita.
7. Eventos relevantes entram na trilha append-only com hash chain.
8. A resposta JSON volta ao navegador; os arquivos estáticos são servidos pelo mesmo processo.

## Camadas de segurança

### Autenticação

| Controle | Implementação |
| --- | --- |
| Senha | Argon2id, com parâmetros explícitos |
| Segundo fator | TOTP individual de 6 dígitos, janela de ±1 período, ou código de recuperação de uso único |
| Desafio de MFA | Cookie `HttpOnly` `mj_mfa`, 5 minutos, 5 tentativas, hash do token no banco |
| Erros | Mensagem genérica para credencial inválida |
| Rate limit | 10 tentativas por minuto por IP em cada etapa |
| Sessão | Criada somente após os dois fatores; token opaco de 32 bytes; banco guarda apenas SHA-256 |
| Cookie | `HttpOnly`, `SameSite=Lax`, `Secure` atrás de HTTPS, expiração de 8h |
| Segredo TOTP | Individual por usuário, cifrado com AES-256-GCM; chave em variável de ambiente |

O `TOTP_ENCRYPTION_KEY` é obrigatório em produção e precisa ter 32 bytes em base64. Sem ele, a aplicação não inicia.

### Autorização

- **RBAC** define o que cada papel pode fazer.
- **SoD** impede que o solicitante aprove ou rejeite a própria solicitação e impede que ele seja o proprietário dela.
- **Ownership** limita o `APPROVER` às identidades das quais é dono.
- **Dupla aprovação** exige CISO para acesso privilegiado.
- **Recertificação** exige CISO ou ADMIN para qualquer decisão sobre identidade com permissão privilegiada, inclusive Reduzir ou Revogar.
- **Triagem** é restrita a `ADMIN` e `IAM_ANALYST`, e apenas para baixo risco.

### Entrada e banco

- Zod valida corpos de requisição, enums, datas e limites de tamanho.
- O corpo é limitado a 1 MB.
- As consultas usam parâmetros (`$1`, `$2`), não interpolação de string.
- Transações envolvem aprovação + provisionamento + auditoria.
- IDs sequenciais usam `pg_advisory_xact_lock` para evitar corrida.
- A hash chain usa uma trava própria para serializar a inserção.

### Navegador

Headers aplicados pelo Helmet e pela configuração da aplicação:

| Header | Valor |
| --- | --- |
| `Content-Security-Policy` | `default-src 'self'`; `script-src 'self'`; `style-src 'self' 'unsafe-inline'`; `img-src 'self' data:`; `font-src 'self'`; `connect-src 'self'`; `frame-ancestors 'none'`; `object-src 'none'`; `base-uri 'self'`; `form-action 'self'` |
| `X-Content-Type-Options` | `nosniff` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` |
| `X-Frame-Options` | negado pelo Helmet |
| `Strict-Transport-Security` | aplicado pelo Helmet atrás de HTTPS |
| `Cache-Control` | `no-cache` para conteúdo não-API |

A CSP não permite scripts inline. O portal de documentação usa apenas arquivos externos em `/docs/assets/`; a interface principal usa módulos servidos pela própria origem. Isso reduz a superfície de XSS, mas não substitui escaping e revisão de conteúdo.

### CSRF

- O cookie de sessão é `SameSite=Lax`.
- Mutações com header `Origin` precisam coincidir com `APP_ORIGIN` ou com o host da requisição.
- Requisições server-side sem `Origin` são aceitas para permitir automação e smoke tests.
- Não há CORS habilitado; a API é same-origin.

### Auditoria

- `audit_log` é append-only por trigger.
- Cada evento encadeia o hash do anterior.
- A verificação recalcula a cadeia inteira.
- O CSV exporta a trilha completa.
- A trilha é local; WORM externo e SIEM são fase 2.

## Topologia de implantação

O MVP roda em um host Linux com Docker Compose:

- **app** — construtor multi-stage; o build compila o Tailwind da aplicação e do simulador e gera o portal de docs; o runtime roda como usuário `node`.
- **db** — PostgreSQL 16 com volume persistente e healthcheck.
- **backup** — `pg_dump` diário, gzip, retenção de 14 dias.
- **cloudflared** — perfil opcional para túnel gerenciado.

A porta da aplicação deve ser publicada apenas na interface privada usada pelo túnel, nunca em uma interface pública. O banco não publica porta.

## Fronteiras de confiança

| Fronteira | O que cruza | Controle |
| --- | --- | --- |
| Internet → Cloudflare | HTTP/HTTPS público | TLS, DNS, proteção de borda |
| Cloudflare → app | HTTP privado | Túnel autenticado, rede privada |
| Navegador → API | JSON, cookie | Sessão, CSRF, RBAC, validação |
| App → banco | SQL | Rede interna, credenciais, menor privilégio |
| App → integrações | Intenção de chamada | Dry-run explícito; nenhuma credencial real |
| Operador → host | Shell, Docker | Acesso administrativo restrito |

O portal `/docs/` é **público**. Ele é gerado a partir de conteúdo sanitizado e não inclui credenciais, tokens, chaves, IPs internos ou detalhes de operação sensíveis. A aplicação continua exigindo login.

## Modelo de ameaças resumido

| Ameaça | Mitigação | Limite atual |
| --- | --- | --- |
| Força bruta / credential stuffing | Rate limit, MFA, erro genérico | Sem bloqueio geográfico ou CAPTCHA |
| Roubo de sessão | Cookie HttpOnly/Secure/SameSite, 8h, revogação | Sem binding de dispositivo |
| CSRF | SameSite + Origin | Requisições sem Origin são aceitas para automação |
| XSS | CSP estrita, escaping, sem inline script | `style-src` permite inline |
| SQL injection | Consultas parametrizadas, Zod | — |
| Escalonamento de privilégio | RBAC, SoD, ownership, CISO | Regras textuais de privilégio |
| Adulteração da auditoria | Append-only, hash chain | Admin do banco pode desativar trigger |
| Vazamento de segredo | Env, AES-GCM, docs sanitizados | Rotação da chave exige reenrolamento |
| DDoS | Cloudflare, rate limit | Sem plano de capacidade dedicado |
| Supply chain | Lockfile, `npm ci`, dependências fixadas | Sem CI/CD ou SBOM formal |
| Perda de dados | Backup diário local, 14 dias | Sem cópia off-site |
| Indisponibilidade | Healthchecks, restart | Sem HA ou réplica |

## Limitações de segurança do MVP

1. **Sem SSO/SAML/OIDC.** A autenticação é local, com TOTP individual.
2. **Sem WORM externo.** A cadeia prova integridade local, não custódia.
3. **Sem SIEM.** Não há envio contínuo de eventos.
4. **Sem MFA resistente a phishing.** TOTP é melhor que senha, mas não é FIDO2.
5. **Sem segregação de rede avançada.** O MVP depende da rede privada e do túnel.
6. **Sem pentest formal.** O código tem testes e smoke test, não uma certificação.
7. **Sem LGPD/DPA completa.** Os dados são sintéticos; uso com dados reais exige avaliação jurídica e de privacidade.

## Checklist de endurecimento

- [ ] `NODE_ENV=production` e `APP_MODE=production`.
- [ ] `TOTP_ENCRYPTION_KEY` forte, exclusivo e fora do repositório.
- [ ] `POSTGRES_PASSWORD` forte e exclusivo.
- [ ] `COOKIE_SECURE=true` e `APP_ORIGIN` com o domínio público exato.
- [ ] `DEMO_HINTS=false`.
- [ ] Bootstrap administrativo concluído e desativado.
- [ ] Porta do app restrita à rede do túnel.
- [ ] Banco sem porta pública.
- [ ] Backup testado e monitorado.
- [ ] `docker compose ps` e `/healthz` saudáveis.
- [ ] Hash chain verificada após o deploy.
- [ ] CSV de auditoria exportado e guardado.
- [ ] Simulador `/simulator/` validado, sem chamadas à API.
- [ ] Túnel nomeado ativo e Quick Tunnel desativado.
- [ ] Acesso ao host e ao `.env` restrito.

## Próximas leituras

- [Deploy e operação](deploy-operacao.md)
- [Auditoria e evidências](../conceitos/auditoria.md)
- [Limitações e changelog](../apendices/limitacoes-changelog.md)
