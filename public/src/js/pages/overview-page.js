import { bus, EVENTS } from '../core/bus.js';
import { kpiCards } from '../components/kpi-cards.js';
import { decisionCharts } from '../components/decision-charts.js';
import { thesisPillars } from '../components/thesis-pillars.js';

export function createOverviewPage() {
  return {
    render() {
      return `
        <section id="tab-overview" class="tab-panel space-y-6 fade-in">
          ${kpiCards.render()}
          ${decisionCharts.render()}
          ${thesisPillars.render()}
        </section>
      `;
    },

    mount() {
      bus.on(EVENTS.TAB_CHANGED, (tab) => {
        if (tab === 'overview') decisionCharts.show();
      });
    },

    update(state) {
      kpiCards.update(state);
      decisionCharts.update(state);
    },
  };
}
