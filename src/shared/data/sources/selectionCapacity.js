export default {
  "label": "Физические ограничения AVOD и PL3",
  "sources": [
    "ad_inventory.parquet",
    "subscriptions.parquet",
    "users.parquet"
  ],
  "sql": [
    "",
    "WITH settings AS (SELECT CASE WHEN choice='all' THEN 20.0 ELSE CAST(choice AS DOUBLE) END requested FROM (SELECT ? choice)),",
    "ad AS (SELECT month(period) pos,",
    "  'AVOD · '||strftime(period,'%m') metric,sum(sold_impressions) actual,sum(available_impressions) capacity",
    "  FROM read_parquet('ad_inventory.parquet') WHERE year(period)=2025 GROUP BY 1,2),",
    "p AS (",
    "  SELECT s.user_id,CAST(greatest(s.start_date,DATE '2025-01-01') AS DATE) AS entry,",
    "  CAST(least(coalesce(s.end_date,DATE '2025-12-31'),DATE '2025-12-31') AS DATE) AS exit",
    "  FROM read_parquet('subscriptions.parquet') s JOIN read_parquet('users.parquet') u USING(user_id)",
    "  WHERE NOT u.is_test AND s.plan_id='PL3' AND s.start_date<=DATE '2025-12-31' AND (s.end_date IS NULL OR s.end_date>=DATE '2025-01-01')",
    "),",
    "pmonths AS (SELECT user_id,m.period, bool_or(m.period<=date_trunc('month',exit)) billed FROM p,",
    "  unnest(generate_series(date_trunc('month',entry),DATE '2025-12-01',INTERVAL 1 MONTH)) m(period) GROUP BY 1,2),",
    "pl3 AS (SELECT 0 pos,'PL3 · год' metric,count(*) FILTER(WHERE billed) actual,count(*) capacity FROM pmonths),",
    "all_capacity AS (SELECT * FROM pl3 UNION ALL SELECT * FROM ad)",
    "SELECT metric,CAST(actual AS DOUBLE) actual,CAST(capacity AS DOUBLE) capacity,",
    "CAST(100.0*(capacity-actual)/nullif(actual,0) AS DOUBLE) max_growth,",
    "CAST(requested AS DOUBLE) requested,",
    "CAST(least(requested,100.0*(capacity-actual)/nullif(actual,0)) AS DOUBLE) capped_growth,",
    "CAST(greatest(0,requested-100.0*(capacity-actual)/nullif(actual,0)) AS DOUBLE) deficit_pp",
    "FROM all_capacity CROSS JOIN settings ORDER BY pos"
  ],
  "grain": "Одна строка на показатель",
  "dateRole": "Фиксированный срез исследования: 2025, сравнение с 2024. Общий период не применяется.",
  "filters": [],
  "limitation": "PL3: абоненто-месяцы до конца года при сохранении дат входа и без отключений. AVOD: месячные свободные показы относительно проданных. Пределы не оценивают спрос, стоимость или достижимость. Сценарий 20% — условный C60. Единицы факта и предела: PL3 — абоненто-месяцы, AVOD — показы.",
  "fields": {
    "metric": {
      "label": "Направление / месяц",
      "unit": "text"
    },
    "actual": {
      "label": "Факт, единиц",
      "unit": "number"
    },
    "capacity": {
      "label": "Предел, единиц",
      "unit": "number"
    },
    "max_growth": {
      "label": "Физический предел роста",
      "unit": "percent"
    },
    "requested": {
      "label": "Запрошенный рост",
      "unit": "percent"
    },
    "capped_growth": {
      "label": "Рост в пределах ёмкости",
      "unit": "percent"
    },
    "deficit_pp": {
      "label": "Нехватка, п.п.",
      "unit": "number"
    }
  },
  "localFilters": [
    {
      "id": "scenario",
      "label": "Сценарий роста",
      "options": [
        {
          "value": "all",
          "label": "20% (C60)"
        },
        {
          "value": "0",
          "label": "0%"
        },
        {
          "value": "5",
          "label": "5%"
        },
        {
          "value": "10",
          "label": "10%"
        },
        {
          "value": "15",
          "label": "15%"
        },
        {
          "value": "25",
          "label": "25%"
        },
        {
          "value": "30",
          "label": "30%"
        }
      ]
    }
  ]
};
