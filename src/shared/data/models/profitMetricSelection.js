// Selection views consume completed sensitivity scenarios; no financial model is repeated.
export function profitMetricSelection([rows]) {
  const byNode = new Map(rows.map((row) => [row.node, row]));
  const aggregates = new Set(
    rows.filter((row) => row.parent !== null).map((row) => byNode.get(row.parent)?.metric_id),
  );
  const seen = new Set();
  const selected = rows.filter((row) => {
    if (
      aggregates.has(row.metric_id) ||
      seen.has(row.metric_id) ||
      row.scenario_status === 'Не применяется' ||
      row.profit_delta === null ||
      !Number.isFinite(row.profit_delta) ||
      !Number.isFinite(row.actual_change_pct) ||
      !Number.isFinite(row.requested_change_pct) ||
      row.requested_change_pct === 0
    )
      return false;
    seen.add(row.metric_id);
    return true;
  });
  selected.sort(
    (a, b) => b.profit_delta - a.profit_delta || a.metric_id.localeCompare(b.metric_id),
  );
  const wrap = (label) => {
    const lines = [''];
    for (const word of label.split(/\s+/)) {
      if (lines.at(-1) && lines.at(-1).length + word.length + 1 > 16) lines.push(word);
      else lines[lines.length - 1] += (lines.at(-1) ? ' ' : '') + word;
    }
    return lines.join('\n');
  };
  return selected.map((row, index) => ({
    metric_id: row.metric_id,
    label: row.label,
    display_label: wrap(row.label),
    rank: index + 1,
    profit_delta: row.profit_delta,
    // Preserve C62's existing percentage when C60 changes its normalization.
    profit_delta_pct:
      row.baseline_profit === 0 || !Number.isFinite(row.baseline_profit)
        ? null
        : (row.profit_delta / Math.abs(row.baseline_profit)) * 100,
    actual_change_pct: row.actual_change_pct,
    requested_change_pct: row.requested_change_pct,
    achievement_pct: Math.abs(row.actual_change_pct / row.requested_change_pct) * 100,
    direction: row.direction,
    scenario_status: row.scenario_status,
    scenario_note: row.scenario_note,
  }));
}
