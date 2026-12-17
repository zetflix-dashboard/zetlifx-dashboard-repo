export default {
  "label": "ТОП-4 · Доля первых переходов с Премиума на Базовый · по месяцам",
  "sources": [
    "users.parquet",
    "subscriptions.parquet",
    "billing_events.parquet"
  ],
  "sql": [
    "WITH people AS (SELECT * FROM read_parquet('users.parquet') WHERE NOT is_test AND account_type='Прямой пользователь'),",
    "subs AS (SELECT s.* FROM read_parquet('subscriptions.parquet') s JOIN people USING(user_id) WHERE s.plan_id IN ('PL1','PL2')),",
    "payments AS (SELECT b.*,s.billing_period,s.trial_id,s.start_reason FROM read_parquet('billing_events.parquet') b JOIN subs s USING(user_id,subscription_id,plan_id) WHERE NOT b.is_test AND b.event_status='Успешно'),",
    "yr AS (SELECT * FROM (VALUES (2024),(2025)) v(y)),",
    "members AS (",
    " SELECT DISTINCT y,user_id FROM subs CROSS JOIN yr",
    " WHERE start_date<make_date(y,1,1) AND (end_date IS NULL OR end_date>=make_date(y,1,1)-1)",
    " UNION SELECT DISTINCT y,user_id FROM payments CROSS JOIN yr",
    " WHERE billing_period='Год' AND event_date<make_date(y,1,1)",
    " AND date_trunc('month',service_period_start) BETWEEN make_date(y,1,1)-INTERVAL 11 MONTH AND make_date(y,12,1)",
    "),",
    "seq AS (SELECT *,lead(plan_id) OVER w AS dest,lead(start_date) OVER w AS nd FROM subs",
    " WINDOW w AS (PARTITION BY user_id ORDER BY start_date,subscription_id)),",
    "moves AS (SELECT user_id,year(end_date) AS y,min(end_date) AS dt FROM seq",
    " WHERE plan_id='PL2' AND billing_period='Месяц' AND end_reason='Смена тарифа' AND dest='PL1' AND nd=end_date+1 GROUP BY 1,2),",
    "risk AS (",
    " SELECT DISTINCT m.y,s.user_id,k,dt FROM members m JOIN subs s USING(user_id) LEFT JOIN moves USING(user_id,y)",
    " CROSS JOIN range(1,13) AS months(k)",
    " WHERE s.plan_id='PL2' AND s.billing_period='Месяц' AND s.start_date<make_date(m.y,k::INT,1)",
    " AND (s.end_date IS NULL OR s.end_date>=make_date(m.y,k::INT,1)-1)",
    " AND (dt IS NULL OR dt>=make_date(m.y,k::INT,1))",
    "), rates AS (SELECT y,k,100.0*count(dt) FILTER(WHERE month(dt)=k)/count(*) AS pct FROM risk GROUP BY y,k)",
    "SELECT ['Янв','Фев','Мар','Апр','Май','Июн','Июл','Авг','Сен','Окт','Ноя','Дек'][k] AS mo,",
    "max(pct) FILTER(WHERE y=2024) AS prior,max(pct) FILTER(WHERE y=2025) AS currentValue",
    "FROM rates GROUP BY k ORDER BY k"
  ],
  "grain": "Месяц года",
  "dateRole": "Полные 2024 и 2025 годы. Срез исследования фиксирован, общий период не применяется.",
  "filters": [],
  "limitation": "Действующие на начало года клиенты на месячном PL2 накануне месяца, без предшествующего понижения в этом году. Переход на PL1 со следующего дня. Смена цены не доказывает причину.",
  "fields": {
    "mo": {
      "label": "Месяц",
      "unit": "text"
    },
    "prior": {
      "label": "2024",
      "unit": "percent"
    },
    "currentValue": {
      "label": "2025",
      "unit": "percent"
    }
  }
};
