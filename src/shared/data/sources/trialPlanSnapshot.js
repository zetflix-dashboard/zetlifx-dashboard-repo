export default {
  "label": "Активные тарифы на 31.12.2025",
  "sources": [
    "subscriptions.parquet",
    "users.parquet"
  ],
  "sql": [
    "WITH active AS (",
    " SELECT s.plan_id,count(DISTINCT s.user_id)::INTEGER AS clients",
    " FROM read_parquet('subscriptions.parquet') s JOIN read_parquet('users.parquet') u USING(user_id)",
    " WHERE NOT u.is_test AND s.plan_id IN ('PL1','PL2','PL3')",
    " AND s.start_date<=DATE '2025-12-31' AND (s.end_date IS NULL OR s.end_date>=DATE '2025-12-31')",
    " GROUP BY s.plan_id",
    ")",
    "SELECT CASE plan_id WHEN 'PL1' THEN 'Базовый' WHEN 'PL2' THEN 'Премиум' ELSE 'Партнёрский' END AS plan,",
    " clients FROM active ORDER BY plan_id"
  ],
  "grain": "Тариф",
  "dateRole": "Активность на 31.12.2025",
  "filters": [],
  "limitation": "Фиксированный срез презентации. Глобальный период и прочие глобальные фильтры не применяются.",
  "fields": {
    "plan": {
      "label": "Тариф",
      "unit": "text"
    },
    "clients": {
      "label": "Активные подписчики",
      "unit": "users",
      "additive": true
    }
  }
};
