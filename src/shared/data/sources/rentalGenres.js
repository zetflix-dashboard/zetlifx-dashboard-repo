export default {
  "label": "Доступность фильмов для аренды по жанрам и месяцам во втором полугодии 2025 года",
  "sources": [
    "content_licenses.parquet",
    "content_titles.parquet",
    "rentals.parquet",
    "users.parquet",
    "viewing_daily.parquet"
  ],
  "sql": [
    "WITH cfg AS (SELECT coalesce(try_cast(? AS INTEGER),90) AS ageLimit), views2025 AS (",
    " SELECT v.user_id, v.view_date::DATE AS d,v.title_id,v.plan_id,round(v.hours_watched*100) AS hrs",
    " FROM read_parquet('viewing_daily.parquet') v JOIN read_parquet('users.parquet') u USING(user_id)",
    " WHERE NOT u.is_test AND v.access_type='Подписка' AND v.plan_id IN ('PL1','PL2') AND year(v.view_date)=2025",
    "), rentals25 AS (",
    " SELECT r.*,rental_datetime::DATE AS bought FROM read_parquet('rentals.parquet') r WHERE year(rental_datetime)=2025",
    "), firstBuy AS (",
    " SELECT * FROM rentals25 QUALIFY row_number() OVER(PARTITION BY user_id ORDER BY rental_datetime,rental_id)=1",
    "), genres AS (",
    " SELECT v.user_id,t.genre,sum(hrs) AS watched,sum(CASE WHEN plan_id='PL2' THEN hrs ELSE -hrs END) AS balance",
    " FROM views2025 v JOIN read_parquet('content_titles.parquet') t USING(title_id)",
    " WHERE d<DATE '2025-07-01' GROUP BY 1,2",
    "), favorites AS (",
    " SELECT user_id,genre,CASE WHEN sum(balance) OVER(PARTITION BY user_id)>=0 THEN 'PL2' ELSE 'PL1' END AS tariff,",
    " sum(watched) OVER(PARTITION BY user_id) AS hours100",
    " FROM genres QUALIFY row_number() OVER(PARTITION BY user_id ORDER BY watched DESC,genre)=1",
    "), pool AS (",
    " SELECT f.*,b.bought FROM favorites f LEFT JOIN firstBuy b USING(user_id)",
    " WHERE hours100>0 AND (b.bought IS NULL OR b.bought>=DATE '2025-07-01')",
    "), rights AS (",
    " SELECT t.genre,t.platform_release_date::DATE AS released,l.license_start::DATE AS starts,l.license_end::DATE AS ends",
    " FROM read_parquet('content_titles.parquet') t JOIN read_parquet('content_licenses.parquet') l USING(title_id)",
    " WHERE t.content_type='Фильм' AND t.availability='Аренда'",
    "), snapshots AS (",
    " SELECT DISTINCT p.genre,d::DATE AS dt FROM pool p CROSS JOIN generate_series(DATE '2025-07-01',DATE '2025-12-01',INTERVAL 1 MONTH) dates(d)",
    " WHERE p.bought IS NULL OR p.bought>=d",
    ")",
    "SELECT ['Июл','Авг','Сен','Окт','Ноя','Дек'][month(dt)-6] AS mon,s.genre,",
    " max(CASE WHEN dt BETWEEN starts AND ends AND dt>=released AND dt-released<=ageLimit THEN 100 ELSE 0 END) AS coverage",
    "FROM snapshots s LEFT JOIN rights r USING(genre) CROSS JOIN cfg GROUP BY dt,s.genre ORDER BY dt,s.genre"
  ],
  "grain": "Месяц и любимый жанр по часам просмотра за первое полугодие",
  "dateRole": "Данные за 2025 год. Фильтр периода на эти данные не влияет.",
  "filters": [],
  "limitation": "Исходный фильтр учитывает фильмы, вышедшие на платформе не более 90 дней назад. Для сравнения с полным каталогом в других карточках выберите «Любой срок». Светлая ячейка означает, что на первое число месяца был хотя бы один фильм жанра с действующей лицензией. Внутри жанра права одинаковы для всех зрителей. Учитываем только тех, кто еще не арендовал фильм в этом году.",
  "fields": {
    "mon": {
      "label": "Месяц",
      "unit": "text"
    },
    "genre": {
      "label": "Жанр",
      "unit": "text"
    },
    "coverage": {
      "label": "Доступность",
      "unit": "percent"
    }
  },
  "localFilters": [
    {
      "id": "age",
      "label": "Срок с даты релиза",
      "options": [
        {
          "value": "all",
          "label": "До 90 дней"
        },
        {
          "value": "30",
          "label": "До 30 дней"
        },
        {
          "value": "9999",
          "label": "Любой срок"
        }
      ]
    }
  ]
};
