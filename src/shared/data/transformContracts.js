// Only reviewed admin code can introduce a transform. Declarations contain no executable code.
export const transformContracts = Object.freeze({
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
