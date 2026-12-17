export default {
  "label": "Доход от аренды на покупателя и на зрителя во втором полугодии 2025 года",
  "sources": [
    "billing_channels.parquet",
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
    "), facts AS (",
    " SELECT r.user_id,r.rental_id,r.price-r.licensor_share_amount-r.store_commission-round(r.price*bc.acquiring_fee_rate,2) AS margin",
    " FROM rentals25 r JOIN read_parquet('billing_channels.parquet') bc USING(billing_channel_id)",
    "), people AS (",
    " SELECT p.user_id,tariff,CASE WHEN hours100<500 THEN 1 WHEN hours100<2000 THEN 2 ELSE 3 END AS bucket,",
    " c.seen, max(CASE WHEN b.rental_id=m.rental_id THEN m.margin END) AS firstNet,coalesce(sum(m.margin),0) AS net",
    " FROM contacts c JOIN pool p USING(user_id) LEFT JOIN firstBuy b USING(user_id) LEFT JOIN facts m ON p.user_id=m.user_id",
    " GROUP BY 1,2,3,4",
    ")",
    "SELECT coalesce(tariff||', '||['<5 ч','5 ч и более, но меньше 20 ч','от 20 ч'][bucket],'Все') AS segment,",
    " count(*)::INTEGER AS reach,count(firstNet)::INTEGER AS buyers,100.0*count(firstNet)/count(*) AS conversion,",
    " avg(firstNet)::DOUBLE AS firstMargin,avg(net)::DOUBLE AS perViewer,0.01*count(*)*avg(firstNet)::DOUBLE AS budget",
    "FROM people GROUP BY GROUPING SETS ((tariff,bucket),()) ORDER BY tariff NULLS FIRST,bucket"
  ],
  "grain": "Первый возможный контакт до покупки. Основной тариф и часы просмотра до июля",
  "dateRole": "Данные за 2025 год. Фильтр периода на эти данные не влияет.",
  "filters": [],
  "limitation": "До первой аренды в году зритель смотрел подписку в день доступности фильма любимого жанра. Это оценка возможности рекомендации. Из цены вычитаем долю студии, комиссию магазина и эквайринг. Первые сделки делим на покупателей, все сделки на всех зрителей, включая тех, кто не покупал. Лимит рассчитан для всей группы при росте конверсии на 1 п. п. без повторов и потерь. Для группы 50% используйте C95. Итог не складываем с группами.",
  "fields": {
    "segment": {
      "label": "Сегмент",
      "unit": "text"
    },
    "reach": {
      "label": "Могли получить рекомендацию",
      "unit": "users"
    },
    "buyers": {
      "label": "Купили",
      "unit": "users"
    },
    "conversion": {
      "label": "Конверсия",
      "unit": "percent"
    },
    "firstMargin": {
      "label": "Вклад первой аренды",
      "unit": "rub"
    },
    "perViewer": {
      "label": "Вклад на зрителя",
      "unit": "rub"
    },
    "budget": {
      "label": "Лимит при росте на 1 п. п.",
      "unit": "rub"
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
