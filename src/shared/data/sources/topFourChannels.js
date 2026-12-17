export default {
  "label": "ТОП-4 · Премиум · месяцы оплаты на нового клиента",
  "sources": [
    "users.parquet",
    "subscriptions.parquet",
    "billing_events.parquet"
  ],
  "sql": [
    "WITH people AS (SELECT * FROM read_parquet('users.parquet') WHERE NOT is_test AND account_type='Прямой пользователь'),",
    "subs AS (SELECT s.* FROM read_parquet('subscriptions.parquet') s JOIN people USING(user_id) WHERE s.plan_id IN ('PL1','PL2')),",
    "payments AS (SELECT b.*,s.billing_period,s.trial_id,s.start_reason FROM read_parquet('billing_events.parquet') b JOIN subs s USING(user_id,subscription_id,plan_id) WHERE NOT b.is_test AND b.event_status='Успешно'),",
    "initial AS (SELECT * FROM payments QUALIFY row_number() OVER(PARTITION BY user_id ORDER BY event_date,event_id)=1),",
    "entry AS (SELECT * FROM subs QUALIFY row_number() OVER(PARTITION BY user_id ORDER BY start_date,subscription_id)=1),",
    "cohort AS (",
    " SELECT p.user_id,u.acquisition_channel_id AS channel,p.plan_id AS plan,year(p.event_date) AS yr,",
    " quarter(p.event_date) AS qtr,date_trunc('month',p.event_date) AS m0",
    " FROM initial p JOIN entry e USING(user_id) JOIN people u USING(user_id)",
    " WHERE year(p.event_date) IN (2024,2025) AND month(p.event_date)<=6 AND p.billing_period='Месяц'",
    " AND year(e.start_date)>=year(p.event_date) AND e.start_reason NOT IN ('Возврат после оттока','Действующая подписка на начало истории')",
    "), grouped AS (",
    " SELECT c.channel,c.plan,c.yr,c.qtr,count(DISTINCT c.user_id) AS n,count(*) AS units",
    " FROM cohort c JOIN payments p ON p.user_id=c.user_id AND p.billing_period='Месяц'",
    " AND p.event_date>=c.m0 AND p.event_date<c.m0+INTERVAL 6 MONTH GROUP BY ALL",
    "), paired AS (",
    " SELECT a.plan,a.qtr,a.channel,a.units,a.n,b.units*a.n::DOUBLE/b.n AS benchmark",
    " FROM grouped a JOIN grouped b USING(plan,qtr,channel) WHERE a.yr=2025 AND b.yr=2024",
    ")",
    "SELECT channel||' · '||qtr||' кв.' AS segment,benchmark/n AS prior,units::DOUBLE/n AS currentValue",
    "FROM paired WHERE plan='PL2' ORDER BY channel,qtr"
  ],
  "grain": "Канал × квартал первого платежа PL2",
  "dateRole": "Полные 2024 и 2025 годы. Срез исследования фиксирован, общий период не применяется.",
  "filters": [],
  "limitation": "R1 · Новые клиенты с первым месячным платежом в январе–июне. Считаем шесть месяцев с месяца входа. Применяем средние 2024 года к численности тех же групп 2025 года. Годовой переход не равен уходу.",
  "fields": {
    "segment": {
      "label": "Канал и квартал",
      "unit": "text"
    },
    "prior": {
      "label": "2024",
      "unit": "number"
    },
    "currentValue": {
      "label": "2025",
      "unit": "number"
    }
  }
};
