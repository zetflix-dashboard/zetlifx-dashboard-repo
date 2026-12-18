// Only reviewed admin code can introduce a transform. Declarations contain no executable code.
const trialViewing = {
  inputs: 1,
  fields: { channel: 'text', bucket: 'number', trials: 'number', created: 'number', paid: 'number' },
};
const trialRetry = {
  inputs: 1,
  fields: {
    reason: 'text', second: 'text', secondReason: 'text', third: 'text', thirdReason: 'text',
    clients: 'number', newSubscribers: 'number',
  },
};
export const transformContracts = Object.freeze({
  trialConversionFunnelV1: trialViewing,
  trialViewingBinaryV1: trialViewing,
  trialViewingHoursV1: trialViewing,
  trialViewingMixV1: trialViewing,
  trialViewingChannelsV1: trialViewing,
  trialRetryTreeV1: trialRetry,
  trialRetryFlowsV1: trialRetry,
  trialRetryForecastV1: trialRetry,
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
