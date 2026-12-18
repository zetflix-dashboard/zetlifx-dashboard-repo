export default {
  "label": "Регионы, доля пользователей",
  "sources": [
    "users.parquet"
  ],
  "sql": [
    "WITH counts AS (",
    " SELECT coalesce(region,'Не указан') AS category,count(*)::INTEGER AS clients",
    " FROM read_parquet('users.parquet') WHERE NOT is_test GROUP BY 1",
    ")",
    "SELECT category,clients,100.0*clients/nullif(sum(clients) OVER(),0) AS pct",
    "FROM counts ORDER BY clients DESC, category"
  ],
  "grain": "Категория профиля",
  "dateRole": "Все нетестовые аккаунты в снимке на 31.12.2025",
  "filters": [],
  "limitation": "Фиксированный срез презентации. Глобальный период и прочие глобальные фильтры не применяются.",
  "fields": {
    "category": {
      "label": "Категория",
      "unit": "text"
    },
    "clients": {
      "label": "Пользователи",
      "unit": "users",
      "additive": true
    },
    "pct": {
      "label": "Доля",
      "unit": "percent"
    }
  }
};
