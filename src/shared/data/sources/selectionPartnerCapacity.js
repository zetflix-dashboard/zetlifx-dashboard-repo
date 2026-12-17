export default {
  "label": "PL3: фактический срок и максимальное число месяцев начисления",
  "sources": [
    "subscriptions.parquet",
    "users.parquet"
  ],
  "sql": [
    "WITH settings AS (SELECT CASE WHEN choice='all' THEN 20.0 ELSE CAST(choice AS DOUBLE) END requested FROM (SELECT ? choice)),",
    "p AS (",
    "  SELECT s.user_id,CAST(greatest(s.start_date,DATE '2025-01-01') AS DATE) AS entry,",
    "  CAST(least(coalesce(s.end_date,DATE '2025-12-31'),DATE '2025-12-31') AS DATE) AS exit",
    "  FROM read_parquet('subscriptions.parquet') s JOIN read_parquet('users.parquet') u USING(user_id)",
    "  WHERE NOT u.is_test AND s.plan_id='PL3' AND s.start_date<=DATE '2025-12-31' AND (s.end_date IS NULL OR s.end_date>=DATE '2025-01-01')",
    "),",
    "pmonths AS (SELECT user_id,m.period, bool_or(m.period<=date_trunc('month',exit)) billed FROM p,",
    "  unnest(generate_series(date_trunc('month',entry),DATE '2025-12-01',INTERVAL 1 MONTH)) m(period) GROUP BY 1,2),",
    "stats AS (SELECT count(*) FILTER(WHERE billed) actual,count(*) capacity,count(DISTINCT user_id) subscribers FROM pmonths)",
    "SELECT metric,CAST(avg_months AS DOUBLE) avg_months FROM stats CROSS JOIN settings,LATERAL(VALUES",
    "(1,'Фактическая'||chr(10)||'длительность',1.0*actual/nullif(subscribers,0)),",
    "(2,'Максимально'||chr(10)||'возможная'||chr(10)||'длительность',1.0*capacity/nullif(subscribers,0)),",
    "(3,'Целевая'||chr(10)||'длительность'||chr(10)||'(+'||CAST(CAST(requested AS INTEGER) AS VARCHAR)||'%)',1.0*actual/nullif(subscribers,0)*(1+requested/100.0))",
    ") v(pos,metric,avg_months) ORDER BY pos"
  ],
  "grain": "Одна строка на вариант длительности доступа",
  "dateRole": "Фиксированный срез: 2025. Общий период не применяется.",
  "filters": [],
  "limitation": "Факт - число начисленных абоненто-месяцев на уникального абонента PL3 за 2025. Максимум сохраняет то же число абонентов и даты входа, но предполагает отсутствие отключений до конца года. Сценарий умножает факт на 1 + выбранный процент. Не является прогнозом.",
  "fields": {
    "metric": {
      "label": "Вариант расчёта",
      "unit": "text"
    },
    "avg_months": {
      "label": "Месяцев начисления на абонента",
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
          "label": "+20% (сценарий)"
        },
        {
          "value": "0",
          "label": "+0%"
        },
        {
          "value": "5",
          "label": "+5%"
        },
        {
          "value": "10",
          "label": "+10%"
        },
        {
          "value": "15",
          "label": "+15%"
        },
        {
          "value": "25",
          "label": "+25%"
        },
        {
          "value": "30",
          "label": "+30%"
        }
      ]
    }
  ]
};
