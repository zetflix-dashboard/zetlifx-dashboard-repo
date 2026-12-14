export default {
  "label": "homeworkSubscribers",
  "sources": [
    "ad_revenue.parquet",
    "billing_channels.parquet",
    "billing_events.parquet",
    "cost_pools.parquet",
    "partner_settlements.parquet",
    "refunds.parquet",
    "rentals.parquet",
    "subscriptions.parquet",
    "users.parquet"
  ],
  "sql": [
    "WITH bounds AS (SELECT CAST(? AS DATE) lo, last_day(CAST(? AS DATE)) hi), months AS (SELECT CAST(m AS DATE) period FROM bounds, UNNEST(generate_series(lo,date_trunc('month',hi),INTERVAL 1 MONTH)) t(m)), users_clean AS (SELECT * FROM read_parquet('users.parquet') WHERE NOT is_test),",
    "paid AS (SELECT b.*,s.billing_period FROM read_parquet('billing_events.parquet') b JOIN users_clean u USING(user_id) JOIN read_parquet('subscriptions.parquet') s USING(subscription_id) WHERE NOT b.is_test AND b.event_status='Успешно'),",
    "recognized AS (SELECT p.user_id,p.plan_id,p.billing_channel_id,CAST(m AS DATE) period,CAST(round(p.charged_amount/12.0,2) AS DOUBLE) revenue FROM paid p,UNNEST(generate_series(date_trunc('month',service_period_start),date_trunc('month',service_period_start)+INTERVAL 11 MONTH,INTERVAL 1 MONTH)) t(m) WHERE billing_period='Год'",
    "UNION ALL SELECT user_id,plan_id,billing_channel_id,CAST(date_trunc('month',event_date) AS DATE),CAST(charged_amount AS DOUBLE) FROM paid WHERE billing_period='Месяц'),",
    "rent AS (SELECT r.* FROM read_parquet('rentals.parquet') r JOIN users_clean u USING(user_id)),",
    "refund AS (SELECT b.user_id,b.plan_id,b.billing_channel_id,r.refund_date,r.amount FROM read_parquet('refunds.parquet') r JOIN paid b USING(event_id)),",
    "operations AS (SELECT user_id,plan_id,billing_channel_id,event_date dt,CAST(charged_amount AS DOUBLE) payment,CAST(store_commission+charged_amount*bc.acquiring_fee_rate AS DOUBLE) direct_cost FROM paid JOIN read_parquet('billing_channels.parquet') bc USING(billing_channel_id)",
    "UNION ALL SELECT user_id,'PL4',billing_channel_id,CAST(rental_datetime AS DATE),CAST(price AS DOUBLE),CAST(store_commission+price*bc.acquiring_fee_rate+licensor_share_amount AS DOUBLE) FROM rent JOIN read_parquet('billing_channels.parquet') bc USING(billing_channel_id)),",
    "direct_revenue AS (SELECT user_id,plan_id,billing_channel_id,period,revenue FROM recognized UNION ALL SELECT user_id,'PL4',billing_channel_id,CAST(date_trunc('month',rental_datetime) AS DATE),CAST(price AS DOUBLE) FROM rent UNION ALL SELECT user_id,plan_id,billing_channel_id,CAST(date_trunc('month',refund_date) AS DATE),-CAST(amount AS DOUBLE) FROM refund),",
    "financial AS (SELECT m.period,coalesce(s.subs,0) subs,coalesce(r.rentals,0) rentals,coalesce(p.partners,0) partners,coalesce(a.ads,0) ads,coalesce(f.refunds,0) refunds,coalesce(c.cogs,0) cogs,coalesce(c.opex,0) opex FROM months m",
    "LEFT JOIN (SELECT period,SUM(revenue) subs FROM recognized GROUP BY period) s USING(period)",
    "LEFT JOIN (SELECT CAST(date_trunc('month',rental_datetime) AS DATE) period,SUM(price) rentals FROM rent GROUP BY 1) r USING(period)",
    "LEFT JOIN (SELECT period,SUM(amount) partners FROM read_parquet('partner_settlements.parquet') GROUP BY period) p USING(period)",
    "LEFT JOIN (SELECT period,SUM(revenue) ads FROM read_parquet('ad_revenue.parquet') GROUP BY period) a USING(period)",
    "LEFT JOIN (SELECT CAST(date_trunc('month',refund_date) AS DATE) period,SUM(amount) refunds FROM refund GROUP BY 1) f USING(period)",
    "LEFT JOIN (SELECT period,SUM(pool_amount) FILTER(WHERE cost_layer='Себестоимость') cogs,SUM(pool_amount) FILTER(WHERE cost_layer='Операционные расходы') opex FROM read_parquet('cost_pools.parquet') GROUP BY period) c USING(period)),",
    "fin AS (SELECT *,subs+rentals+partners+ads-refunds net_revenue,subs+rentals+partners+ads-refunds-cogs gross_profit,subs+rentals+partners+ads-refunds-cogs-opex operating_profit FROM financial) SELECT CAST(m.period AS VARCHAR) period,CAST(COUNT(DISTINCT s.user_id) FILTER(WHERE s.plan_id='PL1') AS DOUBLE) pl1,CAST(COUNT(DISTINCT s.user_id) FILTER(WHERE s.plan_id='PL2') AS DOUBLE) pl2,CAST(COUNT(DISTINCT s.user_id) FILTER(WHERE s.plan_id='PL3') AS DOUBLE) pl3,CAST((SELECT COUNT(DISTINCT user_id) FROM rent r WHERE date_trunc('month',r.rental_datetime)=m.period) AS DOUBLE) pl4 FROM months m LEFT JOIN read_parquet('subscriptions.parquet') s ON s.start_date<=last_day(m.period) AND (s.end_date IS NULL OR s.end_date>=last_day(m.period)) AND s.user_id IN (SELECT user_id FROM users_clean) GROUP BY m.period ORDER BY m.period"
  ],
  "grain": "Указано в README графиков",
  "dateRole": "Период признания / дата состояния по методике",
  "filters": [
    "period"
  ],
  "limitation": "PL1–PL3 — активные подписчики EOM, PL4 — уникальные арендаторы месяца; разные базы.",
  "fields": {
    "period": {
      "label": "Месяц",
      "unit": "month"
    },
    "pl1": {
      "label": "PL1 — активные на конец месяца",
      "unit": "users"
    },
    "pl2": {
      "label": "PL2 — активные на конец месяца",
      "unit": "users"
    },
    "pl3": {
      "label": "PL3 — активные на конец месяца",
      "unit": "users"
    },
    "pl4": {
      "label": "PL4 — арендаторы за месяц",
      "unit": "users"
    }
  }
};
