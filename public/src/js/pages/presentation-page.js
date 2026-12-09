import { GUIDING_QUESTIONS, PRESENTATION_ROLES } from '../data/content.js';

export function createPresentationPage() {
  return {
    render() {
      const roles = PRESENTATION_ROLES.map(
        (role) => `
          <div class="profile-card">
            <span class="eyebrow">${role.slot}</span>
            <h3 class="text-sm font-semibold strong mt-1">${role.title}</h3>
            <p class="text-xs muted mt-1 leading-relaxed">${role.bodyHtml}</p>
          </div>
        `,
      ).join('');

      const questions = GUIDING_QUESTIONS.map(
        (item) => `
          <div class="question-card">
            <div class="font-semibold strong">${item.question}</div>
            <p class="muted mt-1">${item.answerHtml}</p>
          </div>
        `,
      ).join('');

      return `
        <section id="tab-presentation" class="tab-panel hidden space-y-6 fade-in">
          <div class="panel">
            <h2 class="panel-title mb-1">Guia de Debate do Grupo & Roteiro da Banca (15 min • 6 Integrantes)</h2>
            <p class="panel-subtitle mb-4">Alinhado aos Critérios da Banca (15% Trabalho em equipe + 20% Demonstração) e ao Backlog do grupo.</p>

            <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 mb-6">
              ${roles}
            </div>

            <h3 class="section-title mb-3">Respostas Rápidas às 3 Perguntas Orientadoras da Banca</h3>
            <div class="space-y-2.5 text-xs">
              ${questions}
            </div>
          </div>
        </section>
      `;
    },
  };
}
