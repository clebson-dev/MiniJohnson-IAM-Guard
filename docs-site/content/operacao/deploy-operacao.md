# Deploy e operação

Este guia é para quem opera a plataforma: subir o ambiente, atualizar, verificar saúde, fazer backup, restaurar, diagnosticar e manter a segurança. Ele não publica credenciais, chaves, tokens de túnel nem endereços internos.

## Pré-requisitos

- Linux com Docker Engine 24+ e Docker Compose v2 (ambiente validado: Docker 29.x e Compose v5.x).
- Domínio público e túnel Cloudflare configurado para o app.
- PostgreSQL 16 (imagem do Compose).
- Acesso administrativo restrito ao host.
- `.env` preenchido e protegido.
- Backup local com espaço suficiente para 14 dias.

## Variáveis de ambiente

| Variável | Obrigatória | Padrão | Observação |
| --- | :---: | --- | --- |
| `NODE_ENV` | Não | `production` | O Compose fixa `production`; localmente o padrão do código é `development` |
| `APP_MODE` | Não | `production` | Modo exposto em `/healthz` e `/api/state`; não altera RBAC nem o seed |
| `PORT` | Não | `3000` | Porta interna do Fastify |
| `HOST` | Não | `0.0.0.0` | Bind interno do container |
| `APP_BIND_IP` | Não | `127.0.0.1` | Interface do host publicada pelo Compose |
| `DATABASE_URL` | Sim | — | Montada pelo Compose a partir do `POSTGRES_PASSWORD` |
| `POSTGRES_PASSWORD` | Sim | — | Senha forte; não reutilize |
| `TOTP_ENCRYPTION_KEY` | Sim | — | 32 bytes em base64; gere com `openssl rand -base64 32` |
| `COOKIE_SECURE` | Não | `true` | `true` atrás de HTTPS |
| `APP_ORIGIN` | Sim | vazio | Origem pública exata, com `https://` |
| `TRUST_PROXY` | Não | `true` | Necessário atrás do túnel |
| `SESSION_HOURS` | Não | `8` | Duração da sessão |
| `TOTP_ISSUER` | Não | `MiniJohnson IAM Guard` | Nome exibido no autenticador |
| `MFA_CHALLENGE_MINUTES` | Não | `5` | Validade do desafio entre senha e TOTP |
| `DEMO_HINTS` | Não | `false` | **Mantenha `false` em produção** |
| `LOG_LEVEL` | Não | `info` | Use `info` ou `warn` em produção |
| `JOBS_ENABLED` | Não | `true` | Habilita TTL, órfãos e SLA |
| `AUTO_MIGRATE` | Não | `true` | Migrações idempotentes no start |
| `FORCE_SEED` | Não | `false` | Destrutivo; exige confirmação explícita |
| `ALLOW_DESTRUCTIVE_SEED` | Não | `false` | Trava adicional em produção |

<div class="callout callout-danger">
<p><strong>Nunca versione o <code>.env</code>.</strong> Ele contém a senha do banco, a chave de criptografia TOTP e credenciais de bootstrap. Guarde em cofre ou armazenamento seguro, com acesso restrito. Variáveis exclusivas de demonstração não são documentadas neste portal público.</p>
</div>

## Primeiro deploy

1. Copie o projeto para o host.
2. Crie o `.env` a partir do exemplo e preencha os segredos.
3. Proteja o arquivo: `chmod 600 .env`.
4. Suba os serviços:

```bash
docker compose up -d --build
```

O build executa:

- `npm ci` em um estágio com dependências de build;
- compilação do Tailwind da aplicação e do simulador;
- cópia dos assets locais;
- geração do portal `/docs/` a partir de `docs-site/`;
- runtime enxuto com dependências de produção.

5. Verifique a saúde:

```bash
curl -fsS http://127.0.0.1:3000/healthz
```

6. Configure o túnel nomeado para apontar para a aplicação na rede privada.
7. Acesse o domínio público, faça login e valide o portal `/docs/` e o simulador `/simulator/`.
8. Verifique a hash chain e exporte um CSV inicial.

### Serviços do Compose

| Serviço | Papel |
| --- | --- |
| `app` | Fastify, frontend, docs, jobs e healthcheck |
| `db` | PostgreSQL 16 com volume persistente |
| `backup` | Dump diário, compressão e retenção de 14 dias |
| `cloudflared` | Perfil opcional para túnel gerenciado |

O `app` só inicia depois do `db` saudável. O `backup` depende do `app` saudável para não gerar dump de um ambiente quebrado.

## Atualização

1. **Faça backup antes.**
2. Verifique se há mudanças de schema ou variáveis.
3. Reconstrua e suba:

```bash
docker compose build app
docker compose up -d app
```

4. Acompanhe o start:

```bash
docker compose logs -f app
```

5. Valide:
   - `/healthz`;
   - login em duas etapas com TOTP individual;
   - uma página de docs e o simulador;
   - `GET /api/audit/verify`;
   - uma operação de leitura e uma de escrita em ambiente de teste.

As migrações são idempotentes (`CREATE TABLE IF NOT EXISTS`, `CREATE OR REPLACE FUNCTION`). Ainda assim, mudanças destrutivas exigem janela e backup.

O build já publica o simulador (`/simulator/`) e o portal (`/docs/`). Um hot patch
com `docker cp` é apenas emergencial: ele não sobrevive a restart do container
nem a um novo build. Para persistir a mudança, reconstrua a imagem.

### Rollback

Não há pipeline de CI/CD nem imagem versionada por tag no MVP. O rollback é operacional:

1. pare o app;
2. restaure a versão anterior do código;
3. restaure o banco, se o schema mudou;
4. reconstrua a imagem;
5. valide a hash chain e o login.

