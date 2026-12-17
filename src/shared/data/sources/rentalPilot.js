export default {
  "label": "Доход и расходы на тест при разном росте конверсии в аренду, п. п.",
  "sources": [
    "billing_channels.parquet",
    "content_licenses.parquet",
    "content_titles.parquet",
    "rentals.parquet",
    "users.parquet",
    "viewing_daily.parquet"
  ],
  "sql": [
    "WITH cfg AS (SELECT coalesce(try_cast(? AS INTEGER),5000) AS costRub,",
    " coalesce(try_cast(? AS INTEGER),50) AS sharePct,coalesce(try_cast(? AS DOUBLE),0) AS lossRub,",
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
    " SELECT floor(count(*)*sharePct/100.0)::INTEGER AS assigned,avg(firstNet)::DOUBLE AS contribution,",
    " costRub, costRub+lossRub AS expense FROM people CROSS JOIN cfg GROUP BY sharePct,costRub,lossRub",
    "), planValues AS (",
    " SELECT *,ceil(expense/nullif(contribution,0))::INTEGER AS needed,assigned*pp/100.0 AS extraBuyers",
    " FROM scenario CROSS JOIN (VALUES (0.0),(0.5),(1.0),(1.5),(2.0),(2.5),(3.0)) steps(pp)",
    ")",
    "SELECT pp::DOUBLE AS lift,assigned,extraBuyers::DOUBLE AS added,extraBuyers*contribution AS gross,",
    " extraBuyers*contribution-expense AS profit,expense::DOUBLE AS cost,needed,replace(printf('%.3f',100.0*needed/nullif(assigned,0)),'.',',') AS threshold, ((SELECT count(DISTINCT user_id) FROM rentals25 JOIN read_parquet('users.parquet') USING(user_id) WHERE NOT is_test)+needed)::INTEGER AS target, greatest(0,extraBuyers*contribution-(expense-costRub)) AS ceilingRub",
    "FROM planValues ORDER BY pp"
  ],
  "grain": "Один сценарий на строку. Разница конверсий к декабрю относительно обычной витрины",
  "dateRole": "Данные за 2025 год. Фильтр периода на эти данные не влияет.",
  "filters": [],
  "limitation": "Расходы на запуск и обслуживание условны. При 50% охвата из 8 476 человек в тесте 4 238. Считаем одну дополнительную сделку на человека, без повторов. При 5 000 ₽ нужны 43 дополнительных покупателя. При потере одного продления вычитаем 340,16 ₽ один раз. Лимит расходов равен дополнительному вкладу за вычетом потерь, минимум 0 ₽. Если потери выше вклада, даже бесплатный запуск убыточен. Цель за год равна 11 486 плюс минимум покупателей для окупаемости. Доли группы 100% соответствуют полному запуску без контроля.",
  "fields": {
    "lift": {
      "label": "Рост, п. п.",
      "unit": "number"
    },
    "assigned": {
      "label": "Размер группы",
      "unit": "users"
    },
    "added": {
      "label": "Прирост, чел.",
      "unit": "number"
    },
    "gross": {
      "label": "Дополнительный доход от аренды",
      "unit": "rub"
    },
    "profit": {
      "label": "Результат",
      "unit": "rub"
    },
    "needed": {
      "label": "Нужно покупателей",
      "unit": "users"
    },
    "threshold": {
      "label": "Порог, п. п.",
      "unit": "text"
    },
    "cost": {
      "label": "Расходы и потери",
      "unit": "rub"
    },
    "target": {
      "label": "За год для окупаемости",
      "unit": "users"
    },
    "ceilingRub": {
      "label": "Лимит расходов",
      "unit": "rub"
    }
  },
  "localFilters": [
    {
      "id": "spend",
      "label": "Расходы",
      "options": [
        {
          "value": "all",
          "label": "5 000 ₽ (пример)"
        },
        {
          "value": "931",
          "label": "931 ₽"
        },
        {
          "value": "0",
          "label": "0 ₽"
        },
        {
          "value": "1000",
          "label": "1 000 ₽"
        },
        {
          "value": "10000",
          "label": "10 000 ₽"
        },
        {
          "value": "20000",
          "label": "20 000 ₽"
        }
      ]
    },
    {
      "id": "share",
      "label": "Размер группы",
      "options": [
        {
          "value": "all",
          "label": "50%"
        },
        {
          "value": "25",
          "label": "25%"
        },
        {
          "value": "75",
          "label": "75%"
        },
        {
          "value": "100",
          "label": "100%"
        }
      ]
    },
    {
      "id": "loss",
      "label": "Потеря продлений",
      "options": [
        {
          "value": "all",
          "label": "Нет"
        },
        {
          "value": "340.16",
          "label": "1 продление"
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
