// Presentation only. Never mutate rows cached for the original selection charts.
const stages = [
  'Дерево\nприбыли',
  'Можем\nвлиять',
  'Конкретный\nмеханизм',
  'Можно\nизмерить',
  'Связь с\nприбылью',
  'Без двойного\nучёта',
  'Для анализа',
];

const metrics = [
  ['avg_paid_months', 'Месяцы признания / клиент', 'Оплаченные месяцы на плательщика'],
  ['arpu_pl2_month', 'Доход / мес. месячного PL2', 'Доход за месяц PL2 при помесячной оплате'],
  ['share_pl2', 'Доля Премиума (PL2)', 'Доля Премиума в оплаченных месяцах'],
  ['first_trial', 'Первая оплата после пробы', 'Первая оплата после пробы'],
  ['ecpm_unit', 'Выручка за показ', 'Выручка за проданный показ'],
  ['fill_rate', 'Заполняемость рекламы', 'Заполняемость рекламных мест'],
  ['rentals_per_buyer', 'Аренд на покупателя', 'Число аренд на покупателя'],
  ['unique_rental_buyers', 'Покупатели аренды', 'Уникальные покупатели аренды'],
  ['unique_partner_subs', 'Уникальные абоненты PL3', 'Уникальные абоненты PL3'],
  ['avg_billed_months', 'Месяцы начисления PL3', 'Месяцы начисления на абонента PL3'],
];

const branches = { SVOD: 'Прямые подписки', TVOD: 'Аренда', AVOD: 'Реклама', PL3: 'Партнёрские подписки' };
const fmt = (n, digits = 1) => n == null ? '—' : Number(n).toLocaleString('ru-RU', { maximumFractionDigits: digits });

function displayRows(id, rows) {
  if (id === 'C80')
    return rows.map((r, i) => {
      const removed = i ? rows[i - 1].remaining - r.remaining : 0;
      const label = removed ? (i === 6 ? 'В резерве ' : 'Исключено ') + removed : 'Без исключений';
      return { ...r, step: stages[i] + (i ? '\n' + label : '') };
    });
  if (id === 'C81' || id === 'C87')
    return rows.map((r) => {
      const match = metrics.find(([key, short]) => key === r.metric_id || short === r.metric_label);
      const field = id === 'C81' ? 'metric_label' : 'metric';
      return { ...r, ...(r.metric_id === 'avg_paid_months' ? { fact: r.fact.replace('ед./чел.', 'мес./чел.') } : {}), [field]: match?.[2] ?? r[field], branch: branches[r.branch] ?? r.branch };
    });
  if (id === 'C86')
    return rows.map((r) => ({ ...r, fact: r.fact.replace('ед./чел.', 'мес./чел.').replace('ед. PL2м', 'мес. PL2') }))
      .sort((a, b) => b.impact - a.impact);
  if (id === 'C84')
    return rows.map((r, i) => ({ ...r, metric: ['Факт 2025', 'Без отключений', r.metric][i] }));
  return rows;
}

