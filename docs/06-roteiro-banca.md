# Roteiro operacional da banca

Este roteiro complementa a aba **Roteiro da Banca**. Ele descreve o que fazer
antes, durante e depois da apresentação, com os usuários e a ordem recomendada
para não consumir a seed antes da hora.

## 1. Antes de começar (T-30 min)

1. Confirme os containers:

   ```bash
   docker compose ps
   curl -fsS http://127.0.0.1:3000/healthz
   ```

2. Confirme a URL pública e o simulador (`/simulator/`) em uma janela anônima.
3. Abra o simulador uma vez e clique em **Pausar** para deixar a animação
   congelada antes da fala.
4. Restaure a seed limpa **somente se** o banco tiver sido alterado em ensaios:

   ```bash
   docker compose exec -T -e FORCE_SEED=true \
     -e ALLOW_DESTRUCTIVE_SEED=true app node server/seed.js
   ```

5. Confira os números: 7 identidades, 3 solicitações, 5 eventos iniciais.
6. Abra o autenticador TOTP no celular e sincronize o relógio.
7. Deixe duas janelas do navegador prontas:
   - janela A: apresentação (admin);
   - janela B: anônima, para trocar de papel sem perder a sessão.
8. Tenha o CSV de auditoria baixado como plano B.
9. Tenha o acesso local via Proxmox/SSH como plano C.

## 2. Sequência sugerida (15 min)

### 2.1 Abertura e Visão Geral — 2 min

**Usuário:** Ana Ribeiro (`admin@minijohnson.local`)

- Mostre os quatro KPIs: 7 identidades, 7 pendentes, 2 riscos críticos e 5 eventos de auditoria.

- Explique a tese: ABAC + PAM + agente explicável + decisão humana.
- Destaque o selo “Integrações dry-run”.
- Mostre os gráficos de decisão e fadiga.

### 2.2 Inventário e Matriz — 2 min

**Usuário:** Ana Ribeiro

- Mostre os três tipos de terceiros:
  - Consultoria de TI & Cloud;
  - Manutenção Predial & IoT;
  - Suporte Técnico & Service Desk.
- Mostre as sete identidades, incluindo a NHI `ID-004`.
- Explique a matriz Terceiro × Sistema × Permissão × Prazo × Aprovador.
- Destaque TTL, proprietário e evidência.

### 2.3 Ciclo de Vida e ABAC — 3 min

**Usuário:** Ana Ribeiro

- Percorra as seis etapas.
- Abra o simulador ABAC e mostre:
  1. tudo válido → **PERMITIDO**;
  2. contrato falso → **NEGADO**;
  3. MFA falso → **DESAFIO_MFA**;
  4. PAM falso → **RESTRITO**.
- Execute o evento **Fim de Contrato** em `ID-003` (Marcos Vinicius).
  - Mostre a suspensão, o risco Crítico e a decisão reaberta.
- Se quiser preservar `ID-003`, use `ID-007` como alternativa.

### 2.4 Campanha — 4 min

**Usuário:** Mariana Costa (`mariana.costa@minijohnson.local`)

- Mostre a campanha `CAMP-Q4-2026` com D+5 (09/12) e D+7 (11/12).
- Explique a triagem XAI: só baixo risco, sempre supervisionada.
- Abra `ID-002` (Camila Duarte):
  - recomendação **Reduzir**;
  - lembre que `Admin Financeiro + QA` é permissão privilegiada e que **qualquer decisão** exige `CISO` ou `ADMIN`; a proprietária não registra a decisão sozinha.
- Mostre a solicitação privilegiada `REQ-2026-002`:
  - a proprietária aprova a primeira etapa;
  - depois o CISO aprova a segunda.
- Se o tempo permitir, mostre a criação de uma nova solicitação com o sponsor.

**Usuário:** Carlos Silva (`carlos.silva@minijohnson.local`)

- Registre a decisão **Reduzir** na `ID-002`, com justificativa e evidência.
- Confirme a alteração de permissão e o TTL.
- Aprove a etapa CISO da solicitação privilegiada.
- Mostre a identidade provisionada com TTL.

### 2.5 Auditoria e Exceções — 3 min

**Usuário:** Helena Souza (`helena.souza@minijohnson.local`)

- Execute a varredura de órfãos:
  - `ID-003`, `ID-006` e `ID-007` (ou o que restou após o evento).
- Explique o SLA D+5/D+7 e execute a simulação:
  - contas pendentes são suspensas e escaladas.
- Verifique a integridade da hash chain:
  - todos os registros verificados, hash head exibido.
- Exporte o CSV e mostre as colunas de hash anterior/atual.
- Abra um evento e mostre ator, justificativa, evidência e ticket.

### 2.6 Fechamento — 1 min

**Usuário:** Ana Ribeiro ou Helena

- Retome os critérios da banca:
  - 3 tipos de terceiros;
  - 7 identidades (6 humanas + 1 NHI);
  - 6 etapas;
  - 4 atributos ABAC;
  - TTL;
  - campanha;
  - SLA;
  - órfãos;
  - auditoria;
  - evidências.
- Reforce o que é real e o que é dry-run.
- Apresente as limitações e a fase 2.

## 3. Plano B — túnel indisponível

A URL definitiva é `https://minijohnsoniamguard.clebson.dev.br`, publicada por
um túnel nomeado do Cloudflare. O Quick Tunnel de fallback foi removido. Se a
URL pública falhar:

1. Acesse o Proxmox em `192.168.1.10`.
2. Entre no CT 180 (ou no CT 101/102, se o túnel estiver lá).
3. Verifique:

   ```bash
   systemctl status cloudflared
   docker compose -f /opt/minijohnson/docker-compose.yml ps
   curl -fsS http://127.0.0.1:3000/healthz
   curl -fsS http://10.10.10.180:3000/healthz
   ```

4. Se o túnel nomeado estiver parado:

   ```bash
   systemctl restart cloudflared
   journalctl -u cloudflared -n 50 --no-pager
   ```

5. Plano C: criar um túnel SSH local para `127.0.0.1:3000` ou apresentar
   diretamente no CT com um navegador local.

> O `cloudflared` pode rodar no CT 180 com origem `http://127.0.0.1:3000` ou nos
> CTs 101/102 com origem `http://10.10.10.180:3000`. O host Proxmox não tem rota
> para `10.10.10.0/24`, mas os três CTs estão na mesma `vmbr1`.

## 4. Depois da banca

- Não é necessário resetar se a apresentação terminou.
- Se for reutilizar o ambiente, restaure a seed limpa.
- Baixe uma cópia do CSV e do dump do banco como evidência.
- Registre a URL utilizada e a versão da política XAI (`2026.12-v1`).

## 5. Frases de segurança para a arguição

- “O agente recomenda; a decisão é humana e auditada.”
- “A integração é dry-run nesta fase; o contrato de API e a evidência já estão
  modelados.”
- “A hash chain prova integridade local; o WORM externo é fase 2.”
- “A segregação de funções impede que o solicitante aprove a própria
  solicitação.”
- “Acesso privilegiado exige duas aprovações: proprietário e CISO.”
- “O TTL é aplicado no provisionamento e verificado por job diário.”
