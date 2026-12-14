export default {
  "label": "homeworkFlows",
  "sources": [
    "subscriptions.parquet",
    "users.parquet"
  ],
  "sql": [
    "WITH bounds AS (SELECT CAST(? AS DATE) lo, last_day(CAST(? AS DATE)) hi), months AS (SELECT CAST(m AS DATE) period FROM bounds, UNNEST(generate_series(lo,date_trunc('month',hi),INTERVAL 1 MONTH)) t(m)), clean AS (SELECT s.* FROM read_parquet('subscriptions.parquet') s JOIN read_parquet('users.parquet') u USING(user_id) WHERE NOT u.is_test) SELECT CAST(m.period AS VARCHAR) period, CAST((SELECT COUNT(*) FROM clean WHERE date_trunc('month',start_date)=m.period AND start_reason<>'Смена тарифа') AS DOUBLE) arrivals,CAST((SELECT COUNT(*) FROM clean WHERE date_trunc('month',end_date)=m.period AND end_reason<>'Смена тарифа') AS DOUBLE) departures FROM months m ORDER BY period"
  ],
  "grain": "Указано в README графиков",
  "dateRole": "Период признания / дата состояния по методике",
  "filters": [
    "period"
  ],
  "limitation": "Смена тарифа исключена с обеих сторон; считаются подписки, не уникальные пользователи.",
  "fields": {
    "period": {
      "label": "Месяц",
      "unit": "month"
    },
    "arrivals": {
      "label": "Приток подписок",
      "unit": "number",
      "additive": true,
      "normalize": true
    },
    "departures": {
      "label": "Отток подписок",
      "unit": "number",
      "additive": true,
      "normalize": true
    }
  }
};
