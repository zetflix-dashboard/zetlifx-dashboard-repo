export default {
  "label": "Скольким подписчикам можно было предложить аренду фильма любимого жанра в 2025 году",
  "sources": [
    "content_licenses.parquet",
    "content_titles.parquet",
    "rentals.parquet",
    "users.parquet",
    "viewing_daily.parquet"
  ],
  "sql": [
    "WITH cfg AS (SELECT coalesce(try_cast(? AS INTEGER),9999) AS ageLimit), views2025 AS (",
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
    "), days AS (",
    " SELECT DISTINCT genre, d::DATE AS availableDay FROM rights CROSS JOIN generate_series(DATE '2025-07-01',DATE '2025-12-31',INTERVAL 1 DAY) dates(d)",
    " WHERE d BETWEEN starts AND ends AND d>=released AND d::DATE-released<=(SELECT ageLimit FROM cfg)",
    "), contacts AS (",
    " SELECT p.user_id,min(v.d) AS seen FROM pool p JOIN views2025 v ON p.user_id=v.user_id",
    " JOIN days ON days.genre=p.genre AND days.availableDay=v.d",
    " WHERE p.bought IS NULL OR v.d<p.bought GROUP BY p.user_id",
    ")",
    "SELECT stage,n::INTEGER AS viewers FROM (",
    " SELECT 1 AS pos,'Не арендовали в первом полугодии' AS stage,count(*) AS n FROM pool",
    " UNION ALL SELECT 2,'В аренде был фильм любимого жанра',count(*) FROM pool WHERE genre IN (SELECT genre FROM days)",
    " UNION ALL SELECT 3,'Фильм доступен в день просмотра',count(*) FROM contacts",
    ") ORDER BY pos"
  ],
  "grain": "Уникальные зрители PL1 и PL2 без аренды за первое полугодие",
  "dateRole": "Данные за 2025 год. Фильтр периода на эти данные не влияет.",
  "filters": [],
  "limitation": "Для каждого подписчика определили любимый жанр по времени просмотра за первое полугодие. Затем проверили, был ли фильм этого жанра доступен в аренду в день просмотра по подписке во втором полугодии до первой аренды. Данных о показах рекомендаций нет.",
  "fields": {
    "stage": {
      "label": "Этап",
      "unit": "text"
    },
    "viewers": {
      "label": "Зрители",
      "unit": "users"
    }
  },
  "localFilters": [
    {
      "id": "age",
      "label": "Срок с даты релиза",
      "options": [
        {
          "value": "all",
          "label": "Любой срок"
        },
        {
          "value": "90",
          "label": "До 90 дней"
        },
        {
          "value": "30",
          "label": "До 30 дней"
        }
      ]
    }
  ]
};
