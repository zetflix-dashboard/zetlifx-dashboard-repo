export default {
  "label": "homeworkIncomeTable",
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
    "fin AS (SELECT *,subs+rentals+partners+ads-refunds net_revenue,subs+rentals+partners+ads-refunds-cogs gross_profit,subs+rentals+partners+ads-refunds-cogs-opex operating_profit FROM financial), customer_month AS (SELECT CAST(date_trunc('month',dt) AS DATE) period,COUNT(DISTINCT user_id) clients,COUNT(*) orders FROM operations CROSS JOIN bounds WHERE dt BETWEEN lo AND hi GROUP BY 1), units_month AS (SELECT period,SUM(units) units FROM (SELECT period,COUNT(*) units FROM recognized GROUP BY period UNION ALL SELECT CAST(date_trunc('month',rental_datetime) AS DATE),COUNT(*) FROM rent GROUP BY 1) GROUP BY period), base AS (SELECT f.*,coalesce(c.clients,0) clients,coalesce(c.orders,0) orders,coalesce(v.units,0) units,subs+rentals-refunds direct FROM fin f LEFT JOIN customer_month c USING(period) LEFT JOIN units_month v USING(period)), combined AS (SELECT CAST(period AS VARCHAR) period,'detail' kind,* EXCLUDE(period) FROM base UNION ALL SELECT 'Итого','total',SUM(subs),SUM(rentals),SUM(partners),SUM(ads),SUM(refunds),SUM(cogs),SUM(opex),SUM(net_revenue),SUM(gross_profit),SUM(operating_profit),(SELECT COUNT(DISTINCT user_id) FROM operations CROSS JOIN bounds WHERE dt BETWEEN lo AND hi),SUM(orders),SUM(units),SUM(direct) FROM base) SELECT period,kind,CAST(net_revenue AS DOUBLE) AS net_revenue,",
    "CAST(subs AS DOUBLE) AS subs,",
    "CAST(rentals AS DOUBLE) AS rentals,",
    "CAST(partners AS DOUBLE) AS partners,",
    "CAST(ads AS DOUBLE) AS ads,",
    "CAST(refunds AS DOUBLE) AS refunds,",
    "CAST(direct AS DOUBLE) AS direct,",
    "CAST(clients AS DOUBLE) AS clients,",
    "CAST(orders AS DOUBLE) AS orders,",
    "CAST(units AS DOUBLE) AS units,",
    "CAST(100*net_revenue/nullif((SELECT SUM(net_revenue) FROM fin),0) AS DOUBLE) AS \"share\",",
    "CAST(direct/nullif(clients,0) AS DOUBLE) AS per_client,",
    "CAST(direct/nullif(orders,0) AS DOUBLE) AS check_value,",
    "CAST(direct/nullif(units,0) AS DOUBLE) AS unit_price,",
    "CAST(units/nullif(clients,0) AS DOUBLE) AS units_per_client,",
    "CAST(units/nullif(orders,0) AS DOUBLE) AS depth,",
    "CAST(orders/nullif(clients,0) AS DOUBLE) AS frequency FROM combined ORDER BY kind,period"
  ],
  "grain": "Указано в README графиков",
  "dateRole": "Период признания / дата состояния по методике",
  "filters": [
    "period"
  ],
  "limitation": "Итог клиентов — DISTINCT за весь период. Условная единица: один признанный месяц доступа либо аренда. Итоги отношений предоставлены источником.",
  "fields": {
    "net_revenue": {
      "label": "Доходная часть",
      "unit": "rub",
      "additive": true,
      "normalize": true
    },
    "subs": {
      "label": "Подписки",
      "unit": "rub",
      "additive": true,
      "normalize": true
    },
    "rentals": {
      "label": "Аренда",
      "unit": "rub",
      "additive": true,
      "normalize": true
    },
    "partners": {
      "label": "Партнёры",
      "unit": "rub",
      "additive": true,
      "normalize": true
    },
    "ads": {
      "label": "Реклама",
      "unit": "rub",
      "additive": true,
      "normalize": true
    },
    "refunds": {
      "label": "Возвраты",
      "unit": "rub",
      "additive": true,
      "normalize": true
    },
    "direct": {
      "label": "Прямая выручка",
      "unit": "rub",
      "additive": true,
      "normalize": true
    },
    "clients": {
      "label": "Клиенты",
      "unit": "users"
    },
    "orders": {
      "label": "Заказы",
      "unit": "number",
      "additive": true,
      "normalize": true
    },
    "units": {
      "label": "Месячные единицы доступа и аренды",
      "unit": "number",
      "additive": true,
      "normalize": true
    },
    "share": {
      "label": "Доля дохода",
      "unit": "percent"
    },
    "per_client": {
      "label": "Выручка на клиента",
      "unit": "rub"
    },
    "check_value": {
      "label": "Средний чек",
      "unit": "rub"
    },
    "unit_price": {
      "label": "Цена единицы",
      "unit": "rub"
    },
    "units_per_client": {
      "label": "Единиц на клиента",
      "unit": "number"
    },
    "depth": {
      "label": "Глубина заказа",
      "unit": "number"
    },
    "frequency": {
      "label": "Заказов на клиента",
      "unit": "number"
    },
    "period": {
      "label": "Месяц",
      "unit": "text"
    },
    "kind": {
      "label": "Тип строки",
      "unit": "text"
    }
  }
};
