export default {
  "label": "Первый отказ после пробы · исходы повторов",
  "sources": [
    "trials.parquet",
    "users.parquet",
    "billing_events.parquet",
    "subscriptions.parquet"
  ],
  "sql": [
    "WITH eligible AS (",
    " SELECT t.* FROM read_parquet('trials.parquet') t JOIN read_parquet('users.parquet') u USING(user_id)",
    " WHERE NOT u.is_test AND u.account_type='Прямой пользователь' AND year(t.trial_start_date)=2025",
    " AND t.trial_end_date<=DATE '2025-12-01'",
    "), events AS (",
    " SELECT t.trial_id,b.event_id,b.event_date,b.attempt_number,b.event_status,b.decline_reason",
    " FROM eligible t JOIN read_parquet('billing_events.parquet') b USING(user_id,subscription_id)",
    " WHERE NOT b.is_test AND b.event_date BETWEEN t.trial_end_date AND t.trial_end_date+30",
    "), first_event AS (",
    " SELECT * FROM events",
    " QUALIFY row_number() OVER(PARTITION BY trial_id ORDER BY event_date,attempt_number,event_id)=1",
    "), failures AS (SELECT * FROM first_event WHERE event_status='Отказ'),",
    " outcomes AS (",
    " SELECT f.trial_id,coalesce(f.decline_reason,'Не указана') AS reason,",
    " coalesce(max(e.event_status) FILTER(WHERE e.attempt_number=2),'Нет попытки') AS second,",
    " coalesce(max(e.decline_reason) FILTER(WHERE e.attempt_number=2),'') AS secondReason,",
    " coalesce(max(e.event_status) FILTER(WHERE e.attempt_number=3),'Нет попытки') AS third,",
    " coalesce(max(e.decline_reason) FILTER(WHERE e.attempt_number=3),'') AS thirdReason",
    " FROM failures f LEFT JOIN events e ON e.trial_id=f.trial_id AND e.event_date BETWEEN f.event_date AND f.event_date+7",
    " GROUP BY 1,2",
    "), additions AS (",
    " SELECT count(DISTINCT s.user_id)::INTEGER AS newSubscribers",
    " FROM read_parquet('subscriptions.parquet') s JOIN read_parquet('users.parquet') u USING(user_id)",
    " WHERE NOT u.is_test AND u.account_type='Прямой пользователь' AND s.plan_id IN ('PL1','PL2')",
    " AND year(s.start_date)=2025",
    " AND s.start_reason IN ('Конверсия пробного периода','Подписка без пробного периода')",
    ")",
    "SELECT reason,second,secondReason,third,thirdReason,count(*)::INTEGER AS clients,newSubscribers",
    "FROM outcomes CROSS JOIN additions GROUP BY 1,2,3,4,5,7 ORDER BY 1,2,3,4,5"
  ],
  "grain": "Причины и исходы первого цикла: первый отказ × второй исход × третий исход",
  "dateRole": "Начало пробы в 2025 году; окончание не позднее 01.12.2025, окно наблюдения 30 дней.",
  "filters": [],
  "limitation": "Первый отказ и повторные попытки первого цикла той же подписки (через 3 и 7 дней); без тестовых. Фиксированный срез презентации. Глобальный период и прочие глобальные фильтры не применяются.",
  "fields": {
    "reason": {
      "label": "Причина первого отказа",
      "unit": "text"
    },
    "second": {
      "label": "Вторая попытка",
      "unit": "text"
    },
    "third": {
      "label": "Третья попытка",
      "unit": "text"
    },
    "clients": {
      "label": "Клиенты",
      "unit": "users",
      "additive": true
    },
    "newSubscribers": {
      "label": "Новые созданные подписки (уникальные пользователи) 2025",
      "unit": "users"
    },
    "secondReason": {
      "label": "Причина второго отказа",
      "unit": "text"
    },
    "thirdReason": {
      "label": "Причина третьего отказа",
      "unit": "text"
    }
  }
};
