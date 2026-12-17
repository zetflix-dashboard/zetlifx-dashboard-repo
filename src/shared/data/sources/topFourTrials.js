export default {
  "label": "ТОП-4 · После первого отказа · оплата в течение 30 дней",
  "sources": [
    "users.parquet",
    "subscriptions.parquet",
    "billing_events.parquet",
    "trials.parquet"
  ],
  "sql": [
    "WITH people AS (SELECT * FROM read_parquet('users.parquet') WHERE NOT is_test AND account_type='Прямой пользователь'),",
    "subs AS (SELECT s.* FROM read_parquet('subscriptions.parquet') s JOIN people USING(user_id) WHERE s.plan_id IN ('PL1','PL2')),",
    "payments AS (SELECT b.*,s.billing_period,s.trial_id,s.start_reason FROM read_parquet('billing_events.parquet') b JOIN subs s USING(user_id,subscription_id,plan_id) WHERE NOT b.is_test AND b.event_status='Успешно'),",
    "eligible AS (",
    " SELECT t.* FROM read_parquet('trials.parquet') t JOIN people USING(user_id)",
    " WHERE trial_start_date>=DATE '2025-01-01' AND trial_end_date<=DATE '2025-12-31'-30",
    " AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.user_id=t.user_id AND p.event_date<t.trial_start_date)",
    " AND NOT EXISTS (SELECT 1 FROM subs s WHERE s.user_id=t.user_id AND s.start_date<t.trial_start_date)",
    " QUALIFY row_number() OVER(PARTITION BY t.user_id ORDER BY trial_start_date,trial_id)=1",
    "), firstPaid AS (SELECT * FROM payments QUALIFY row_number() OVER(PARTITION BY user_id ORDER BY event_date,event_id)=1),",
    "attempt AS (",
    " SELECT t.trial_id,b.event_status,b.decline_reason,",
    " (t.is_converted AND f.trial_id=t.trial_id AND f.subscription_id=t.subscription_id AND f.start_reason='Конверсия пробного периода'",
    " AND f.event_date BETWEEN t.trial_end_date AND t.trial_end_date+30) IS TRUE AS paid",
    " FROM eligible t JOIN read_parquet('billing_events.parquet') b USING(user_id,subscription_id)",
    " LEFT JOIN firstPaid f ON f.user_id=t.user_id",
    " WHERE NOT b.is_test AND b.event_date BETWEEN t.trial_end_date AND t.trial_end_date+30",
    " QUALIFY row_number() OVER(PARTITION BY t.trial_id ORDER BY b.event_date,b.attempt_number,b.event_id)=1",
    ")",
    "SELECT decline_reason AS reason,CASE WHEN paid THEN 'Оплатили позже' ELSE 'Без оплаты' END AS outcome,count(*)::INTEGER AS clients",
    "FROM attempt WHERE event_status='Отказ' GROUP BY 1,2 ORDER BY 1,2"
  ],
  "grain": "Причина первого отказа × исход пробы",
  "dateRole": "Полные 2024 и 2025 годы. Срез исследования фиксирован, общий период не применяется.",
  "filters": [],
  "limitation": "2025 · Все подходящие пробы с полным окном 0–30 дней. Из 728 клиентов оплатили 485. Среди остальных 243 не все отказы предотвратимы.",
  "fields": {
    "reason": {
      "label": "Первый отказ",
      "unit": "text"
    },
    "outcome": {
      "label": "Исход",
      "unit": "text"
    },
    "clients": {
      "label": "Клиенты",
      "unit": "users"
    }
  }
};
