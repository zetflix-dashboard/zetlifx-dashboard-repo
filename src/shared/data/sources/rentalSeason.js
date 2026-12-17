export default {
  "label": "Число зрителей по месяцу первой аренды в году",
  "sources": [
    "rentals.parquet",
    "users.parquet"
  ],
  "sql": [
    "WITH cfg AS (SELECT ?::VARCHAR AS mode),",
    "annual AS (",
    " SELECT r.user_id, year(rental_datetime) AS yr, min(rental_datetime) AS dt,",
    "        min(min(rental_datetime)) OVER (PARTITION BY r.user_id) AS earliest",
    " FROM read_parquet('rentals.parquet') r JOIN read_parquet('users.parquet') u USING(user_id)",
    " WHERE NOT u.is_test GROUP BY 1,2",
    ")",
    "SELECT ['Янв','Фев','Мар','Апр','Май','Июн','Июл','Авг','Сен','Окт','Ноя','Дек'][month(dt)] AS mon,",
    " count(*) FILTER(WHERE yr=2024)::INTEGER AS prior, count(*) FILTER(WHERE yr=2025)::INTEGER AS currentValue",
    "FROM annual CROSS JOIN cfg WHERE yr IN (2024,2025)",
    "AND (mode='all' OR (mode='past' AND year(earliest)<yr) OR (mode='new' AND year(earliest)=yr))",
    "GROUP BY month(dt) ORDER BY month(dt)"
  ],
  "grain": "Месяц первой оплаты PL4 в календарном году",
  "dateRole": "Данные за 2024 и 2025 годы. Фильтр периода на эти данные не влияет.",
  "filters": [],
  "limitation": "Один человек учитывается один раз за год. Историю проверяем до 1 января каждого года с октября 2023 года. Отсутствие записи не означает, что зритель новый. В 2024 году было 6 687 покупателей и 8 075 заказов на 2 174 425 ₽. В 2025 году было 11 486 покупателей и 13 947 заказов на 3 925 153 ₽. Выручка равна числу покупателей, умноженному на заказы на человека и средний чек.",
  "fields": {
    "mon": {
      "label": "Месяц",
      "unit": "text"
    },
    "prior": {
      "label": "2024",
      "unit": "users"
    },
    "currentValue": {
      "label": "2025",
      "unit": "users"
    }
  },
  "localFilters": [
    {
      "id": "history",
      "label": "Ранее",
      "options": [
        {
          "value": "all",
          "label": "Все"
        },
        {
          "value": "new",
          "label": "Нет в истории"
        },
        {
          "value": "past",
          "label": "Была аренда"
        }
      ]
    }
  ]
};
