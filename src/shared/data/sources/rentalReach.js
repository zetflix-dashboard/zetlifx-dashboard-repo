export default {
  "label": "Когда подписчикам был доступен фильм любимого жанра во втором полугодии 2025 года",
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
    ", totals AS (",
    " SELECT count(*) AS audience, count(*) FILTER (WHERE genre IN (SELECT genre FROM days)) AS matched,",
    " (SELECT count(*) FROM contacts) AS eligible FROM pool",
    ")",
    "SELECT stage, n::INTEGER AS viewers, 100.0*n/nullif(audience,0) AS pct FROM totals",
    "CROSS JOIN LATERAL (VALUES",
    " (1, 'В день просмотра', eligible),",
    " (2, 'Только в другие дни', matched - eligible),",
    " (3, 'Фильмов не было', audience - matched)",
    ") AS groups_by_access(pos,stage,n) ORDER BY pos"
  ],
  "grain": "15 434 зрителя тарифов PL1 и PL2 без аренды в первом полугодии 2025 года",
  "dateRole": "Данные за 2025 год. Фильтр периода на эти данные не влияет.",
  "filters": [],
  "limitation": "В первом полугодии 2025 года 15 434 зрителя PL1 и PL2 смотрели контент по подписке и не арендовали фильмы. Любимый жанр определили по времени просмотра. У 8 476 зрителей фильм этого жанра был доступен в день просмотра до первой аренды, включая 7 205 первых возможностей в июле. Расчет для всего каталога. Данных о фактических показах нет. Остальные зрители либо не застали фильм в день просмотра, либо в их жанре не было доступных фильмов.",
  "fields": {
    "stage": {
      "label": "До первой аренды в году",
      "unit": "text"
    },
    "viewers": {
      "label": "Зрители",
      "unit": "users"
    },
    "pct": {
      "label": "Доля зрителей",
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
