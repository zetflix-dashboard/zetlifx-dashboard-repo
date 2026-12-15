// Only reviewed admin code can introduce a transform. Declarations contain no executable code.
const selectionFields = {
  node: 'text',
  parent: 'text',
  metric_id: 'text',
  label: 'text',
  profit_delta: 'number',
  profit_delta_pct: 'number',
  actual_change_pct: 'number',
  requested_change_pct: 'number',
  direction: 'text',
  scenario_status: 'text',
  scenario_note: 'text',
};
export const transformContracts = Object.freeze({
  profitMetricSelectionV1: { inputs: 1, fields: selectionFields },
  profitMetricLeadersV1: {
    inputs: 1,
    fields: {
      metric_id: 'text',
      label: 'text',
      display_label: 'text',
      rank: 'number',
      profit_delta: 'number',
      profit_delta_pct: 'number',
      actual_change_pct: 'number',
      requested_change_pct: 'number',
      achievement_pct: 'number',
      direction: 'text',
      scenario_status: 'text',
      scenario_note: 'text',
    },
  },
  profitTreeSensitivityV1: {
    inputs: 1,
    fields: {
      node: 'text',
      parent: 'text',
      label: 'text',
      value: 'number',
      unit: 'text',
      operator: 'text',
      node_order: 'number',
      formula: 'text',
      description: 'text',
    },
  },
});
