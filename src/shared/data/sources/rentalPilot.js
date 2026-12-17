export default {
  "label": "Предельный бюджет рекомендаций в зависимости от числа дополнительных покупателей",
  "sources": [
    "billing_channels.parquet",
    "content_licenses.parquet",
    "content_titles.parquet",
    "rentals.parquet",
    "users.parquet",
    "viewing_daily.parquet"
  ],
  "sql": [
    "WITH cfg AS (SELECT coalesce(try_cast(? AS INTEGER),100) AS sharePct,coalesce(try_cast(? AS DOUBLE),0) AS lossRub,",
    " coalesce(try_cast(? AS INTEGER),9999) AS ageLimit), views2025 AS (",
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
    "), scenario AS (",
    " SELECT floor(count(*)*sharePct/100.0)::INTEGER AS assigned,avg(firstNet)::DOUBLE AS contribution, lossRub",
    " FROM people CROSS JOIN cfg GROUP BY sharePct,lossRub",
    "), annual AS (",
    " SELECT count(DISTINCT user_id) AS buyers FROM rentals25 JOIN read_parquet('users.parquet') USING(user_id) WHERE NOT is_test",
    ")",
    "SELECT n AS added, assigned, replace(printf('%.3f',100.0*n/nullif(assigned,0)),'.',',') AS lift, n*contribution AS gross,",
    " (buyers+n)::INTEGER AS target, CASE WHEN n*contribution>=lossRub THEN n*contribution-lossRub ELSE NULL END AS ceilingRub",
    "FROM scenario CROSS JOIN annual CROSS JOIN (VALUES (0),(10),(20),(30),(40),(50),(60)) steps(n) ORDER BY n"
  ],
  "grain": "Одна строка на сценарий прироста числа покупателей первой аренды за год",
  "dateRole": "Данные за 2025 год. Фильтр периода на эти данные не влияет.",
  "filters": [],
  "limitation": "Учебный датасет БПМ4, T13. Сметы и данных о показах нет. По горизонтали сценарии прироста, а не прогноз. На одного дополнительного покупателя считаем одну аренду со средним вкладом выбранной группы. Лимит на запуск и обслуживание равен приросту вклада за вычетом потерь. Пропуск означает, что даже нулевые расходы не покрывают потери. Одно потерянное продление оценено в 340,16 ₽. Размер группы меняет требуемый рост конверсии в таблице. Полный охват не оставляет контрольной группы. Для проверки связать назначение варианта, показ, открытие и оплату по пользователю, фильму и времени. Сравнить все аренды на участника, продления и рекламу с контролем.",
  "fields": {
    "added": {
      "label": "Дополнительные покупатели",
      "unit": "users"
    },
    "ceilingRub": {
      "label": "Предельный бюджет, ₽",
      "unit": "rub"
    },
    "assigned": {
      "label": "Зрители в группе",
      "unit": "users"
    },
    "lift": {
      "label": "Рост конверсии, п. п.",
      "unit": "text"
    },
    "gross": {
      "label": "Вклад до потерь",
      "unit": "rub"
    },
    "target": {
      "label": "Покупатели за год",
      "unit": "users"
    }
  },
  "localFilters": [
    {
      "id": "share",
      "label": "Размер группы",
      "options": [
        {
          "value": "all",
          "label": "100% аудитории"
        },
        {
          "value": "25",
          "label": "25% аудитории"
        },
        {
          "value": "50",
          "label": "50% аудитории"
        },
        {
          "value": "75",
          "label": "75% аудитории"
        }
      ]
    },
    {
      "id": "loss",
      "label": "Потеря продлений",
      "options": [
        {
          "value": "all",
          "label": "Без потерь"
        },
        {
          "value": "340.16",
          "label": "Потеря 1 продления"
        }
      ]
    },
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
