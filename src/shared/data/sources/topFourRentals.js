export default {
  "label": "ТОП-4 · Первая наблюдаемая аренда · доля зрителей по часам просмотра",
  "sources": [
    "viewing_daily.parquet",
    "users.parquet",
    "rentals.parquet"
  ],
  "sql": [
    "WITH audience AS (",
    " SELECT v.user_id,year(view_date) AS yr,",
    " CASE WHEN sum(CASE WHEN plan_id='PL2' THEN hours_watched ELSE -hours_watched END)>=0 THEN 'PL2' ELSE 'PL1' END AS plan,",
    " CASE WHEN sum(hours_watched)<5 THEN 1 WHEN sum(hours_watched)<20 THEN 2 ELSE 3 END AS bucket",
    " FROM read_parquet('viewing_daily.parquet') v JOIN read_parquet('users.parquet') u USING(user_id)",
    " WHERE NOT u.is_test AND v.access_type='Подписка' AND v.plan_id IN ('PL1','PL2')",
    " AND month(view_date)<=6 AND year(view_date) IN (2024,2025) GROUP BY 1,2",
    "), firstRent AS (SELECT user_id,min(rental_datetime::DATE) AS dt FROM read_parquet('rentals.parquet') GROUP BY 1),",
    "rates AS (",
    " SELECT plan,bucket,yr,100.0*count(dt) FILTER(WHERE year(dt)=yr)/count(*) AS pct",
    " FROM audience LEFT JOIN firstRent USING(user_id) WHERE dt IS NULL OR dt>=make_date(yr,7,1) GROUP BY 1,2,3",
    ")",
    "SELECT plan||' · '||['<5 ч','5–<20 ч','20+ ч'][bucket] AS segment,",
    " max(pct) FILTER(WHERE yr=2024) AS prior,max(pct) FILTER(WHERE yr=2025) AS currentValue",
    "FROM rates GROUP BY plan,bucket ORDER BY plan,bucket"
  ],
  "grain": "Основной тариф × часы просмотра за январь–июнь",
  "dateRole": "Полные 2024 и 2025 годы. Срез исследования фиксирован, общий период не применяется.",
  "filters": [],
  "limitation": "T14 · До 1 июля нет аренды в доступной истории. PL2 при равных часах. При составе 2025 года разница −0,59 п.п., 95% интервал от −1,34 до +0,17 п.п. Снижение не доказано.",
  "fields": {
    "segment": {
      "label": "Тариф и часы",
      "unit": "text"
    },
    "prior": {
      "label": "2024",
      "unit": "percent"
    },
    "currentValue": {
      "label": "2025",
      "unit": "percent"
    }
  }
};
