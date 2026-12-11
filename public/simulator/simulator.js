const canvas = document.getElementById('circuit-canvas');
    const ctx = canvas.getContext('2d');
    const wrap = document.getElementById('canvas-wrap');

    // --- CONFIG & STATE ---
    let width = 1200;
    let height = 600;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    let isAbacAiMode = true;
    let isDarkMode = false;
    let zoomLevel = 1.0;
    let targetPopulation = 28;
    let timeSpeed = 1.0;
    let isPaused = false;
    let animId = null;
    let lastTime = 0;

    // Calendar & Campaign state
    const MONTHS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
    let simDays = 0;
    const CAMPAIGN_INTERVAL_DAYS = 90;
    let nextCampaignDay = 90;
    let campaignCount = 0;
    let campaignHistory = [];

    let enteredCount = 0;
    let blockedCount = 0;

    const VENDOR_POOL = [
      { name: 'TechNova',   color: '#0284c7' },
      { name: 'ClimaFrio',  color: '#059669' },
      { name: 'HelpDesk+',  color: '#7c3aed' },
      { name: 'AlphaCloud', color: '#0891b2' },
      { name: 'NexaIoT',    color: '#4f46e5' },
      { name: 'CyberAudit', color: '#db2777' },
      { name: 'VortexOps',  color: '#0d9488' }
    ];
    let activeVendors = [];
    let vendorPoolIdx = 0;

    let particles = [];
    let ripples = [];
    let scanWave = null;
    let logs = [];

    const NODES = {
      jira:    { x: 0.07, y: 0.30, label: 'JIRA',        sub: 'Solicitação',  color: '#0284c7' },
      rh:      { x: 0.07, y: 0.72, label: 'RH / ERP',    sub: 'Contratos',    color: '#4f46e5' },
      abac:    { x: 0.25, y: 0.50, label: 'ABAC + IA',   sub: 'Filtro Risco', color: '#0891b2' },
      blocked: { x: 0.25, y: 0.86, label: 'BLOQUEIO',    sub: 'Negado',       color: '#d97706' },
      entra:   { x: 0.43, y: 0.31, label: 'ENTRA ID',    sub: 'Humanos',      color: '#059669' },
      pam:     { x: 0.43, y: 0.69, label: 'BEYONDTRUST', sub: 'NHI & PAM',    color: '#7c3aed' },
      company: { x: 0.62, y: 0.50, label: 'MiniJohnson', sub: 'Sistemas Core',color: '#D71600', isChip: true },
      aiAgent: { x: 0.79, y: 0.25, label: 'AGENTE IA',   sub: 'Autônomo',     color: '#7c3aed' },
      revoke:  { x: 0.81, y: 0.74, label: 'REVOGAÇÃO',   sub: 'Saída / TTL',  color: '#D71600' },
      siem:    { x: 0.94, y: 0.50, label: 'SIEM LOG',    sub: 'Auditoria',    color: '#475569' }
    };

    function addLog(tag, text, tone = 'info') {
      logs.unshift({
        date: formatSimDate(simDays),
        tag,
        text,
        tone
      });
      if (logs.length > 10) logs.length = 10;
      document.getElementById('log-count').textContent = logs.length;
    }

    function formatSimDate(days) {
      const totalMonths = Math.floor(days / 30);
      const year = 2026 + Math.floor(totalMonths / 12);
      const month = MONTHS[totalMonths % 12];
      return `${month} ${year}`;
    }

    function nextVendorFromPool() {
      const v = VENDOR_POOL[vendorPoolIdx % VENDOR_POOL.length];
      vendorPoolIdx++;
      return { ...v, id: 'V-' + vendorPoolIdx };
    }

    function renderVendors() {
      const container = document.getElementById('vendors-container');
      container.innerHTML = activeVendors.map(v => `
        <button type="button" data-vendor-id="${v.id}" class="group inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-slate-50 hover:bg-red-50 border border-slate-200 hover:border-[#D71600] text-xs text-slate-700 font-medium transition cursor-pointer" title="Encerrar contrato com ${v.name}">
          <span class="w-2 h-2 rounded-full" style="background:${v.color}"></span>
          <span>${v.name}</span>
          <span class="text-slate-400 group-hover:text-[#D71600] font-bold">×</span>
        </button>
      `).join('');
    }

    function terminateVendor(vendorId) {
      const idx = activeVendors.findIndex(v => v.id === vendorId);
      if (idx === -1) return;
      const oldVendor = activeVendors[idx];
      const newVendor = nextVendorFromPool();
      activeVendors[idx] = newVendor;
      renderVendors();

      let affected = 0;
      particles.forEach(p => {
        if (p.vendorId === oldVendor.id && p.stage === 'inside_company') {
          affected++;
          if (isAbacAiMode) {
            p.stage = 'comp-revoke';
            p.t = 0;
            p.color = '#D71600';
            p.isOrphan = false;
          } else {
            p.isOrphan = true;
            p.color = '#D71600';
          }
        }
      });

      for (let i = 0; i < 6; i++) spawnIdentity(false, newVendor.id);

      addLog(
        'CONTRATO',
        `Contrato com ${oldVendor.name} encerrado (${affected} acessos ${isAbacAiMode ? 'revogados' : 'viraram órfãos'}). Substituída por ${newVendor.name}.`,
        isAbacAiMode ? 'warn' : 'danger'
      );
      renderLogsModal();
      addRipple(NODES.rh, '#D71600');
    };

    function runCampaign(manualTrigger = false) {
      campaignCount++;
      let maintained = 0;
      let revoked = 0;
      let orphansCleared = 0;
      let orphansMissed = 0;

      scanWave = { progress: 0, active: true };

      particles.forEach(p => {
        if (p.stage === 'inside_company' && !p.isAttack) {
          if (p.isOrphan || p.ttl <= 2.5) {
            if (isAbacAiMode) {
              if (p.isOrphan) orphansCleared++;
              revoked++;
              p.stage = 'comp-revoke';
              p.t = 0;
              p.color = '#D71600';
              p.isOrphan = false;
            } else {
              // Realistic RBAC Manual Campaign: human fatigue (rubber-stamping) misses ~70% of orphans!
              if (Math.random() < 0.30) {
                if (p.isOrphan) orphansCleared++;
                revoked++;
                p.stage = 'comp-revoke';
                p.t = 0;
                p.color = '#D71600';
                p.isOrphan = false;
              } else {
                orphansMissed++;
                maintained++;
                p.isOrphan = true;
                p.color = '#D71600';
                p.ttl = 12 + Math.random() * 10;
              }
            }
          } else {
            maintained++;
            if (isAbacAiMode) {
              p.color = '#059669';
              p.ttl = 10 + Math.random() * 12;
            }
          }
        }
      });

      const totalOrphansSeen = orphansCleared + orphansMissed;
      const efficacy = totalOrphansSeen === 0 ? 100 : Math.round((orphansCleared / totalOrphansSeen) * 100);
      const fatigueNote = isAbacAiMode
        ? `Agente IA analisou 100% da telemetria e removeu todos os ${orphansCleared} órfãos sem fadiga.`
        : `Fadiga de recertificação (rubber-stamping): revisão manual aprovou por engano ${orphansMissed} conta(s) órfã(s) (eficácia de ${efficacy}%).`;

      const camp = {
        num: campaignCount,
        date: formatSimDate(simDays),
        mode: isAbacAiMode ? 'ABAC + Agente IA' : 'RBAC (Manual)',
        maintained,
        revoked,
        orphansCleared,
        orphansMissed,
        efficacy,
        note: fatigueNote
      };

      campaignHistory.unshift(camp);
      if (campaignHistory.length > 12) campaignHistory.length = 12;

      addLog(
        `CAMPANHA #${camp.num}`,
        `${camp.mode}: ${maintained} mantidos, ${revoked} revogados (${orphansCleared} órfãos).`,
        isAbacAiMode ? 'ok' : 'warn'
      );
      renderLogsModal();
    }

    function openCampaignModal(selectedNum = null) {
      const titleEl = document.getElementById('modal-camp-title');
      const bodyEl = document.getElementById('modal-camp-body');

      if (campaignHistory.length === 0) {
        titleEl.textContent = 'Lista de Campanhas de Recertificação';
        bodyEl.innerHTML = `<div class="p-4 rounded-xl bg-slate-50 border border-slate-200 text-slate-500 text-center">Nenhuma campanha executada ainda. Aguarde a contagem regressiva ou clique em <strong>Campanha Agora</strong>.</div>`;
      } else {
        const activeCamp = selectedNum ? (campaignHistory.find(x => x.num === selectedNum) || campaignHistory[0]) : campaignHistory[0];
        titleEl.textContent = `Campanhas Executadas (${campaignHistory.length})`;
        const listHtml = `
          <div class="flex flex-wrap gap-1.5 pb-2 border-b border-slate-200">
            ${campaignHistory.map(c => `
              <button type="button" data-campaign-num="${c.num}" class="px-2.5 py-1 rounded-lg border text-xs mono font-semibold transition cursor-pointer ${c.num === activeCamp.num ? 'bg-[#D71600] text-white border-[#D71600]' : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-300'}">
                #${c.num} • ${c.date}
              </button>
            `).join('')}
          </div>
          <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 text-slate-800">
            <div class="flex items-center justify-between">
              <strong>Campanha #${activeCamp.num} (${activeCamp.date})</strong>
              <span class="px-2 py-0.5 rounded-full text-[11px] font-semibold ${activeCamp.mode.includes('ABAC') ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}">${activeCamp.mode}</span>
            </div>
            <div><strong>Mantidos / Renovados:</strong> ${activeCamp.maintained}</div>
            <div><strong>Revogados:</strong> ${activeCamp.revoked}</div>
            <div><strong>Órfãos Cortados:</strong> ${activeCamp.orphansCleared} <span class="text-rose-600 font-semibold">(${activeCamp.orphansMissed || 0} aprovados por fadiga)</span></div>
            <div><strong>Eficácia na Detecção:</strong> <span class="font-bold">${activeCamp.efficacy ?? 100}%</span></div>
          </div>
          <p class="text-slate-600 leading-relaxed">${activeCamp.note}</p>
        `;
        bodyEl.innerHTML = listHtml;
      }

      const m = document.getElementById('modal-campaign');
      m.classList.remove('hidden');
      m.classList.add('flex');
    };

    function renderLogsModal() {
      const list = document.getElementById('logs-list');
      if (logs.length === 0) {
        list.innerHTML = `<div class="text-slate-400 italic py-4 text-center">Nenhum evento registrado ainda.</div>`;
        return;
      }
      list.innerHTML = logs.map(l => {
        const badgeColor = l.tone === 'danger' ? 'bg-red-50 text-[#D71600] border-red-200'
          : l.tone === 'warn' ? 'bg-amber-50 text-amber-700 border-amber-200'
          : l.tone === 'ok' ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
          : 'bg-sky-50 text-sky-700 border-sky-200';
        return `
          <div class="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-start gap-2.5">
            <span class="mono text-[10px] text-slate-500 shrink-0 mt-0.5">${l.date}</span>
            <span class="px-1.5 py-0.5 rounded border text-[10px] mono font-semibold shrink-0 ${badgeColor}">${l.tag}</span>
            <span class="text-slate-700 leading-snug">${l.text}</span>
          </div>
        `;
      }).join('');
    }

    // --- CIRCUIT GEOMETRY ---
    function buildTracePoints(a, b, midRatio = 0.5) {
      const ax = a.x * width, ay = a.y * height;
      const bx = b.x * width, by = b.y * height;
      const mx = ax + (bx - ax) * midRatio;
      return [
        { x: ax, y: ay },
        { x: mx, y: ay },
        { x: mx, y: by },
        { x: bx, y: by }
      ];
    }

    function getTraces() {
      return [
        { id: 'jira-abac',   pts: buildTracePoints(NODES.jira, NODES.abac, 0.55),     color: 'rgba(2, 132, 199, 0.25)' },
        { id: 'rh-abac',     pts: buildTracePoints(NODES.rh, NODES.abac, 0.55),       color: 'rgba(79, 70, 229, 0.25)' },
        { id: 'abac-block',  pts: buildTracePoints(NODES.abac, NODES.blocked, 0.5),   color: 'rgba(217, 119, 6, 0.26)' },
        { id: 'abac-entra',  pts: buildTracePoints(NODES.abac, NODES.entra, 0.45),    color: 'rgba(5, 150, 105, 0.28)' },
        { id: 'abac-pam',    pts: buildTracePoints(NODES.abac, NODES.pam, 0.45),      color: 'rgba(124, 58, 237, 0.28)' },
        { id: 'entra-comp',  pts: buildTracePoints(NODES.entra, NODES.company, 0.5),  color: 'rgba(5, 150, 105, 0.30)' },
        { id: 'pam-comp',    pts: buildTracePoints(NODES.pam, NODES.company, 0.5),    color: 'rgba(124, 58, 237, 0.30)' },
        { id: 'comp-ai',     pts: buildTracePoints(NODES.company, NODES.aiAgent, 0.5),color: isAbacAiMode ? 'rgba(124, 58, 237, 0.30)' : 'rgba(148, 163, 184, 0.25)' },
        { id: 'ai-comp',     pts: buildTracePoints(NODES.aiAgent, NODES.company, 0.35),color: isAbacAiMode ? 'rgba(5, 150, 105, 0.26)' : 'rgba(148, 163, 184, 0.20)' },
        { id: 'ai-revoke',   pts: buildTracePoints(NODES.aiAgent, NODES.revoke, 0.5), color: 'rgba(235, 23, 0, 0.24)' },
        { id: 'comp-revoke', pts: buildTracePoints(NODES.company, NODES.revoke, 0.5), color: 'rgba(235, 23, 0, 0.28)' },
        { id: 'revoke-siem', pts: buildTracePoints(NODES.revoke, NODES.siem, 0.55),   color: 'rgba(235, 23, 0, 0.24)' }
      ];
    }

    function pointOnPolyline(pts, t) {
      const clamped = Math.max(0, Math.min(1, t));
      let total = 0;
      const segs = [];
      for (let i = 0; i < pts.length - 1; i++) {
        const dx = pts[i + 1].x - pts[i].x;
        const dy = pts[i + 1].y - pts[i].y;
        const len = Math.hypot(dx, dy);
        segs.push({ dx, dy, len, start: pts[i] });
        total += len;
      }
      let dist = clamped * total;
      for (const s of segs) {
        if (dist <= s.len || s === segs[segs.length - 1]) {
          const r = s.len === 0 ? 0 : dist / s.len;
          return { x: s.start.x + s.dx * r, y: s.start.y + s.dy * r };
        }
        dist -= s.len;
      }
      return pts[pts.length - 1];
    }

    function addRipple(normNode, color) {
      ripples.push({
        x: normNode.x * width,
        y: normNode.y * height,
        r: 10,
        alpha: 0.7,
        color
      });
    }

    function spawnIdentity(immediateInCompany = false, forcedVendorId = null) {
      const isNHI = Math.random() < 0.72;
      const vendor = forcedVendorId
        ? (activeVendors.find(v => v.id === forcedVendorId) || activeVendors[0])
        : activeVendors[Math.floor(Math.random() * activeVendors.length)];

      const baseColor = isNHI ? '#9333ea' : '#0088ff';
      const invalidAttr = Math.random() < 0.16;

      particles.push({
        id: Math.random().toString(36).slice(2),
        vendorId: vendor.id,
        isNHI,
        isAttack: false,
        attackType: null,
        isOrphan: false,
        color: baseColor,
        stage: immediateInCompany ? 'inside_company' : (Math.random() < 0.6 ? 'jira-abac' : 'rh-abac'),
        t: 0,
        speed: 0.42 + Math.random() * 0.22,
        orbitAngle: Math.random() * Math.PI * 2,
        orbitRadius: 22 + Math.random() * 38,
        ttl: 10 + Math.random() * 14,
        invalidAttr,
        trail: []
      });
    }

    function spawnAttack(type) {
      if (type === 'ddos') {
        for (let i = 0; i < 22; i++) {
          particles.push({
            id: 'atk-' + Math.random(),
            isNHI: true,
            isAttack: true,
            attackType: 'DDoS',
            isOrphan: false,
            color: '#f97316',
            stage: i % 2 === 0 ? 'jira-abac' : 'rh-abac',
            t: -i * 0.04,
            speed: 1.05 + Math.random() * 0.35,
            orbitAngle: Math.random() * Math.PI * 2,
            orbitRadius: 18 + Math.random() * 36,
            ttl: 7,
            invalidAttr: true,
            trail: []
          });
        }
        addLog('ATAQUE DDoS', isAbacAiMode ? 'Rajada DDoS interceptada pelo filtro ABAC + IA.' : 'Rajada DDoS sobrecarregou o portão RBAC!', isAbacAiMode ? 'warn' : 'danger');
      } else if (type === 'ransom') {
        for (let i = 0; i < 5; i++) {
          particles.push({
            id: 'ran-' + Math.random(),
            isNHI: true,
            isAttack: true,
            attackType: 'RANSOM',
            isOrphan: false,
            color: '#D71600',
            stage: 'inside_company',
            t: 0,
            speed: 0.75,
            orbitAngle: Math.random() * Math.PI * 2,
            orbitRadius: 16 + Math.random() * 30,
            ttl: 6,
            invalidAttr: true,
            trail: []
          });
        }
        addRipple(NODES.company, '#D71600');
        addLog('RANSOMWARE', isAbacAiMode ? 'Payload isolado pelo BeyondTrust PAM + Agente IA e ejetado.' : 'Ransomware circulando sem contenção automática no modo RBAC!', isAbacAiMode ? 'warn' : 'danger');
      } else if (type === 'lateral') {
        for (let i = 0; i < 4; i++) {
          particles.push({
            id: 'lat-' + Math.random(),
            isNHI: false,
            isAttack: true,
            attackType: 'LATERAL',
            isOrphan: false,
            color: '#f97316',
            stage: 'abac-pam',
            t: 0,
            speed: 0.65,
            orbitAngle: Math.random() * Math.PI * 2,
            orbitRadius: 20 + Math.random() * 32,
            ttl: 8,
            invalidAttr: true,
            trail: []
          });
        }
        addLog('MOV. LATERAL', isAbacAiMode ? 'Tentativa de movimentação lateral bloqueada por PAM + IA.' : 'Invasor tentando salto lateral entre sistemas no modo RBAC!', isAbacAiMode ? 'warn' : 'danger');
      }
      renderLogsModal();
    }

    // --- DRAWING ---
    function resizeCanvas() {
      const rect = wrap.getBoundingClientRect();
      width = Math.max(320, rect.width);
      height = Math.max(300, rect.height);
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function drawBackgroundGrid() {
      ctx.fillStyle = isDarkMode ? '#0f0f11' : '#f8fafc';
      ctx.fillRect(0, 0, width, height);
      const step = 32;
      ctx.strokeStyle = isDarkMode ? 'rgba(255, 255, 255, 0.045)' : 'rgba(148, 163, 184, 0.16)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = 0; x < width; x += step) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
      }
      for (let y = 0; y < height; y += step) {
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
      }
      ctx.stroke();
    }

    function drawTraces(traces) {
      for (const tr of traces) {
        ctx.strokeStyle = tr.color;
        ctx.lineWidth = 2.6;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.beginPath();
        tr.pts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
        ctx.stroke();
      }

      // AI Risk Feedback Line -> ABAC Gate
      const aiX = NODES.aiAgent.x * width, aiY = NODES.aiAgent.y * height;
      const abX = NODES.abac.x * width, abY = NODES.abac.y * height;
      ctx.save();
      ctx.setLineDash([6, 6]);
      ctx.lineDashOffset = isAbacAiMode && !isPaused ? -(performance.now() * 0.03 * timeSpeed) : 0;
      ctx.strokeStyle = isAbacAiMode ? 'rgba(124, 58, 237, 0.55)' : 'rgba(148, 163, 184, 0.35)';
      ctx.lineWidth = isAbacAiMode ? 2 : 1.2;
      ctx.beginPath();
      ctx.moveTo(aiX, aiY - 24);
      ctx.lineTo(aiX, height * 0.12);
      ctx.lineTo(abX, height * 0.12);
      ctx.lineTo(abX, abY - 24);
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = isAbacAiMode ? (isDarkMode ? '#c4b5fd' : '#6d28d9') : '#64748b';
      ctx.font = '700 11px JetBrains Mono, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(
        isAbacAiMode ? 'FEEDBACK DE RISCO IA → ABAC' : 'FEEDBACK IA DESATIVADO (RBAC)',
        (aiX + abX) / 2,
        height * 0.12 - 6
      );
    }

    function drawNodes() {
      for (const key in NODES) {
        const n = NODES[key];
        const x = n.x * width;
        const y = n.y * height;

        if (n.isChip) {
          const cw = Math.min(160, width * 0.16);
          const ch = Math.min(134, height * 0.27);
          ctx.strokeStyle = 'rgba(235, 23, 0, 0.45)';
          ctx.lineWidth = 2;
          for (let i = -3; i <= 3; i++) {
            const py = y + i * (ch / 8);
            ctx.beginPath();
            ctx.moveTo(x - cw / 2 - 10, py);
            ctx.lineTo(x - cw / 2, py);
            ctx.moveTo(x + cw / 2, py);
            ctx.lineTo(x + cw / 2 + 10, py);
            ctx.stroke();
          }

          ctx.fillStyle = isDarkMode ? '#18181b' : '#ffffff';
          ctx.strokeStyle = isAbacAiMode ? '#D71600' : '#f59e0b';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.roundRect(x - cw / 2, y - ch / 2, cw, ch, 14);
          ctx.fill();
          ctx.stroke();

          // Red J&J top accent bar on chip
          ctx.fillStyle = isAbacAiMode ? '#D71600' : '#d97706';
          ctx.beginPath();
          ctx.roundRect(x - cw / 2 + 10, y - ch / 2 + 8, cw - 20, 4, 2);
          ctx.fill();

          ctx.fillStyle = '#D71600';
          ctx.font = '800 15px Inter, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(n.label, x, y - 2);
          ctx.fillStyle = isDarkMode ? '#cbd5e1' : '#475569';
          ctx.font = '600 11px JetBrains Mono, monospace';
          ctx.fillText(n.sub, x, y + 14);
        } else {
          const r = width < 640 ? 18 : 23;
          let nodeColor = n.color;
          let label = n.label;
          let sub = n.sub;

          if (key === 'abac') {
            nodeColor = isAbacAiMode ? '#0891b2' : '#d97706';
            label = isAbacAiMode ? 'ABAC + IA' : 'RBAC GATE';
            sub = isAbacAiMode ? 'Atributos + Risco' : 'Só Cargo (Estático)';
          } else if (key === 'aiAgent' && !isAbacAiMode) {
            nodeColor = '#94a3b8';
            sub = 'Desativado';
          }

          ctx.fillStyle = isDarkMode ? '#18181b' : '#ffffff';
          ctx.strokeStyle = nodeColor;
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = nodeColor;
          ctx.beginPath();
          ctx.arc(x, y, 5.5, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = isDarkMode ? '#f8fafc' : '#0f172a';
          ctx.font = '700 12px JetBrains Mono, monospace';
          ctx.textAlign = 'center';
          ctx.fillText(label, x, y + r + 16);
          ctx.fillStyle = isDarkMode ? '#94a3b8' : '#64748b';
          ctx.font = '500 11px Inter, sans-serif';
          ctx.fillText(sub, x, y + r + 30);
        }
      }
    }

    function drawParticleShape(x, y, p) {
      let tag = p.isNHI ? 'NHI' : 'ID';
      if (p.isOrphan) tag = 'ÓRF';

      ctx.save();
      ctx.fillStyle = p.color;
      ctx.strokeStyle = isDarkMode ? '#09090b' : '#ffffff';
      ctx.lineWidth = 1.6;

      if (p.isAttack) {
        tag = p.attackType === 'RANSOM' ? 'RAN' : (p.attackType === 'LATERAL' ? 'LAT' : 'DDoS');
        // Distinct bright orange-red hexagon/badge for Attacks
        const rx = 17, ry = 11;
        ctx.beginPath();
        ctx.moveTo(x - rx + 5, y - ry);
        ctx.lineTo(x + rx - 5, y - ry);
        ctx.lineTo(x + rx, y);
        ctx.lineTo(x + rx - 5, y + ry);
        ctx.lineTo(x - rx + 5, y + ry);
        ctx.lineTo(x - rx, y);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (p.isNHI) {
        // Rounded square / chip badge in vibrant purple for NHI
        const w = 26, h = 18;
        ctx.beginPath();
        ctx.roundRect(x - w / 2, y - h / 2, w, h, 4);
        ctx.fill();
        ctx.stroke();
      } else {
        // Vivid blue circle for Human ID
        ctx.beginPath();
        ctx.arc(x, y, 11.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      ctx.fillStyle = '#ffffff';
      ctx.font = '800 8.5px JetBrains Mono, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(tag, x, y + 0.5);
      ctx.restore();
    }

    function updateAndDraw(dt) {
      const traces = getTraces();
      const traceMap = Object.fromEntries(traces.map(t => [t.id, t.pts]));

      if (dt > 0) {
        simDays += dt * 1.65 * timeSpeed;
        document.getElementById('sim-date').textContent = formatSimDate(simDays);
        const daysLeft = Math.max(0, Math.ceil(nextCampaignDay - simDays));
        document.getElementById('next-campaign-label').textContent = `#${campaignCount + 1} em ${daysLeft}d`;

        if (simDays >= nextCampaignDay) {
          nextCampaignDay += CAMPAIGN_INTERVAL_DAYS;
          runCampaign(false);
        }
      }

      const nonAttackActive = particles.filter(p =>
        !p.isAttack &&
        p.stage !== 'abac-block' &&
        p.stage !== 'comp-revoke' &&
        p.stage !== 'ai-revoke' &&
        p.stage !== 'revoke-siem'
      ).length;

      if (nonAttackActive < targetPopulation && Math.random() < Math.min(0.9, 0.16 * timeSpeed + (targetPopulation - nonAttackActive) * 0.05)) {
        spawnIdentity(false);
      }

      if (scanWave && scanWave.active) {
        scanWave.progress += dt * 0.9;
        const sx = NODES.company.x * width;
        const sy = NODES.company.y * height;
        ctx.strokeStyle = `rgba(124, 58, 237, ${Math.max(0, 1 - scanWave.progress)})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(sx, sy, scanWave.progress * 260, 0, Math.PI * 2);
        ctx.stroke();
        if (scanWave.progress >= 1) scanWave.active = false;
      }

      const nextParticles = [];
      let inCompanyCount = 0;
      let orphanCount = 0;

      for (const p of particles) {
        const effDt = dt * timeSpeed;
        let pos = null;

        if (p.stage === 'inside_company') {
          inCompanyCount++;
          if (p.isOrphan) orphanCount++;
          p.orbitAngle += effDt * (p.speed * 3.0);
          p.ttl -= effDt;
          const cx = NODES.company.x * width;
          const cy = NODES.company.y * height;
          pos = {
            x: cx + Math.cos(p.orbitAngle) * p.orbitRadius,
            y: cy + Math.sin(p.orbitAngle * 1.15) * (p.orbitRadius * 0.78)
          };

          if (p.isAttack && isAbacAiMode && p.ttl < 5.2) {
            p.stage = 'comp-revoke';
            p.t = 0;
          } else if (p.ttl <= 0) {
            if (p.isAttack) {
              if (isAbacAiMode) { p.stage = 'comp-revoke'; p.t = 0; }
              else { p.ttl = 4; }
            } else if (isAbacAiMode) {
              p.stage = Math.random() < 0.45 ? 'comp-ai' : 'comp-revoke';
              p.t = 0;
              if (p.stage === 'comp-revoke') p.color = '#D71600';
            } else {
              if (inCompanyCount > targetPopulation + 8) {
                p.stage = 'comp-revoke';
                p.t = 0;
              } else {
                p.isOrphan = true;
                p.color = '#D71600';
                p.ttl = 8 + Math.random() * 8;
              }
            }
          }
        } else {
          p.t += effDt * p.speed;
          if (p.t >= 0) {
            const pts = traceMap[p.stage];
            if (pts) pos = pointOnPolyline(pts, p.t);
          }

          if (p.t >= 1) {
            if (p.stage === 'jira-abac' || p.stage === 'rh-abac') {
              const shouldBlock = isAbacAiMode && (p.invalidAttr || p.isAttack);
              addRipple(NODES.abac, shouldBlock ? '#d97706' : '#0891b2');
              if (shouldBlock) {
                p.stage = 'abac-block';
                p.color = p.isAttack ? '#ea580c' : '#d97706';
                p.t = 0;
              } else {
                if (p.invalidAttr && !p.isAttack) {
                  p.isOrphan = true;
                  p.color = '#D71600';
                }
                p.stage = p.isNHI ? 'abac-pam' : 'abac-entra';
                p.t = 0;
              }
            } else if (p.stage === 'abac-block') {
              blockedCount++;
              addRipple(NODES.blocked, '#d97706');
              continue;
            } else if (p.stage === 'abac-entra') {
              p.stage = 'entra-comp';
              p.t = 0;
            } else if (p.stage === 'abac-pam') {
              if (p.isAttack && isAbacAiMode) {
                blockedCount++;
                addRipple(NODES.pam, '#7c3aed');
                continue;
              }
              p.stage = 'pam-comp';
              p.t = 0;
            } else if (p.stage === 'entra-comp' || p.stage === 'pam-comp') {
              enteredCount++;
              addRipple(NODES.company, p.isAttack ? '#D71600' : '#059669');
              p.stage = 'inside_company';
              p.t = 0;
            } else if (p.stage === 'comp-ai') {
              addRipple(NODES.aiAgent, '#7c3aed');
              if (Math.random() < 0.55 && !p.isOrphan) {
                p.stage = 'ai-comp';
                p.color = '#059669';
                p.ttl = 10 + Math.random() * 12;
                p.t = 0;
              } else {
                p.stage = 'ai-revoke';
                p.color = '#D71600';
                p.t = 0;
              }
            } else if (p.stage === 'ai-comp') {
              p.stage = 'inside_company';
              p.t = 0;
            } else if (p.stage === 'comp-revoke' || p.stage === 'ai-revoke') {
              addRipple(NODES.revoke, '#D71600');
              p.stage = 'revoke-siem';
              p.t = 0;
            } else if (p.stage === 'revoke-siem') {
              addRipple(NODES.siem, '#475569');
              continue;
            }
          }
        }

        if (pos) {
          p.trail.push({ x: pos.x, y: pos.y });
          if (p.trail.length > 8) p.trail.shift();

          if (p.trail.length > 1) {
            for (let i = 1; i < p.trail.length; i++) {
              ctx.strokeStyle = p.color;
              ctx.globalAlpha = (i / p.trail.length) * 0.45;
              ctx.lineWidth = p.isAttack ? 2.8 : 2.2;
              ctx.beginPath();
              ctx.moveTo(p.trail[i - 1].x, p.trail[i - 1].y);
              ctx.lineTo(p.trail[i].x, p.trail[i].y);
              ctx.stroke();
            }
            ctx.globalAlpha = 1;
          }
          drawParticleShape(pos.x, pos.y, p);
        }

        nextParticles.push(p);
      }
      particles = nextParticles;

      ripples = ripples.filter(rp => {
        rp.r += dt * 55;
        rp.alpha -= dt * 1.4;
        if (rp.alpha <= 0) return false;
        ctx.strokeStyle = rp.color;
        ctx.globalAlpha = rp.alpha;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
        return true;
      });

      document.getElementById('stat-active').textContent = inCompanyCount;
      document.getElementById('stat-orphans').textContent = orphanCount;
      document.getElementById('stat-entered').textContent = enteredCount;
      document.getElementById('stat-blocked').textContent = blockedCount;
    }

    function loop(timestamp) {
      if (!lastTime) lastTime = timestamp;
      const rawDt = Math.min(0.05, (timestamp - lastTime) / 1000);
      lastTime = timestamp;

      drawBackgroundGrid();
      ctx.save();
      ctx.translate(width / 2, height / 2);
      ctx.scale(zoomLevel, zoomLevel);
      ctx.translate(-width / 2, -height / 2);
      drawTraces(getTraces());
      drawNodes();
      updateAndDraw(isPaused ? 0 : rawDt);
      ctx.restore();
      animId = requestAnimationFrame(loop);
    }

    // --- UI & RESET ---
    function updateModeUI() {
      const btn = document.getElementById('btn-mode-switch');
      const dot = document.getElementById('mode-dot');
      const lbl = document.getElementById('mode-label');
      if (isAbacAiMode) {
        btn.className = 'flex items-center gap-2 px-3 py-1.5 rounded-full border text-[13px] font-semibold transition cursor-pointer bg-emerald-50 border-emerald-300 text-emerald-800 hover:bg-emerald-100';
        dot.className = 'w-2.5 h-2.5 rounded-full bg-emerald-600 animate-pulse';
        lbl.textContent = 'Modo: ABAC + Agente IA';
      } else {
        btn.className = 'flex items-center gap-2 px-3 py-1.5 rounded-full border text-[13px] font-semibold transition cursor-pointer bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100';
        dot.className = 'w-2.5 h-2.5 rounded-full bg-amber-500';
        lbl.textContent = 'Modo: RBAC (Sem Agente)';
      }
    }

    function setSpeed(val) {
      timeSpeed = Math.max(0.25, Math.min(12, val));
      document.getElementById('speed-label').textContent = timeSpeed.toFixed(1) + 'x';
      document.querySelectorAll('.speed-btn').forEach(btn => {
        const s = Number(btn.getAttribute('data-speed'));
        if (Math.abs(s - timeSpeed) < 0.05) {
          btn.classList.add('bg-[#D71600]', 'text-white', 'font-semibold');
          btn.classList.remove('bg-white', 'text-slate-700', 'border', 'border-slate-200', 'hover:bg-slate-100');
        } else {
          btn.classList.remove('bg-[#D71600]', 'text-white', 'font-semibold');
          btn.classList.add('bg-white', 'text-slate-700', 'border', 'border-slate-200', 'hover:bg-slate-100');
        }
      });
    }

    function resetSimulation() {
      simDays = 0;
      nextCampaignDay = CAMPAIGN_INTERVAL_DAYS;
      campaignCount = 0;
      campaignHistory = [];
      enteredCount = 0;
      blockedCount = 0;
      targetPopulation = 28;
      particles = [];
      ripples = [];
      logs = [];
      vendorPoolIdx = 0;
      activeVendors = [nextVendorFromPool(), nextVendorFromPool(), nextVendorFromPool()];

      renderVendors();
      document.getElementById('target-pop-label').textContent = targetPopulation;
      document.getElementById('sim-date').textContent = formatSimDate(0);
      document.getElementById('next-campaign-label').textContent = `#1 em ${CAMPAIGN_INTERVAL_DAYS}d`;
      setSpeed(1);

      for (let i = 0; i < 16; i++) spawnIdentity(true);
      for (let i = 0; i < 6; i++) spawnIdentity(false);

      addLog('INÍCIO', 'Simulação iniciada em Jan 2026.', 'info');
      renderLogsModal();
    }

    // --- EVENT LISTENERS ---
    function setZoom(val) {
      zoomLevel = Math.max(0.6, Math.min(2.0, val));
      document.getElementById('btn-zoom-reset').textContent = Math.round(zoomLevel * 100) + '%';
    }
    document.getElementById('btn-zoom-in').addEventListener('click', () => setZoom(zoomLevel + 0.15));
    document.getElementById('btn-zoom-out').addEventListener('click', () => setZoom(zoomLevel - 0.15));
    document.getElementById('btn-zoom-reset').addEventListener('click', () => setZoom(1.0));
    canvas.addEventListener('wheel', e => {
      e.preventDefault();
      setZoom(zoomLevel + (e.deltaY < 0 ? 0.1 : -0.1));
    }, { passive: false });

    document.getElementById('btn-theme-toggle').addEventListener('click', () => {
      isDarkMode = !isDarkMode;
      document.body.classList.toggle('dark-mode', isDarkMode);
      const icon = document.getElementById('theme-icon');
      icon.setAttribute('data-lucide', isDarkMode ? 'sun' : 'moon');
      lucide.createIcons();
    });

    document.getElementById('btn-mode-switch').addEventListener('click', () => {
      isAbacAiMode = !isAbacAiMode;
      updateModeUI();
      addLog(
        'MODO',
        isAbacAiMode ? 'Ativado ABAC + Agente IA (proteção dinâmica).' : 'Ativado RBAC sem Agente (órfãos podem se acumular).',
        isAbacAiMode ? 'ok' : 'warn'
      );
      renderLogsModal();
    });

    document.getElementById('btn-reset').addEventListener('click', resetSimulation);
    document.getElementById('btn-pop-inc').addEventListener('click', () => {
      targetPopulation = Math.min(160, targetPopulation + 5);
      document.getElementById('target-pop-label').textContent = targetPopulation;
      for (let i = 0; i < 5; i++) spawnIdentity(false);
    });
    document.getElementById('btn-pop-burst').addEventListener('click', () => {
      targetPopulation = Math.min(160, targetPopulation + 20);
      document.getElementById('target-pop-label').textContent = targetPopulation;
      for (let i = 0; i < 15; i++) spawnIdentity(false);
    });
    document.getElementById('btn-pop-dec').addEventListener('click', () => {
      targetPopulation = Math.max(5, targetPopulation - 5);
      document.getElementById('target-pop-label').textContent = targetPopulation;
    });

    document.querySelectorAll('.speed-btn').forEach(btn => {
      btn.addEventListener('click', () => setSpeed(Number(btn.getAttribute('data-speed'))));
    });
    document.getElementById('btn-speed-up').addEventListener('click', () => {
      setSpeed(timeSpeed >= 8 ? 12 : timeSpeed * 1.5);
    });
    document.getElementById('btn-pause').addEventListener('click', () => {
      isPaused = !isPaused;
      document.getElementById('pause-text').textContent = isPaused ? 'Retomar' : 'Pausar';
    });

    document.getElementById('btn-atk-ddos').addEventListener('click', () => spawnAttack('ddos'));
    document.getElementById('btn-atk-ransom').addEventListener('click', () => spawnAttack('ransom'));
    document.getElementById('btn-atk-lateral').addEventListener('click', () => spawnAttack('lateral'));
    document.getElementById('btn-trigger-scan').addEventListener('click', () => runCampaign(true));

    document.getElementById('btn-open-logs').addEventListener('click', () => {
      renderLogsModal();
      const m = document.getElementById('modal-logs');
      m.classList.remove('hidden');
      m.classList.add('flex');
    });
    document.getElementById('close-modal-logs').addEventListener('click', () => {
      document.getElementById('modal-logs').classList.add('hidden');
      document.getElementById('modal-logs').classList.remove('flex');
    });
    document.getElementById('btn-camp-summary').addEventListener('click', () => {
      openCampaignModal();
    });
    document.getElementById('close-modal-camp').addEventListener('click', () => {
      document.getElementById('modal-campaign').classList.add('hidden');
      document.getElementById('modal-campaign').classList.remove('flex');
    });

    document.getElementById('vendors-container').addEventListener('click', (event) => {
      const button = event.target.closest('[data-vendor-id]');
      if (!button) return;
      terminateVendor(button.getAttribute('data-vendor-id'));
    });

    document.getElementById('modal-camp-body').addEventListener('click', (event) => {
      const button = event.target.closest('[data-campaign-num]');
      if (!button) return;
      openCampaignModal(Number(button.getAttribute('data-campaign-num')));
    });

    window.addEventListener('resize', resizeCanvas);
    window.addEventListener('load', () => {
      resizeCanvas();
      lucide.createIcons();
      updateModeUI();
      resetSimulation();
      if (animId) cancelAnimationFrame(animId);
      animId = requestAnimationFrame(loop);
    });