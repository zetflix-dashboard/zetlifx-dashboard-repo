export default {
  "label": "Новые плательщики с пробой и без пробы",
  "sources": [
    "billing_events.parquet",
    "subscriptions.parquet",
    "users.parquet"
  ],
  "sql": [
    "WITH paid AS (",
    " SELECT b.user_id,b.subscription_id,b.event_date",
    " FROM read_parquet('billing_events.parquet') b JOIN read_parquet('users.parquet') u USING(user_id)",
    " WHERE NOT b.is_test AND NOT u.is_test AND b.plan_id IN ('PL1','PL2')",
    " AND b.event_status='Успешно' AND b.charged_amount>0",
    " QUALIFY row_number() OVER(PARTITION BY b.user_id ORDER BY b.event_date,b.event_id)=1",
    ")",
    "SELECT CASE s.start_reason WHEN 'Конверсия пробного периода' THEN 'После пробы' ELSE 'Без пробы' END AS route,",
    " count(*)::INTEGER AS clients",
    "FROM paid p JOIN read_parquet('subscriptions.parquet') s USING(subscription_id,user_id)",
    "WHERE year(p.event_date) IN (2024,2025)",
    " AND s.start_reason IN ('Конверсия пробного периода','Подписка без пробного периода')",
    "GROUP BY 1 ORDER BY 1"
  ],
  "grain": "Путь первой оплаты",
  "dateRole": "Дата первой успешной положительной оплаты, 2024–2025",
  "filters": [],
  "limitation": "Исключены возвращения после оттока, старые подписки и смены тарифа; это первые новые прямые плательщики, а не все оплаты. Фиксированный срез презентации. Глобальный период и прочие глобальные фильтры не применяются.",
  "fields": {
    "route": {
      "label": "Путь к подписке",
      "unit": "text"
    },
    "clients": {
      "label": "Новые плательщики",
      "unit": "users",
      "additive": true
    }
  }
};