Guarde o CSV de auditoria antes de qualquer rollback com restauração de banco.

## Jobs

Os jobs rodam no fuso `America/Sao_Paulo`:

| Horário | Job | Efeito |
| --- | --- | --- |
| 06:00 | TTL | Suspende identidades ativas com `valid_until` vencido |
| 06:15 | Órfãos | Identifica e audita contas órfãs; não suspende sozinho |
| 06:30 | SLA D+7 | Suspende pendentes da campanha após o marco |

Para desabilitar temporariamente: `JOBS_ENABLED=false`. Use com cautela; o TTL deixa de ser aplicado automaticamente.

## Backup

O container `backup` executa um loop diário:

```text
pg_dump -> gzip -> /backups/minijohnson-AAAAmmdd-HHMMSS.sql.gz
find /backups -mtime +14 -delete
```

Boas práticas:

- monitore espaço em disco;
- valide o gzip (`gzip -t`);
- confira o tamanho dos arquivos (um dump vazio é sinal de falha);
- teste a restauração em ambiente separado;
- copie o dump para fora do host (fase 2, mas recomendado desde já);
- registre a data do último backup testado.

### Restauração

Procedimento geral:

1. Avise os usuários e pare o app para evitar escritas.
2. Guarde um CSV da auditoria atual, se possível.
3. Descomprima o dump e restaure no banco.
4. Suba o app.
5. Verifique `/healthz`, login, dados e hash chain.
6. Exporte um novo CSV.

A seed não sobrescreve um banco populado sem confirmação explícita. Ainda assim, a restauração é destrutiva para os dados posteriores ao dump.

<div class="callout callout-warning">
<p><strong>Backup não testado não é backup.</strong> A retenção de 14 dias é local. Perda do host, ransomware ou corrupção do volume podem atingir o banco e os backups. A cópia off-site e o WORM são prioridades da fase 2.</p>
</div>

## Diagnóstico

| Sintoma | Verifique | Ação |
| --- | --- | --- |
| `502` no domínio | `docker compose ps`, logs do app, túnel | Suba o app; confira a origem do túnel |
| `/healthz` falha | processo, porta, logs | Reinicie o app; veja o erro de inicialização |
| Login em loop | `COOKIE_SECURE`, `APP_ORIGIN`, HTTPS | Ajuste a origem e o cookie |
| `UNAUTHENTICATED` constante | expiração, relógio, cookie | Faça login; confira o horário do host |
| TOTP inválido | relógio do celular, segredo individual | Sincronize o relógio; use recovery code ou reenrole a conta |
| Banco unhealthy | volume, senha, logs do `db` | Confira `POSTGRES_PASSWORD` e espaço |
| 429 | rate limit | Aguarde a janela; revise automação |
| Hash chain inválida | restauração, alteração manual | Investigue; preserve o CSV; não “conserte” o passado |
| Backup vazio | logs do `backup`, permissões | Corrija e gere um dump manual |

### Logs

```bash
docker compose ps
docker compose logs -f app
docker compose logs -f db
docker compose logs -f backup
```

Em produção, `disableRequestLogging` reduz o ruído. Erros 500 são registrados no log do app, mas a resposta ao cliente é genérica.

## Segurança operacional

- Mantenha o `.env` com permissão `600`.
- Não publique a porta do banco.
- Restrinja a porta do app à rede do túnel.
- Use firewall no host.
- Rotacione `TOTP_ENCRYPTION_KEY` com procedimento de reencriptação (fase 2) ou recadastre os TOTPs.
- Conclua o bootstrap administrativo e desative o mecanismo de setup.
- Mantenha `DEMO_HINTS=false`.
- Mantenha apenas o túnel nomeado ativo; não reative Quick Tunnels.
- Monitore disco, CPU e memória.
- Atualize dependências com revisão e teste.
- Faça backup antes de atualizar.
- Verifique a hash chain após mudanças.

## Reset da demonstração

A restauração da seed é um procedimento **destrutivo** e não está disponível como botão na interface de produção. Ela deve ser executada apenas pelo operador, com backup, confirmação explícita e ciência de que usuários, solicitações, identidades e auditoria serão recriados.

Em produção, o modo `production` e a trava `ALLOW_DESTRUCTIVE_SEED` impedem recriações acidentais. O procedimento detalhado fica na documentação operacional interna, não neste portal público.

## Checklist de go-live

- [ ] `.env` completo e protegido.
- [ ] `NODE_ENV=production`, `APP_MODE=production`.
- [ ] `TOTP_ENCRYPTION_KEY` e `POSTGRES_PASSWORD` fortes.
- [ ] `COOKIE_SECURE=true` e `APP_ORIGIN` exato.
- [ ] `DEMO_HINTS=false`; bootstrap administrativo concluído e desativado.
- [ ] App atrás de HTTPS, com HSTS e CSP.
- [ ] Porta do app restrita; banco sem porta pública.
- [ ] `/healthz` saudável.
- [ ] Login em duas etapas com TOTP individual validado.
- [ ] Enrolment e códigos de recuperação testados em uma conta de teste.
- [ ] Portal `/docs/` validado.
- [ ] Simulador `/simulator/` validado, sem chamadas à API.
- [ ] Hash chain verificada.
- [ ] Backup gerado, comprimido e testado.
- [ ] CSV exportado e guardado.
- [ ] Jobs habilitados.
- [ ] Túnel nomeado ativo; Quick Tunnel desativado.
- [ ] Runbook e contatos de incidente definidos.

## Próximas leituras

- [Arquitetura e segurança](arquitetura-seguranca.md)
- [Auditoria e evidências](../conceitos/auditoria.md)
- [Limitações e changelog](../apendices/limitacoes-changelog.md)
