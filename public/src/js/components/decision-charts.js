import { selectDecisionCounts } from '../core/selectors.js';

let decisionsChart = null;
let fatigueChart = null;
let lastState = null;
let needsRender = false;

const CHART_FONT = "'Inter', 'Helvetica Neue', Helvetica, Arial, sans-serif";
const CHART_MUTED = '#5C5C5C';
const CHART_LINE = '#E5E5E5';

export const decisionCharts = {
  render() {
    return `
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div class="panel">
          <h2 class="section-title">Status das Decisões na Campanha Atual</h2>
          <p class="panel-subtitle mb-4">Atualizado em tempo real conforme as revisões na aba Campanha.</p>
          <div class="relative h-64">
            <canvas id="chart-decisions"></canvas>
          </div>
        </div>

        <div class="panel">
          <h2 class="section-title">Impacto na Fadiga de Recertificação (Manual vs. Agente Autônomo)</h2>
          <p class="panel-subtitle mb-4">Comparativo de tempo médio de revisão e taxa de detecção de acessos órfãos.</p>
          <div class="relative h-64">
            <canvas id="chart-fatigue"></canvas>
          </div>
        </div>
      </div>
    `;
  },

  update(state) {
    lastState = state;
    if (!window.Chart) return;

    // Chart.js mede o container; recriar gráficos escondidos gera canvas 0×0.
    // Adia a renderização até a aba Visão Geral voltar a ficar visível.
    const overview = document.getElementById('tab-overview');
    if (overview?.classList.contains('hidden')) {
      needsRender = true;
      return;
    }

    renderCharts(state);
  },

  show() {
    if (!window.Chart || !lastState) return;

    if (needsRender || !decisionsChart || !fatigueChart) {
      renderCharts(lastState);
      return;
    }

    window.requestAnimationFrame(() => {
      decisionsChart?.resize();
      fatigueChart?.resize();
    });
  },
};

function renderCharts(state) {
  renderDecisionsChart(state);
  renderFatigueChart();
  needsRender = false;
}

function renderDecisionsChart(state) {
  const canvas = document.getElementById('chart-decisions');
  if (!canvas) return;

  const counts = selectDecisionCounts(state);

  if (decisionsChart) decisionsChart.destroy();
  decisionsChart = new window.Chart(canvas.getContext('2d'), {
    type: 'doughnut',
    data: {
      labels: ['Pendente', 'Manter', 'Reduzir', 'Revogar'],
      datasets: [
        {
          data: [counts.Pendente, counts.Manter, counts.Reduzir, counts.Revogar],
          backgroundColor: ['#BDBDBD', '#1F7A4D', '#9A6700', '#D71600'],
          borderWidth: 3,
          borderColor: '#FFFFFF',
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '68%',
      plugins: {
        legend: {
          position: 'bottom',
          labels: {
            boxWidth: 10,
            boxHeight: 10,
            usePointStyle: true,
            pointStyle: 'circle',
            padding: 16,
            color: CHART_MUTED,
            font: { size: 11, family: CHART_FONT },
          },
        },
      },
    },
  });
}

function renderFatigueChart() {
  const canvas = document.getElementById('chart-fatigue');
  if (!canvas) return;

  if (fatigueChart) fatigueChart.destroy();
  fatigueChart = new window.Chart(canvas.getContext('2d'), {
    type: 'bar',
    data: {
      labels: [
        'Tempo Médio / Revisão (min)',
        'Detecção de Órfãos (%)',
        'Fadiga / Rubber-Stamping (%)',
      ],
      datasets: [
        {
          label: 'Campanha Manual (RBAC)',
          data: [42, 35, 78],
          backgroundColor: '#D9D9D9',
          borderRadius: 4,
        },
        {
          label: 'MiniJohnson (ABAC + Agente IA)',
          data: [6, 98, 12],
          backgroundColor: '#D71600',
          borderRadius: 4,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        x: {
          grid: { display: false },
          border: { color: CHART_LINE },
          ticks: { color: CHART_MUTED, font: { size: 10, family: CHART_FONT } },
        },
        y: {
          beginAtZero: true,
          max: 100,
          grid: { color: CHART_LINE },
          border: { display: false },
          ticks: { color: CHART_MUTED, font: { size: 10, family: CHART_FONT } },
        },
      },
      plugins: {
        legend: {
          position: 'bottom',
          labels: {
            boxWidth: 10,
            boxHeight: 10,
            usePointStyle: true,
            pointStyle: 'rectRounded',
            padding: 16,
            color: CHART_MUTED,
            font: { size: 11, family: CHART_FONT },
          },
        },
      },
    },
  });
}
