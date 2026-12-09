import { THESIS_PILLARS } from '../data/content.js';

export const thesisPillars = {
  render() {
    const pillars = THESIS_PILLARS.map(
      (pillar) => `
        <div class="pillar-card">
          <div class="flex items-center gap-2 mb-2">
            <span class="pillar-icon"><i data-lucide="${pillar.icon}" class="w-3.5 h-3.5"></i></span>
            <span class="pillar-title">${pillar.title}</span>
          </div>
          <p class="text-xs muted leading-relaxed">
            ${pillar.bodyHtml}
          </p>
        </div>
      `,
    ).join('');

    return `
      <div class="panel">
        <div class="panel-head-row mb-4">
          <div>
            <h2 class="panel-title">Tese do Grupo — MiniJohnson</h2>
            <p class="panel-subtitle">Agentes autônomos como nova fronteira de segurança para campanhas de certificação e recertificação</p>
          </div>
          <span class="chip chip-brand">
            <i data-lucide="cpu" class="w-3.5 h-3.5"></i> Stack: Jira + BeyondTrust PAM + Entra ID + Agente IA
          </span>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          ${pillars}
        </div>
      </div>
    `;
  },
};
