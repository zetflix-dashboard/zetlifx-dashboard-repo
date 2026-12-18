export default {
  "label": "Пробы · просмотры, канал и первая оплата",
  "sources": [
    "trials.parquet",
    "users.parquet",
    "viewing_daily.parquet",
    "billing_events.parquet"
  ],
  "sql": [
    "WITH eligible AS (",
    " SELECT t.* FROM read_parquet('trials.parquet') t JOIN read_parquet('users.parquet') u USING(user_id)",
    " WHERE NOT u.is_test AND u.account_type='Прямой пользователь' AND year(t.trial_start_date) IN (2024,2025)",
    " AND t.trial_end_date<=DATE '2025-12-01'",
    "), watch AS (",
    " SELECT v.trial_id,sum(v.hours_watched) AS hours FROM read_parquet('viewing_daily.parquet') v",
    " JOIN eligible e USING(trial_id) GROUP BY 1",
    "), paid AS (",
    " SELECT b.subscription_id,min(b.event_date) AS first_paid",
    " FROM read_parquet('billing_events.parquet') b",
    " WHERE NOT b.is_test AND b.event_status='Успешно' AND b.charged_amount>0 AND b.plan_id IN ('PL1','PL2')",
    " GROUP BY 1",
    "), measured AS (",
    " SELECT e.acquisition_channel_id AS channel,",
    " CASE WHEN coalesce(w.hours,0)<=0 THEN 0 WHEN w.hours<=1 THEN 1 WHEN w.hours<=3 THEN 2",
    " WHEN w.hours<=5 THEN 3 WHEN w.hours<=10 THEN 4 ELSE 5 END AS bucket,",
    " e.is_converted AS created,",
    " (p.first_paid BETWEEN e.trial_end_date AND e.trial_end_date+30) IS TRUE AS paid",
    " FROM eligible e LEFT JOIN watch w USING(trial_id) LEFT JOIN paid p USING(subscription_id)",
    ")",
    "SELECT channel,bucket,count(*)::INTEGER AS trials,count(*) FILTER(WHERE created)::INTEGER AS created,",
    " count(*) FILTER(WHERE paid)::INTEGER AS paid FROM measured GROUP BY 1,2 ORDER BY 1,2"
  ],
  "grain": "Канал × интервал часов просмотра",
  "dateRole": "Начало пробы в 2024–2025; окончание не позднее 01.12.2025, окно 30 дней после окончания.",
  "filters": [],
  "limitation": "Первая успешная оплата привязанной подписки PL1/PL2 в течение 30 дней после пробы. Просмотры по trial_id. Связь не доказывает причинность. Фиксированный срез презентации. Глобальный период и прочие глобальные фильтры не применяются.",
  "fields": {
    "channel": {
      "label": "Канал привлечения",
      "unit": "text"
    },
    "bucket": {
      "label": "Интервал часов (индекс)",
      "unit": "number"
    },
    "trials": {
      "label": "Пробы",
      "unit": "users",
      "additive": true
    },
    "created": {
      "label": "Оформили подписку",
      "unit": "users",
      "additive": true
    },
    "paid": {
      "label": "Успешно оплатили",
      "unit": "users",
      "additive": true
    }
  }
};
