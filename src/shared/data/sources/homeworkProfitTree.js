export default {
  "label": "homeworkProfitTree",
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
    "fin AS (SELECT *,subs+rentals+partners+ads-refunds net_revenue,subs+rentals+partners+ads-refunds-cogs gross_profit,subs+rentals+partners+ads-refunds-cogs-opex operating_profit FROM financial), sums AS (SELECT SUM(operating_profit) op,SUM(gross_profit) gp,SUM(opex) ox,SUM(net_revenue) net,SUM(cogs) cg,SUM(subs+rentals+partners+ads) income,SUM(refunds) rf,SUM(subs) ss,SUM(rentals) rr,SUM(partners) pp,SUM(ads) aa FROM fin), counts AS (SELECT (SELECT SUM(pool_amount) FROM read_parquet('cost_pools.parquet') CROSS JOIN bounds WHERE period BETWEEN lo AND hi AND cost_category='Амортизация контента') cost_amort,(SELECT SUM(pool_amount) FROM read_parquet('cost_pools.parquet') CROSS JOIN bounds WHERE period BETWEEN lo AND hi AND cost_category='Доля правообладателей аренды') cost_rent_share,(SELECT SUM(pool_amount) FROM read_parquet('cost_pools.parquet') CROSS JOIN bounds WHERE period BETWEEN lo AND hi AND cost_category='Доставка видео и CDN') cost_cdn,(SELECT SUM(pool_amount) FROM read_parquet('cost_pools.parquet') CROSS JOIN bounds WHERE period BETWEEN lo AND hi AND cost_category='Комиссии магазинов приложений') cost_store,(SELECT SUM(pool_amount) FROM read_parquet('cost_pools.parquet') CROSS JOIN bounds WHERE period BETWEEN lo AND hi AND cost_category='Эквайринг') cost_acquiring,(SELECT SUM(pool_amount) FROM read_parquet('cost_pools.parquet') CROSS JOIN bounds WHERE period BETWEEN lo AND hi AND cost_category='Поддержка пользователей') cost_support,(SELECT SUM(pool_amount) FROM read_parquet('cost_pools.parquet') CROSS JOIN bounds WHERE period BETWEEN lo AND hi AND cost_category='Маркетинг и привлечение') cost_marketing,(SELECT SUM(pool_amount) FROM read_parquet('cost_pools.parquet') CROSS JOIN bounds WHERE period BETWEEN lo AND hi AND cost_category='Разработка продукта') cost_development,(SELECT SUM(pool_amount) FROM read_parquet('cost_pools.parquet') CROSS JOIN bounds WHERE period BETWEEN lo AND hi AND cost_category='Управление компанией') cost_admin,",
    "(SELECT SUM(impressions) FROM read_parquet('ad_revenue.parquet') CROSS JOIN bounds WHERE period BETWEEN lo AND hi) an,",
    "(SELECT SUM(billed_subscribers) FROM read_parquet('partner_settlements.parquet') CROSS JOIN bounds WHERE period BETWEEN lo AND hi) pn,",
    "(SELECT COUNT(*) FROM refund CROSS JOIN bounds WHERE refund_date BETWEEN lo AND hi) rcount,",
    "(SELECT COUNT(*) FROM rent CROSS JOIN bounds WHERE rental_datetime BETWEEN lo AND hi+INTERVAL 1 DAY-INTERVAL 1 MICROSECOND) rc,",
    "(SELECT COUNT(*) FROM (SELECT DISTINCT user_id,date_trunc('month',rental_datetime) FROM rent CROSS JOIN bounds WHERE CAST(rental_datetime AS DATE) BETWEEN lo AND hi)) rn,",
    "(SELECT SUM(revenue) FROM recognized CROSS JOIN bounds WHERE plan_id='PL1' AND period BETWEEN lo AND hi) s1, (SELECT COUNT(*) FROM (SELECT DISTINCT m.period,p.user_id FROM months m JOIN paid p ON p.service_period_start<=last_day(m.period) AND p.service_period_end>=last_day(m.period) WHERE p.plan_id='PL1')) n1,",
    "(SELECT SUM(revenue) FROM recognized CROSS JOIN bounds WHERE plan_id='PL2' AND period BETWEEN lo AND hi) s2, (SELECT COUNT(*) FROM (SELECT DISTINCT m.period,p.user_id FROM months m JOIN paid p ON p.service_period_start<=last_day(m.period) AND p.service_period_end>=last_day(m.period) WHERE p.plan_id='PL2')) n2) SELECT v.* FROM sums CROSS JOIN counts CROSS JOIN LATERAL (VALUES ('profit',NULL,'Операционная прибыль',CAST(op AS DOUBLE),'rub','-',0),('gross','profit','Валовая прибыль',CAST(gp AS DOUBLE),'rub','-',0),('opex','profit','Операционные расходы',CAST(ox AS DOUBLE),'rub','+',1),('net','gross','Чистая выручка',CAST(net AS DOUBLE),'rub','-',0),('cogs','gross','Себестоимость',CAST(cg AS DOUBLE),'rub','+',1),('income','net','Все доходы',CAST(income AS DOUBLE),'rub','+',0),('refund','net','Возвраты',CAST(rf AS DOUBLE),'rub','*',1),('subs','income','Прямые подписки',CAST(ss AS DOUBLE),'rub','+',0),('rent','income','Аренда',CAST(rr AS DOUBLE),'rub','*',1),('partner','income','Партнёры',CAST(pp AS DOUBLE),'rub','*',2),('ad','income','Реклама',CAST(aa AS DOUBLE),'rub','*',3),('pl1','subs','Выручка PL1',CAST(s1 AS DOUBLE),'rub','*',0),('pl1n','pl1','Подписчико-месяцы',CAST(n1 AS DOUBLE),'users',NULL,0),('pl1a','pl1','ARPU',CAST(s1/nullif(n1,0) AS DOUBLE),'rubPerUser',NULL,1),('pl2','subs','Выручка PL2',CAST(s2 AS DOUBLE),'rub','*',1),('pl2n','pl2','Подписчико-месяцы',CAST(n2 AS DOUBLE),'users',NULL,0),('pl2a','pl2','ARPU',CAST(s2/nullif(n2,0) AS DOUBLE),'rubPerUser',NULL,1),('rn','rent','Покупательские месяцы',CAST(rn AS DOUBLE),'users',NULL,0),('freq','rent','Частота аренды',CAST(rc/nullif(rn,0) AS DOUBLE),'number',NULL,1),('avg','rent','Средний чек аренды',CAST(rr/nullif(rc,0) AS DOUBLE),'rub',NULL,2),('pn','partner','Абоненто-месяцы',CAST(pn AS DOUBLE),'users',NULL,0),('pr','partner','Средняя ставка',CAST(pp/nullif(pn,0) AS DOUBLE),'rubPerUser',NULL,1),('an','ad','Тысячи показов',CAST(an/1000 AS DOUBLE),'number',NULL,0),('ap','ad','eCPM',CAST(aa/nullif(an,0)*1000 AS DOUBLE),'rub',NULL,1),('rcount','refund','Количество возвратов',CAST(rcount AS DOUBLE),'number',NULL,0),('rav','refund','Средний возврат',CAST(rf/nullif(rcount,0) AS DOUBLE),'rub',NULL,1),('amort','cogs','Амортизация контента',CAST(cost_amort AS DOUBLE),'rub',NULL,0),('rent_share','cogs','Доля правообладателей аренды',CAST(cost_rent_share AS DOUBLE),'rub',NULL,1),('cdn','cogs','Доставка видео и CDN',CAST(cost_cdn AS DOUBLE),'rub',NULL,2),('store','cogs','Комиссии магазинов приложений',CAST(cost_store AS DOUBLE),'rub',NULL,3),('acquiring','cogs','Эквайринг',CAST(cost_acquiring AS DOUBLE),'rub',NULL,4),('support','opex','Поддержка пользователей',CAST(cost_support AS DOUBLE),'rub',NULL,0),('marketing','opex','Маркетинг и привлечение',CAST(cost_marketing AS DOUBLE),'rub',NULL,1),('development','opex','Разработка продукта',CAST(cost_development AS DOUBLE),'rub',NULL,2),('admin','opex','Управление компанией',CAST(cost_admin AS DOUBLE),'rub',NULL,3)) v(node,parent,label,value,unit,operator,node_order)"
  ],
  "grain": "Указано в README графиков",
  "dateRole": "Период признания / дата состояния по методике",
  "filters": [
    "period"
  ],
  "limitation": "Полная формула прибыли; доходная декомпозиция, возвраты положительны внутри вычитаемой ветви. Расходы из пулов затрат.",
  "fields": {
    "node": {
      "label": "Узел",
      "unit": "text"
    },
    "parent": {
      "label": "Родитель",
      "unit": "text"
    },
    "label": {
      "label": "Показатель",
      "unit": "text"
    },
    "value": {
      "label": "Значение",
      "unit": "number"
    },
    "unit": {
      "label": "Единица",
      "unit": "text"
    },
    "operator": {
      "label": "Связь",
      "unit": "text"
    },
    "node_order": {
      "label": "Порядок",
      "unit": "number"
    }
  }
};
