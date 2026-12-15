export default {
  "label": "homeworkRfm",
  "sources": [
    "billing_channels.parquet",
    "billing_events.parquet",
    "users.parquet",
    "viewing_daily.parquet"
  ],
  "sql": [
    "WITH bounds AS (SELECT DATE '2024-01-01' lo, DATE '2025-12-31' hi), months AS (SELECT CAST(m AS DATE) period FROM bounds, UNNEST(generate_series(lo,date_trunc('month',hi),INTERVAL 1 MONTH)) t(m)), config AS (SELECT 30.0 r_low,90.0 r_high,3.0 f_low,11.0 f_high,1500.0 m_low,5000.0 m_high),",
    "u AS (SELECT * FROM read_parquet('users.parquet') WHERE NOT is_test AND account_type='Прямой пользователь'),",
    "p AS (SELECT b.* FROM read_parquet('billing_events.parquet') b JOIN u USING(user_id) WHERE NOT b.is_test AND b.event_status='Успешно' AND b.event_date BETWEEN DATE '2024-01-01' AND DATE '2025-12-31'),",
    "pm AS (SELECT user_id,CAST(date_trunc('month',event_date) AS DATE) period,SUM(charged_amount) money,COUNT(*) orders,SUM(store_commission+charged_amount*bc.acquiring_fee_rate) fees FROM p JOIN read_parquet('billing_channels.parquet') bc USING(billing_channel_id) GROUP BY 1,2),",
    "fm AS (SELECT DISTINCT user_id,event_date,CAST(date_trunc('month',service_period_start) AS DATE) period FROM p),",
    "vm AS (SELECT user_id,CAST(date_trunc('month',view_date) AS DATE) period,MAX(view_date) last_view FROM read_parquet('viewing_daily.parquet') v JOIN u USING(user_id) GROUP BY 1,2),",
    "dates AS (SELECT last_day(period) state FROM months UNION SELECT DATE '2025-12-31'),",
    "base AS (SELECT u.user_id,d.state FROM u CROSS JOIN dates d WHERE u.registration_date<=d.state),",
    "mp AS (SELECT b.user_id,b.state,coalesce(SUM(p.money),0) money,coalesce(SUM(p.orders),0) orders,coalesce(SUM(p.fees),0) fees,coalesce(SUM(p.money) FILTER(WHERE p.period=date_trunc('month',b.state)),0) monthly FROM base b LEFT JOIN pm p ON b.user_id=p.user_id AND p.period<=b.state GROUP BY 1,2),",
    "fp AS (SELECT b.user_id,b.state,COUNT(DISTINCT f.period) frequency FROM base b LEFT JOIN fm f ON b.user_id=f.user_id AND f.period<=b.state AND f.event_date<=b.state GROUP BY 1,2),",
    "vp AS (SELECT b.user_id,b.state,MAX(v.last_view) last_view FROM base b LEFT JOIN vm v ON b.user_id=v.user_id AND v.period<=b.state GROUP BY 1,2),",
    "scored AS (SELECT b.*,f.frequency,v.last_view,CASE WHEN last_view IS NULL OR date_diff('day',last_view,b.state)>r_high THEN 1 WHEN date_diff('day',last_view,b.state)>r_low THEN 2 ELSE 3 END r,CASE WHEN frequency>f_high THEN 3 WHEN frequency>f_low THEN 2 ELSE 1 END f,CASE WHEN money>=m_high THEN 3 WHEN money>=m_low THEN 2 ELSE 1 END m FROM mp b JOIN fp f USING(user_id,state) JOIN vp v USING(user_id,state) CROSS JOIN config),",
    "states AS (SELECT *,CAST(r AS VARCHAR)||CAST(f AS VARCHAR)||CAST(m AS VARCHAR) code,CASE WHEN r>=2 AND f=3 THEN 'Лучшие' WHEN r=3 AND f<=2 THEN 'Новые' WHEN r=2 AND f<=2 THEN 'Нормальные' WHEN r=1 AND f>=2 THEN 'Спящие' ELSE 'Потерянные' END \"macro\" FROM scored),",
    "snap AS (SELECT * FROM states WHERE state=DATE '2025-12-31' AND orders>0),",
    "snapshot_rows AS (SELECT \"macro\" \"name\",'macro:'||\"macro\" node,NULL::VARCHAR parent,SUM(money) revenue,SUM(money-fees) profit,CAST(COUNT(*) AS DOUBLE) clients,SUM(orders) orders FROM snap GROUP BY \"macro\" UNION ALL SELECT \"macro\"||' · R'||substring(code,1,1)||'F'||substring(code,2,1)||'M'||substring(code,3,1),'code:'||code,'macro:'||\"macro\",SUM(money),SUM(money-fees),CAST(COUNT(*) AS DOUBLE),SUM(orders) FROM snap GROUP BY \"macro\",code UNION ALL SELECT user_id,'user:'||user_id,'code:'||code,money,money-fees,1,orders FROM snap),",
    "trans AS (SELECT coalesce(s.\"macro\",'Ещё не зарегистрирован') \"source\",t.\"macro\" \"target\",COUNT(*) amount FROM states t CROSS JOIN bounds b LEFT JOIN states s ON s.user_id=t.user_id AND s.state=last_day(b.lo) WHERE t.state=b.hi GROUP BY 1,2),",
    "dyn AS (SELECT CAST(date_trunc('month',state) AS VARCHAR) period,\"macro\" \"name\",COUNT(*) amount,SUM(monthly) revenue FROM states CROSS JOIN bounds WHERE state BETWEEN last_day(lo) AND hi GROUP BY 1,2),",
    "\"mode\" AS (SELECT 'all' \"mode\",CAST(? AS VARCHAR) macro_filter),",
    "output AS (",
    "SELECT 'all' kind,\"name\",node,parent,NULL::VARCHAR period,NULL::VARCHAR \"source\",NULL::VARCHAR \"target\",clients amount,revenue,profit,clients,orders,CAST(NULL AS DOUBLE) \"share\",CAST(NULL AS DOUBLE) user_share FROM snapshot_rows",
    "UNION ALL SELECT 'count',\"name\",NULL,NULL,period,NULL,NULL,amount,revenue,NULL,amount,NULL,NULL,NULL FROM dyn",
    "UNION ALL SELECT 'payments',\"name\",NULL,NULL,period,NULL,NULL,amount,revenue,NULL,amount,NULL,NULL,NULL FROM dyn",
    "UNION ALL SELECT 'transitions',\"source\"||' → '||\"target\",NULL,NULL,NULL,\"source\",\"target\",amount,NULL,NULL,amount,NULL,100.0*amount/SUM(amount) OVER(PARTITION BY \"source\"),NULL FROM trans",
    "UNION ALL SELECT 'config','Пороги',NULL,NULL,NULL,NULL,NULL,0,NULL,NULL,NULL,NULL,NULL,NULL",
    ")",
    "SELECT o.kind,o.\"name\",o.node,o.parent,o.period,o.\"source\",o.\"target\",CAST(amount AS DOUBLE) AS amount,",
    "CAST(revenue AS DOUBLE) AS revenue,",
    "CAST(profit AS DOUBLE) AS profit,",
    "CAST(clients AS DOUBLE) AS clients,",
    "CAST(orders AS DOUBLE) AS orders,",
    "CAST(CASE WHEN o.kind='all' THEN 100*revenue/nullif((SELECT SUM(money) FROM snap),0) ELSE \"share\" END AS DOUBLE) AS \"share\",",
    "CAST(CASE WHEN o.kind='all' THEN 100*clients/nullif((SELECT COUNT(*) FROM snap),0) END AS DOUBLE) AS user_share,",
    "CAST(100*profit/nullif(revenue,0) AS DOUBLE) AS margin,",
    "CAST(revenue/nullif(orders,0) AS DOUBLE) AS check_value,",
    "CAST(r_low AS DOUBLE) AS r_low,",
    "CAST(r_high AS DOUBLE) AS r_high,",
    "CAST(f_low AS DOUBLE) AS f_low,",
    "CAST(f_high AS DOUBLE) AS f_high,",
    "CAST(m_low AS DOUBLE) AS m_low,",
    "CAST(m_high AS DOUBLE) AS m_high FROM output o CROSS JOIN config CROSS JOIN \"mode\" WHERE o.kind=\"mode\".\"mode\" AND (\"mode\".macro_filter='all' OR o.kind<>'all' OR o.node IN (SELECT node FROM snapshot_rows WHERE node='macro:'||macro_filter OR parent='macro:'||macro_filter OR parent IN (SELECT node FROM snapshot_rows WHERE parent='macro:'||macro_filter))) ORDER BY period,\"name\""
  ],
  "grain": "Указано в README графиков",
  "dateRole": "Период признания / дата состояния по методике",
  "filters": [],
  "limitation": "Фиксированная методика RFM v2025: R 30/90 дней, F 3/11 месяцев, M 1500/5000 ₽. Изменяемый общий конфиг и отдельные индикаторы порогов не реализованы. Snapshot фиксирован 31.12.2025; F=число месяцев начала оплаченного периода. Динамика включает всех зарегистрированных прямых пользователей, snapshot — только плательщиков.",
  "fields": {
    "kind": {
      "label": "Вид",
      "unit": "text"
    },
    "name": {
      "label": "Макрогруппа / RFM / пользователь",
      "unit": "text"
    },
    "node": {
      "label": "Узел",
      "unit": "text"
    },
    "parent": {
      "label": "Родитель",
      "unit": "text"
    },
    "period": {
      "label": "Месяц",
      "unit": "month"
    },
    "source": {
      "label": "Начальная группа",
      "unit": "text"
    },
    "target": {
      "label": "Конечная группа",
      "unit": "text"
    },
    "amount": {
      "label": "Клиенты",
      "unit": "users",
      "additive": true,
      "normalize": true
    },
    "revenue": {
      "label": "Платежи",
      "unit": "rub",
      "additive": true,
      "normalize": true
    },
    "profit": {
      "label": "Прибыль после платёжных комиссий",
      "unit": "rub",
      "additive": true,
      "normalize": true
    },
    "clients": {
      "label": "Пользователи",
      "unit": "users",
      "additive": true,
      "normalize": true
    },
    "orders": {
      "label": "Операции",
      "unit": "number",
      "additive": true,
      "normalize": true
    },
    "share": {
      "label": "Доля платежей / потока",
      "unit": "percent"
    },
    "user_share": {
      "label": "Доля базы",
      "unit": "percent"
    },
    "margin": {
      "label": "Маржа после комиссий",
      "unit": "percent"
    },
    "check_value": {
      "label": "Средний платёж",
      "unit": "rub"
    },
    "r_low": {
      "label": "Граница R: 30 дней",
      "unit": "number"
    },
    "r_high": {
      "label": "Граница R: 90 дней",
      "unit": "number"
    },
    "f_low": {
      "label": "Граница F: 3 месяца",
      "unit": "number"
    },
    "f_high": {
      "label": "Граница F: 11 месяцев",
      "unit": "number"
    },
    "m_low": {
      "label": "Граница M: 1500 ₽",
      "unit": "rub"
    },
    "m_high": {
      "label": "Граница M: 5000 ₽",
      "unit": "rub"
    }
  },
  "localFilters": [
    {
      "id": "macro",
      "label": "Макрогруппа",
      "options": [
        {
          "value": "all",
          "label": "Все"
        },
        {
          "value": "Лучшие",
          "label": "Лучшие"
        },
        {
          "value": "Новые",
          "label": "Новые"
        },
        {
          "value": "Нормальные",
          "label": "Нормальные"
        },
        {
          "value": "Спящие",
          "label": "Спящие"
        },
        {
          "value": "Потерянные",
          "label": "Потерянные"
        }
      ]
    }
  ]
};