function takeaway(id, rows) {
  switch (id) {
    case 'C80':
      return 'Убрали 2 показателя без рычага управления, 21 сводный показатель и 4 зависимых. Из 21 кандидата выбрали 10, ещё 11 оставили в резерве.';
    case 'C81':
      return 'Почему суммы совпадают? У PL3 ставка, число абонентов и срок входят в одну формулу. Условия пересмотра ставки неизвестны, а подключения и отключения можно изучать по данным.';
    case 'C82': {
      const r = rows[0];
      return 'Все новые плательщики: ' + fmt(r.pct24) + '% → ' + fmt(r.pct25) +
        '%. Снижение видно на обоих тарифах. Дальше проверяем, на каком продлении теряются оплаченные месяцы.';
    }
    case 'C83':
      return 'Если брать только известных на 1 января клиентов, доля выросла с ' + fmt(rows[1].pct24) + '% до ' + fmt(rows[1].pct25) + '%. Направление меняется, поэтому реактивации оставляем в резерве.';
    case 'C84': {
      const [fact, cap, goal] = rows.map((r) => r.avg_months);
      return 'Предел при тех же датах входа — ' + fmt(cap, 2) + ' мес. (+' + fmt(100 * (cap / fact - 1)) + '%). ' +
        (goal > cap ? 'Одного удержания недостаточно. Потребуются более ранние подключения.'
          : 'Цель в пределах доступного срока. Нужно проверить, сколько отключений можно предотвратить.');
    }
    case 'C85': {
      const short = rows.filter((r) => r.needed > r.free);
      const deficit = short.reduce((n, r) => n + r.needed - r.free, 0);
      return (short.length ? 'Не хватает ' + fmt(deficit) + ' показов за месяцы с дефицитом (' +
        short.map((r) => r.metric.toLowerCase()).join(', ') + ').' : 'Мест хватает в каждом месяце.') +
        ' Свободные места не гарантируют спрос рекламодателей.';
    }
    case 'C86':
      return 'Дальше — «ТОП-4 из 10». Сравниваем масштаб проблемы, доступную аудиторию и возможность проверить прирост прибыли. Выбираем 2 приоритета и 2 гипотезы.';
    case 'C87':
      return 'В меню «Столбцы» доступны управляемость, тип показателя, качество данных, самостоятельность, ID и полные обоснования.';
  }
}

const guides = {
  C80: 'Фиксированный анализ за 2024–2025 годы. Высота столбца показывает, сколько показателей осталось после каждого шага.',
  C81: 'Меняем один показатель в лучшую сторону на величину до 20% при прочих равных. Это оценка чувствительности, а не прогноз. Суммы нельзя складывать. Зелёным отмечена десятка, серым — резерв.',
  C82: 'Сравниваем впервые оплативших в январе–июне каждого года. Учитываем и тех, кто вернулся после паузы.',
  C83: 'Слева учитываем всех бывших клиентов, выявленных к концу года. Справа — только известных на 1 января.',
  C84: 'Сравниваем факт 2025 года, максимум без отключений и выбранную цель. Даты подключения фиксированы.',
  C85: '2025 год. Сравниваем свободные места и дополнительные продажи в каждом месяце. Красным отмечен дефицит.',
  C86: '2025 год. Четыре метрики подписки и по две для аренды, рекламы и партнёров. Эффекты отдельных сценариев до 20% не суммируются.',
  C87: 'Сначала оцениваем возможность действия, затем измеримость и связь с прибылью. Проверяем, не повторяет ли метрика другой показатель.',
};

export function attachScreening(container, definition) {
  const id = definition.id;
  if (!definition.ref?.startsWith('screening-') || !guides[id]) return null;
  const guide = document.createElement('div');
  guide.className = 'screening-guide';
  guide.textContent = guides[id];
  const note = document.createElement('div');
  note.className = 'screening-note';
  note.setAttribute('aria-live', 'polite');
  container.classList.add('screening-plot');
  container.prepend(guide);
  container.append(note);
  return (rows) => {
    note.textContent = rows.length ? takeaway(id, rows) : '';
    return displayRows(id, rows);
  };
}

export function styleScreening(option, id, rows, theme) {
  const [green, gold, blue, , red] = theme.palette;
  const first = option.series[0];
  const paint = (series, colors) => {
    series.data = series.data.map((value, i) => ({ value, itemStyle: { color: colors[i] } }));
  };
  if (id === 'C80' || id === 'C84') {
    option.legend.show = false;
    option.grid.top = 36;
    first.barMaxWidth = 62;
    first.label.formatter = ({ value }) => fmt(value, 2);
    option.xAxis.axisLabel.lineHeight = 16;
    option.xAxis.axisLabel.interval = 0;
    paint(first, id === 'C80' ? rows.map((_, i) => i === 6 ? green : blue)
      : [blue, green, rows[2].avg_months > rows[1].avg_months ? red : gold]);
  }
  if (id === 'C85') {
    const deficit = rows.map((r) => r.needed > r.free);
    paint(option.series[1], deficit.map((short) => short ? red : gold));
    option.xAxis.data = rows.map((r, i) => deficit[i] ? r.metric + ' !' : r.metric);
  }
  if (id === 'C82' || id === 'C83')
    for (const series of option.series) series.barMaxWidth = 45;
  return option;
}
