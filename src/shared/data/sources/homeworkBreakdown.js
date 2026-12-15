export default {
  "label": "homeworkBreakdown",
  "sources": [
    "ad_revenue.parquet",
    "billing_channels.parquet",
    "billing_events.parquet",
    "cost_allocations.parquet",
    "cost_pools.parquet",
    "partner_settlements.parquet",
    "plans.parquet",
    "refunds.parquet",
    "rentals.parquet",
    "subscriptions.parquet",
    "users.parquet",
    "viewing_daily.parquet"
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
    "fin AS (SELECT *,subs+rentals+partners+ads-refunds net_revenue,subs+rentals+partners+ads-refunds-cogs gross_profit,subs+rentals+partners+ads-refunds-cogs-opex operating_profit FROM financial), rev_user AS (SELECT user_id,plan_id,billing_channel_id,period,SUM(revenue) revenue FROM direct_revenue CROSS JOIN bounds WHERE period BETWEEN lo AND hi GROUP BY ALL), direct_user AS (SELECT user_id,plan_id,billing_channel_id,CAST(date_trunc('month',dt) AS DATE) period,SUM(direct_cost) \"cost\",COUNT(*) orders FROM operations CROSS JOIN bounds WHERE dt BETWEEN lo AND hi GROUP BY 1,2,3,4),",
    "watch AS (SELECT v.user_id,v.plan_id,coalesce(s.billing_channel_id,r.billing_channel_id,'none') billing_channel_id,CAST(date_trunc('month',v.view_date) AS DATE) period,SUM(v.hours_watched) watched_hours FROM read_parquet('viewing_daily.parquet') v JOIN users_clean u USING(user_id) LEFT JOIN read_parquet('subscriptions.parquet') s USING(subscription_id) LEFT JOIN read_parquet('rentals.parquet') r USING(rental_id) CROSS JOIN bounds WHERE v.view_date BETWEEN lo AND hi AND v.plan_id IN ('PL1','PL2','PL4') GROUP BY 1,2,3,4),",
    "allocation AS (SELECT p.period,a.plan_id,SUM(a.allocated_amount) amount FROM read_parquet('cost_allocations.parquet') a JOIN read_parquet('cost_pools.parquet') p USING(pool_id) WHERE p.cost_category IN ('Амортизация контента','Доставка видео и CDN') AND a.plan_id IN ('PL1','PL2','PL4') GROUP BY 1,2), allocated_user AS (SELECT w.*,a.amount*w.watched_hours/nullif(SUM(w.watched_hours) OVER(PARTITION BY w.plan_id,w.period),0) \"cost\" FROM watch w JOIN allocation a USING(period,plan_id)),",
    "keys AS (SELECT user_id,plan_id,billing_channel_id,period FROM rev_user UNION SELECT user_id,plan_id,billing_channel_id,period FROM direct_user UNION SELECT user_id,plan_id,billing_channel_id,period FROM allocated_user), econ AS (SELECT k.*,coalesce(r.revenue,0) revenue,coalesce(r.revenue,0)-coalesce(d.\"cost\",0)-coalesce(a.\"cost\",0) profit,coalesce(d.orders,0) orders FROM keys k LEFT JOIN rev_user r USING(user_id,plan_id,billing_channel_id,period) LEFT JOIN direct_user d USING(user_id,plan_id,billing_channel_id,period) LEFT JOIN allocated_user a USING(user_id,plan_id,billing_channel_id,period)), dims AS (SELECT e.*,u.region,p.plan_type,p.plan_name,coalesce(b.channel_name,'Без канала оплаты') channel_name FROM econ e JOIN users_clean u USING(user_id) JOIN read_parquet('plans.parquet') p USING(plan_id) LEFT JOIN read_parquet('billing_channels.parquet') b USING(billing_channel_id)), selection AS (SELECT CAST(? AS VARCHAR) slice), grouped AS (SELECT CASE slice WHEN 'clients' THEN user_id WHEN 'type' THEN plan_type WHEN 'plan' THEN plan_name WHEN 'channel' THEN channel_name ELSE region END \"name\",SUM(revenue) revenue,SUM(profit) profit,COUNT(DISTINCT user_id) clients,SUM(orders) orders FROM dims CROSS JOIN selection GROUP BY 1), combined AS (SELECT *, 'detail' kind FROM grouped UNION ALL SELECT 'Итого',SUM(revenue),SUM(profit),COUNT(DISTINCT user_id),SUM(orders),'total' FROM dims) SELECT \"name\",kind,CAST(revenue AS DOUBLE) AS revenue,",
    "CAST(profit AS DOUBLE) AS profit,",
    "CAST(clients AS DOUBLE) AS clients,",
    "CAST(orders AS DOUBLE) AS orders,",
    "CAST(100*profit/nullif(revenue,0) AS DOUBLE) AS margin,",
    "CAST(100*revenue/nullif((SELECT SUM(revenue) FROM dims),0) AS DOUBLE) AS \"share\",",
    "CAST(revenue/nullif(orders,0) AS DOUBLE) AS check_value,",
    "CAST(orders/nullif(clients,0) AS DOUBLE) AS frequency FROM combined ORDER BY kind,revenue DESC"
  ],
  "grain": "Указано в README графиков",
  "dateRole": "Период признания / дата состояния по методике",
  "filters": [
    "period"
  ],
  "limitation": "PL1, PL2, PL4; контент и CDN распределены по часам тарифа/месяца. Это модельное распределение, не причинная прибыль. PL3 и реклама исключены. Полный клиентский срез (54012 строк) не добавлен: контракт ограничивает таблицу 50000 строк. Остальные срезы и общий итог сохраняют все исходные суммы.",
  "fields": {
    "name": {
      "label": "Объект",
      "unit": "text"
    },
    "kind": {
      "label": "Тип",
      "unit": "text"
    },
    "revenue": {
      "label": "Выручка",
      "unit": "rub",
      "additive": true,
      "normalize": true
    },
    "profit": {
      "label": "Валовая прибыль",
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
    "margin": {
      "label": "Маржинальность",
      "unit": "percent",
      "ratio": {
        "numerator": "profit",
        "denominator": "revenue",
        "scale": 100
      }
    },
    "share": {
      "label": "Доля выручки",
      "unit": "percent"
    },
    "check_value": {
      "label": "Средний чек",
      "unit": "rub",
      "ratio": {
        "numerator": "revenue",
        "denominator": "orders",
        "scale": 1
      }
    },
    "frequency": {
      "label": "Заказов на клиента",
      "unit": "number"
    }
  },
  "localFilters": [
    {
      "id": "slice",
      "label": "Срез",
      "options": [
        {
          "value": "all",
          "label": "Регионы"
        },
        {
          "value": "type",
          "label": "Группы услуг"
        },
        {
          "value": "plan",
          "label": "Тарифы и услуги"
        },
        {
          "value": "channel",
          "label": "Каналы оплаты"
        }
      ]
    }
  ]
};
