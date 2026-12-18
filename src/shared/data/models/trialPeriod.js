const buckets = ['0 ч', 'До 1 ч', '1–3 ч', '3–5 ч', '5–10 ч', '10+ ч'];
const channelNames = {
  AQ1: 'Органика',
  AQ2: 'Перформанс',
  AQ3: 'Рефералы',
  AQ4: 'Партнёрский канал',
  AQ5: 'Купонные CPA',
  AQ6: 'Промо сериала',
};
const success = 'Успешно';
const declined = 'Отказ';
const funds = 'Недостаточно средств';
const sum = (rows, field, predicate = () => true) =>
  rows.reduce((total, row) => total + (predicate(row) ? row[field] : 0), 0);
const pct = (num, den) => (den ? 100 * num / den : null);
const share = (num, den) =>
  den ? pct(num, den).toFixed(1).replace('.', ',') + '%' : 'нет данных';
const viewingGroup = (rows, category) => {
  const trials = sum(rows, 'trials');
  const paid = sum(rows, 'paid');
  return { category, trials, paid, pct: pct(paid, trials) };
};

export function trialConversionFunnel([rows]) {
  const trials = sum(rows, 'trials');
  if (!trials) return [];
  return [
    { stage: 'Начали пробу', clients: trials },
    { stage: 'Оформили подписку', clients: sum(rows, 'created') },
    { stage: 'Оплатили', clients: sum(rows, 'paid') },
  ].map((row) => ({ ...row, pct: pct(row.clients, trials) }));
}

export function trialViewingBinary([rows]) {
  return [
    viewingGroup(rows.filter((row) => row.bucket === 0), 'Не смотрели'),
    viewingGroup(rows.filter((row) => row.bucket > 0), 'Смотрели'),
  ];
}

export function trialViewingHours([rows]) {
  return buckets.map((label, bucket) =>
    viewingGroup(rows.filter((row) => row.bucket === bucket), label),
  );
}

export function trialViewingMix([rows]) {
  const segments = ['Купонные CPA', 'Остальные', 'Промо сериала'];
  const segment = (channel) =>
    channel === 'AQ5' ? segments[0] : channel === 'AQ6' ? segments[2] : segments[1];
  return buckets.flatMap((category, bucket) =>
    segments.map((name) => ({
      category,
      segment: name,
      clients: sum(rows, 'trials', (r) => r.bucket === bucket && segment(r.channel) === name),
    })),
  );
}

export function trialViewingChannels([rows]) {
  const channels = [...new Set(rows.map((row) => row.channel))].sort();
  return channels.map((key) => {
    const group = rows.filter((row) => row.channel === key);
    const notWatched = viewingGroup(group.filter((row) => row.bucket === 0), '');
    const watched = viewingGroup(group.filter((row) => row.bucket > 0), '');
    return {
      channel: channelNames[key] || key,
      notWatched: notWatched.pct,
      watched: watched.pct,
      baseNotWatched: notWatched.trials,
      baseWatched: watched.trials,
      paidNotWatched: notWatched.paid,
      paidWatched: watched.paid,
    };
  });
}

// Retry visualizations use one aggregated fact source. A client is counted once
// in each observed transition; a successful second attempt ends that cycle.
export function trialRetryTree([rows]) {
  const first = sum(rows, 'clients');
  if (!first) return [];
  const recovered2 = sum(rows, 'clients', (r) => r.second === success);
  const remaining2 = first - recovered2;
  const recovered3 = sum(rows, 'clients', (r) => r.second !== success && r.third === success);
  const remaining3 = remaining2 - recovered3;
  const node = (node, parent, label, value, node_order, description) => ({
    node, parent, label, value, node_order, description,
  });
  return [
    node('first', null, 'Первый отказ', first, 0,
      share(recovered2 + recovered3, first) + ' восстановлены повторами'),
    node('paid2', 'first', 'Успех 2-й попытки', recovered2, 0, share(recovered2, first) + ' первых отказов'),
    node('left2', 'first', 'Не оплатили со 2-й', remaining2, 1, share(remaining2, first) + ' первых отказов'),
    node('paid3', 'left2', 'Успех 3-й попытки', recovered3, 0, share(recovered3, remaining2) + ' оставшихся после 2-й'),
    node('left3', 'left2', 'Не оплатили', remaining3, 1, share(remaining3, first) + ' первых отказов'),
  ];
}

export function trialRetryFlows([rows]) {
  const flows = new Map();
  function add(from, to, clients) {
    if (!clients) return;
    const key = JSON.stringify([from, to]);
    const old = flows.get(key);
    if (old) old.clients += clients;
    else flows.set(key, { from, to, clients });
  }
  for (const r of rows) {
    const second = r.second === success ? 'Оплатили со 2-й' :
      r.second === declined ? '2-й отказ: ' + (r.secondReason || 'причина не указана') :
      'Нет второй попытки';
    add(r.reason, second, r.clients);
    if (r.second !== success) {
      const third = r.third === success ? 'Оплатили с 3-й' :
        r.third === declined ? '3-й отказ: ' + (r.thirdReason || 'причина не указана') :
        'Без третьей попытки';
      add(second, third, r.clients);
    }
  }
  return [...flows.values()];
}

export function trialRetryForecast([rows]) {
  const firstFunds = rows.filter((row) => row.reason === funds);
  const total2 = sum(firstFunds, 'clients');
  const recovered2 = sum(firstFunds, 'clients', (r) => r.second === success);
  const secondFunds = rows.filter((row) => row.second === declined && row.secondReason === funds);
  const total3 = sum(secondFunds, 'clients');
  const recovered3 = sum(secondFunds, 'clients', (r) => r.third === success);
  const rate2 = pct(recovered2, total2);
  const rate3 = pct(recovered3, total3);
  const fact = [
    { attempt: '2-я', fact: rate2, forecast: null, eligible: total2, recovered: recovered2, extraTotal: null, extraShare: null },
    { attempt: '3-я', fact: rate3, forecast: null, eligible: total3, recovered: recovered3, extraTotal: null, extraShare: null },
  ];
  if (rate2 === null || rate3 === null) return fact;
  const delta = rate3 - rate2;
  const clamp = (x) => Math.min(100, Math.max(0, x));
  const rate4 = clamp(rate3 + delta);
  const rate5 = clamp(rate3 + 2 * delta);
  const total4 = sum(secondFunds, 'clients', (r) => r.third === declined && r.thirdReason === funds);
  const recovered4 = Math.round(total4 * rate4 / 100);
  const total5 = total4 - recovered4;
  const recovered5 = Math.round(total5 * rate5 / 100);
  const extraTotal = recovered4 + recovered5;
  const extraShare = pct(extraTotal, rows[0]?.newSubscribers);
  return [
    ...fact,
    { attempt: '4-я', fact: null, forecast: rate4, eligible: total4, recovered: recovered4, extraTotal, extraShare },
    { attempt: '5-я', fact: null, forecast: rate5, eligible: total5, recovered: recovered5, extraTotal, extraShare },
  ];
}
