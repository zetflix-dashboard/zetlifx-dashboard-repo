export default {
  "label": "Разница между фактическим и прогнозным числом покупателей во втором полугодии 2025 года",
  "sources": [
    "rentals.parquet",
    "users.parquet",
    "viewing_daily.parquet",
    "billing_channels.parquet"
  ],
  "sql": [
    "WITH cfg AS (SELECT ?::VARCHAR AS hist, ?::VARCHAR AS hit),",
    "aud AS (",
    " SELECT v.user_id, year(view_date) AS yr,",
    " CASE WHEN sum(CASE WHEN plan_id='PL2' THEN round(hours_watched*100) ELSE -round(hours_watched*100) END)>=0 THEN 'PL2' ELSE 'PL1' END AS tariff,",
    " CASE WHEN sum(round(hours_watched*100))<500 THEN 1 WHEN sum(round(hours_watched*100))<2000 THEN 2 ELSE 3 END AS bucket",
    " FROM read_parquet('viewing_daily.parquet') v JOIN read_parquet('users.parquet') u USING(user_id)",
    " WHERE NOT u.is_test AND access_type='Подписка' AND plan_id IN ('PL1','PL2') AND month(view_date)<=6 AND year(view_date) IN (2024,2025)",
    " GROUP BY 1,2 HAVING sum(hours_watched)>0",
    "), deals AS (SELECT user_id,title_id,rental_datetime::DATE AS d,price-licensor_share_amount-store_commission-round(price*acquiring_fee_rate,2) AS net FROM read_parquet('rentals.parquet') JOIN read_parquet('billing_channels.parquet') USING(billing_channel_id)),",
    "eligible AS (",
    " SELECT a.* FROM aud a CROSS JOIN cfg WHERE NOT EXISTS (",
    " SELECT 1 FROM deals d WHERE d.user_id=a.user_id AND d.d<make_date(a.yr,7,1)",
    " AND d.d>=CASE WHEN cfg.hist='ever' THEN DATE '1900-01-01' WHEN cfg.hist='nine' THEN make_date(a.yr-1,10,1) ELSE make_date(a.yr,1,1) END)",
    "), orders AS (",
    " SELECT e.yr,e.user_id,d.title_id,d.net FROM eligible e JOIN deals d USING(user_id)",
    " WHERE year(d.d)=e.yr AND month(d.d)>=7",
    "), hits AS (",
    " SELECT yr,title_id FROM orders GROUP BY 1,2 QUALIFY row_number() OVER(PARTITION BY yr ORDER BY count(*) DESC,title_id)=1",
    "), buyers AS (",
    " SELECT o.yr,o.user_id,count(*) AS k,sum(o.net) AS contribution FROM orders o JOIN hits h USING(yr) CROSS JOIN cfg WHERE cfg.hit='all' OR o.title_id<>h.title_id GROUP BY 1,2",
    "), agg AS (",
    " SELECT tariff,bucket,e.yr,count(*) AS n,count(b.user_id) AS paid,coalesce(sum(b.k),0) AS k,coalesce(sum(b.contribution),0) AS contribution",
    " FROM eligible e LEFT JOIN buyers b USING(yr,user_id) GROUP BY tariff,bucket,e.yr",
    "), cells AS (",
    " SELECT a.tariff,a.bucket,a.n::INTEGER AS n24,b.n::INTEGER AS n25,a.paid AS b24,b.paid::INTEGER AS b25,",
    " b.n*a.paid::DOUBLE/nullif(a.n,0) AS expected,a.k AS k24,b.k AS k25,a.contribution AS m24,b.contribution AS m25",
    " FROM agg a JOIN agg b ON a.tariff=b.tariff AND a.bucket=b.bucket WHERE a.yr=2024 AND b.yr=2025",
    "), totals AS (",
    " SELECT * FROM cells UNION ALL",
    " SELECT NULL,NULL,sum(n24),sum(n25),sum(b24),sum(b25),sum(expected),sum(k24),sum(k25),sum(m24),sum(m25) FROM cells",
    ")",
    "SELECT coalesce(tariff||', '||['<5 ч','от 5 до 20 ч','от 20 ч'][bucket],'Вся аудитория') AS segment,",
    " n24::INTEGER AS base24,100.0*b24/n24 AS pct24,n25::INTEGER AS base25,100.0*b25/n25 AS pct25,",
    " expected, b25::INTEGER AS actual,b25-expected AS gap,b24::INTEGER AS buyers24,k24::INTEGER AS orders24,k25::INTEGER AS orders25,m24/nullif(n24,0) AS net24,m25/nullif(n25,0) AS net25",
    "FROM totals ORDER BY tariff NULLS FIRST,bucket"
  ],
  "grain": "Тариф с максимумом часов в первом полугодии (при равенстве PL2) и объем просмотра",
  "dateRole": "Данные за 2024 и 2025 годы. Фильтр периода на эти данные не влияет.",
  "filters": [],
  "limitation": "Сравниваем вторые полугодия. Умножаем долю покупателей 2024 года на аудиторию той же группы в 2025 году. Срок без аренды отсчитываем до 1 июля. Вся история воспроизводит C77, но длина наблюдения различается. Без лидера года убираем заказы самого популярного фильма в каждой когорте, сохраняя знаменатель. Вклад всех аренд после выплат студии и комиссий делим на всех зрителей группы. В среднюю группу входят зрители с просмотром от 5 часов и строго меньше 20 часов. Итог не складываем с группами. Отклонение не измеряет эффект рекомендации.",
  "fields": {
    "segment": {
      "label": "Тариф и часы",
      "unit": "text"
    },
    "base24": {
      "label": "База 2024",
      "unit": "users"
    },
    "pct24": {
      "label": "Доля 2024",
      "unit": "percent"
    },
    "base25": {
      "label": "База 2025",
      "unit": "users"
    },
    "pct25": {
      "label": "Доля 2025",
      "unit": "percent"
    },
    "expected": {
      "label": "Расчет 2025",
      "unit": "number"
    },
    "actual": {
      "label": "Купили 2025",
      "unit": "users"
    },
    "gap": {
      "label": "Отклонение, чел.",
      "unit": "number"
    },
    "buyers24": {
      "label": "Купили 2024",
      "unit": "users"
    },
    "orders24": {
      "label": "Заказы 2024",
      "unit": "purchases"
    },
    "orders25": {
      "label": "Заказы 2025",
      "unit": "purchases"
    },
    "net24": {
      "label": "На зрителя 2024",
      "unit": "rub"
    },
    "net25": {
      "label": "На зрителя 2025",
      "unit": "rub"
    }
  },
  "localFilters": [
    {
      "id": "history",
      "label": "Без аренды",
      "options": [
        {
          "value": "all",
          "label": "6 месяцев"
        },
        {
          "value": "nine",
          "label": "9 месяцев"
        },
        {
          "value": "ever",
          "label": "Вся история"
        }
      ]
    },
    {
      "id": "hit",
      "label": "Покупки",
      "options": [
        {
          "value": "all",
          "label": "Все фильмы"
        },
        {
          "value": "omit",
          "label": "Без лидера года"
        }
      ]
    }
  ]
};
