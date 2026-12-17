export default {
  "label": "Разница между фактическим и прогнозным числом покупателей во втором полугодии 2025 года",
  "sources": [
    "rentals.parquet",
    "users.parquet",
    "viewing_daily.parquet"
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
    "), deals AS (SELECT user_id,title_id,rental_datetime::DATE AS d FROM read_parquet('rentals.parquet')),",
    "eligible AS (",
    " SELECT a.* FROM aud a CROSS JOIN cfg WHERE NOT EXISTS (",
    " SELECT 1 FROM deals d WHERE d.user_id=a.user_id AND d.d<make_date(a.yr,7,1)",
    " AND d.d>=CASE WHEN cfg.hist='nine' THEN make_date(a.yr-1,10,1) ELSE make_date(a.yr,1,1) END)",
    "), orders AS (",
    " SELECT e.yr,e.user_id,d.title_id FROM eligible e JOIN deals d USING(user_id)",
    " WHERE year(d.d)=e.yr AND month(d.d)>=7",
    "), hits AS (",
    " SELECT yr,title_id FROM orders GROUP BY 1,2 QUALIFY row_number() OVER(PARTITION BY yr ORDER BY count(*) DESC,title_id)=1",
    "), buyers AS (",
    " SELECT DISTINCT o.yr,o.user_id FROM orders o JOIN hits h USING(yr) CROSS JOIN cfg WHERE cfg.hit='all' OR o.title_id<>h.title_id",
    "), agg AS (",
    " SELECT tariff,bucket,e.yr,count(*) AS n,count(b.user_id) AS paid",
    " FROM eligible e LEFT JOIN buyers b USING(yr,user_id) GROUP BY tariff,bucket,e.yr",
    "), cells AS (",
    " SELECT a.tariff,a.bucket,a.n::INTEGER AS n24,b.n::INTEGER AS n25,a.paid AS b24,b.paid::INTEGER AS b25,",
    " b.n*a.paid::DOUBLE/nullif(a.n,0) AS expected",
    " FROM agg a JOIN agg b ON a.tariff=b.tariff AND a.bucket=b.bucket WHERE a.yr=2024 AND b.yr=2025",
    "), totals AS (",
    " SELECT * FROM cells UNION ALL",
    " SELECT NULL,NULL,sum(n24),sum(n25),sum(b24),sum(b25),sum(expected) FROM cells",
    ")",
    "SELECT coalesce(tariff||', '||['<5 ч','от 5 до 20 ч','от 20 ч'][bucket],'Вся аудитория') AS segment,",
    " n24::INTEGER AS base24,100.0*b24/n24 AS pct24,n25::INTEGER AS base25,100.0*b25/n25 AS pct25,",
    " expected, b25::INTEGER AS actual,b25-expected AS gap",
    "FROM totals ORDER BY tariff NULLS FIRST,bucket"
  ],
  "grain": "Тариф с максимумом часов в первом полугодии (при равенстве PL2) и объем просмотра",
  "dateRole": "Данные за 2024 и 2025 годы. Фильтр периода на эти данные не влияет.",
  "filters": [],
  "limitation": "Нет аренды за 6 или 9 месяцев до июля. Для прогноза долю покупателей 2024 года умножили на число зрителей 2025 года в каждой группе. Исключение самого частого фильма каждого года не меняет знаменатель. Разрыв не равен эффекту рекомендации. В среднюю группу входят зрители с просмотром от 5 часов и строго меньше 20 часов. Общий итог показан отдельно от шести групп.",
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
      "label": "Прогноз",
      "unit": "number"
    },
    "actual": {
      "label": "Факт",
      "unit": "users"
    },
    "gap": {
      "label": "Разница между фактом и прогнозом, чел.",
      "unit": "number"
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
          "label": "Без самого популярного фильма года"
        }
      ]
    }
  ]
};
