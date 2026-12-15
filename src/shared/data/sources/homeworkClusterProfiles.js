export default {
  "label": "homeworkClusterProfiles",
  "sources": [
    "ad_revenue.parquet",
    "billing_channels.parquet",
    "billing_events.parquet",
    "content_titles.parquet",
    "cost_allocations.parquet",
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
    "fin AS (SELECT *,subs+rentals+partners+ads-refunds net_revenue,subs+rentals+partners+ads-refunds-cogs gross_profit,subs+rentals+partners+ads-refunds-cogs-opex operating_profit FROM financial), purchases AS (SELECT p.user_id,p.event_date dt,p.plan_id category,CAST(p.charged_amount AS DOUBLE) amount FROM paid p UNION ALL SELECT r.user_id,CAST(r.rental_datetime AS DATE),t.genre,CAST(r.price AS DOUBLE) FROM rent r JOIN read_parquet('content_titles.parquet') t USING(title_id)), dates AS (SELECT hi state FROM bounds), eligible AS (SELECT u.user_id,u.region,d.state FROM users_clean u CROSS JOIN dates d WHERE u.registration_date<=d.state AND EXISTS (SELECT 1 FROM purchases p WHERE p.user_id=u.user_id AND p.dt<=d.state)), features AS (SELECT e.user_id,e.region,e.state,COUNT(p.dt) orders,coalesce(SUM(p.amount),0) spend,date_diff('day',MAX(p.dt),e.state) recency,AVG(p.amount) avg_check,COUNT(DISTINCT p.category) categories,SUM(CASE WHEN p.category='PL1' THEN p.amount ELSE 0 END)/nullif(SUM(p.amount),0) share0,SUM(CASE WHEN p.category='PL2' THEN p.amount ELSE 0 END)/nullif(SUM(p.amount),0) share1,SUM(CASE WHEN p.category='Боевик' THEN p.amount ELSE 0 END)/nullif(SUM(p.amount),0) share2,SUM(CASE WHEN p.category='Драма' THEN p.amount ELSE 0 END)/nullif(SUM(p.amount),0) share3,SUM(CASE WHEN p.category='Комедия' THEN p.amount ELSE 0 END)/nullif(SUM(p.amount),0) share4,SUM(CASE WHEN p.category='Мультфильм' THEN p.amount ELSE 0 END)/nullif(SUM(p.amount),0) share5,SUM(CASE WHEN p.category='Триллер' THEN p.amount ELSE 0 END)/nullif(SUM(p.amount),0) share6,SUM(CASE WHEN p.category='Фантастика' THEN p.amount ELSE 0 END)/nullif(SUM(p.amount),0) share7 FROM eligible e LEFT JOIN purchases p ON e.user_id=p.user_id AND p.dt BETWEEN date_trunc('month',e.state)-INTERVAL 11 MONTH AND e.state GROUP BY 1,2,3), nearest AS (SELECT f.user_id,f.state,d.\"cluster\" FROM features f CROSS JOIN LATERAL (VALUES (1, pow(((recency-105.83426097711812)/108.3001190110393)*1.0-(-0.6237567623388537),2)+pow(((orders-4.961371961371961)/4.059852821219041)*1.0-(1.2796186196361334),2)+pow(((avg_check-443.84357060912754)/676.0634470922939)*1.0-(-0.16777939291369162),2)+pow(((categories-1.2092669235526379)/0.4618778878223832)*1.0-(-0.45307846309610744),2)+pow(((share0-0.27886536883203217)/0.4345520974965041)*0.35355339059327373-(0.052123022545866426),2)+pow(((share1-0.5091052713680315)/0.48672370022993294)*0.35355339059327373-(0.10748095944929756),2)+pow(((share2-0.04291627519006012)/0.1846297353946306)*0.35355339059327373-(-0.08218174917841656),2)+pow(((share3-0.034127657057890705)/0.16569432906133377)*0.35355339059327373-(-0.07282053003368205),2)+pow(((share4-0.03911715622438592)/0.17629479629632777)*0.35355339059327373-(-0.078448164688041),2)+pow(((share5-0.032456807625614995)/0.16142237681474306)*0.35355339059327373-(-0.07108812675357501),2)+pow(((share6-0.032070232024866835)/0.16029486439101615)*0.35355339059327373-(-0.07073551178686552),2)+pow(((share7-0.03134123167711613)/0.15948268678748817)*0.35355339059327373-(-0.06947963410962041),2)),(2, pow(((recency-105.83426097711812)/108.3001190110393)*1.0-(1.3844541821391025),2)+pow(((orders-4.961371961371961)/4.059852821219041)*1.0-(-0.6161526338302324),2)+pow(((avg_check-443.84357060912754)/676.0634470922939)*1.0-(-0.21566036072985567),2)+pow(((categories-1.2092669235526379)/0.4618778878223832)*1.0-(-0.4530784630961002),2)+pow(((share0-0.27886536883203217)/0.4345520974965041)*0.35355339059327373-(0.023323750306655833),2)+pow(((share1-0.5091052713680315)/0.48672370022993294)*0.35355339059327373-(-0.08073450102332046),2)+pow(((share2-0.04291627519006012)/0.1846297353946306)*0.35355339059327373-(0.06712293663899069),2)+pow(((share3-0.034127657057890705)/0.16569432906133377)*0.35355339059327373-(0.07179396895845987),2)+pow(((share4-0.03911715622438592)/0.17629479629632777)*0.35355339059327373-(-0.03150123170230104),2)+pow(((share5-0.032456807625614995)/0.16142237681474306)*0.35355339059327373-(0.033523948389516625),2)+pow(((share6-0.032070232024866835)/0.16029486439101615)*0.35355339059327373-(0.0475206462129616),2)+pow(((share7-0.03134123167711613)/0.15948268678748817)*0.35355339059327373-(-0.016328172586550053),2)),(3, pow(((recency-105.83426097711812)/108.3001190110393)*1.0-(-0.5780934950225618),2)+pow(((orders-4.961371961371961)/4.059852821219041)*1.0-(-0.6167999604131903),2)+pow(((avg_check-443.84357060912754)/676.0634470922939)*1.0-(-0.19340786648376257),2)+pow(((categories-1.2092669235526379)/0.4618778878223832)*1.0-(-0.4530784630960834),2)+pow(((share0-0.27886536883203217)/0.4345520974965041)*0.35355339059327373-(-0.012094525796245337),2)+pow(((share1-0.5091052713680315)/0.48672370022993294)*0.35355339059327373-(-0.0264972859825988),2)+pow(((share2-0.04291627519006012)/0.1846297353946306)*0.35355339059327373-(-0.006785994684006298),2)+pow(((share3-0.034127657057890705)/0.16569432906133377)*0.35355339059327373-(-0.016254737386885727),2)+pow(((share4-0.03911715622438592)/0.17629479629632777)*0.35355339059327373-(0.06909128754211635),2)+pow(((share5-0.032456807625614995)/0.16142237681474306)*0.35355339059327373-(0.011711451050001926),2)+pow(((share6-0.032070232024866835)/0.16029486439101615)*0.35355339059327373-(-0.002230806983128035),2)+pow(((share7-0.03134123167711613)/0.15948268678748817)*0.35355339059327373-(0.05257896756692634),2)),(4, pow(((recency-105.83426097711812)/108.3001190110393)*1.0-(0.6276614613728998),2)+pow(((orders-4.961371961371961)/4.059852821219041)*1.0-(-0.97574275123168),2)+pow(((avg_check-443.84357060912754)/676.0634470922939)*1.0-(5.24530122822444),2)+pow(((categories-1.2092669235526379)/0.4618778878223832)*1.0-(-0.45307846309609767),2)+pow(((share0-0.27886536883203217)/0.4345520974965041)*0.35355339059327373-(-0.2268860218087002),2)+pow(((share1-0.5091052713680315)/0.48672370022993294)*0.35355339059327373-(0.35658320244156655),2)+pow(((share2-0.04291627519006012)/0.1846297353946306)*0.35355339059327373-(-0.08218174917842123),2)+pow(((share3-0.034127657057890705)/0.16569432906133377)*0.35355339059327373-(-0.07282053003368225),2)+pow(((share4-0.03911715622438592)/0.17629479629632777)*0.35355339059327373-(-0.07844816468803845),2)+pow(((share5-0.032456807625614995)/0.16142237681474306)*0.35355339059327373-(-0.07108812675357554),2)+pow(((share6-0.032070232024866835)/0.16029486439101615)*0.35355339059327373-(-0.07073551178686534),2)+pow(((share7-0.03134123167711613)/0.15948268678748817)*0.35355339059327373-(-0.06947963410961971),2)),(5, pow(((recency-105.83426097711812)/108.3001190110393)*1.0-(0.039145006593958795),2)+pow(((orders-4.961371961371961)/4.059852821219041)*1.0-(-0.3512759530376505),2)+pow(((avg_check-443.84357060912754)/676.0634470922939)*1.0-(-0.06922204744154686),2)+pow(((categories-1.2092669235526379)/0.4618778878223832)*1.0-(1.9266327113833106),2)+pow(((share0-0.27886536883203217)/0.4345520974965041)*0.35355339059327373-(-0.08746396448695391),2)+pow(((share1-0.5091052713680315)/0.48672370022993294)*0.35355339059327373-(-0.12432308015728079),2)+pow(((share2-0.04291627519006012)/0.1846297353946306)*0.35355339059327373-(0.10237590521388985),2)+pow(((share3-0.034127657057890705)/0.16569432906133377)*0.35355339059327373-(0.08848751404385483),2)+pow(((share4-0.03911715622438592)/0.17629479629632777)*0.35355339059327373-(0.1067379186177145),2)+pow(((share5-0.032456807625614995)/0.16142237681474306)*0.35355339059327373-(0.09562096521491274),2)+pow(((share6-0.032070232024866835)/0.16029486439101615)*0.35355339059327373-(0.10087292544790888),2)+pow(((share7-0.03134123167711613)/0.15948268678748817)*0.35355339059327373-(0.0911259306593304),2)),(6, pow(((recency-105.83426097711812)/108.3001190110393)*1.0-(-0.7069817515236931),2)+pow(((orders-4.961371961371961)/4.059852821219041)*1.0-(1.5029109894324),2)+pow(((avg_check-443.84357060912754)/676.0634470922939)*1.0-(-0.18795328685598112),2)+pow(((categories-1.2092669235526379)/0.4618778878223832)*1.0-(2.0259380014116766),2)+pow(((share0-0.27886536883203217)/0.4345520974965041)*0.35355339059327373-(0.033129162988973684),2)+pow(((share1-0.5091052713680315)/0.48672370022993294)*0.35355339059327373-(0.0660843010919315),2)+pow(((share2-0.04291627519006012)/0.1846297353946306)*0.35355339059327373-(-0.053189599095128826),2)+pow(((share3-0.034127657057890705)/0.16569432906133377)*0.35355339059327373-(-0.04427399991997802),2)+pow(((share4-0.03911715622438592)/0.17629479629632777)*0.35355339059327373-(-0.04806528731936196),2)+pow(((share5-0.032456807625614995)/0.16142237681474306)*0.35355339059327373-(-0.04464517544366993),2)+pow(((share6-0.032070232024866835)/0.16029486439101615)*0.35355339059327373-(-0.0439048487345766),2)+pow(((share7-0.03134123167711613)/0.15948268678748817)*0.35355339059327373-(-0.0419274247995726),2))) d(\"cluster\",distance) WHERE f.orders>0 QUALIFY row_number() OVER(PARTITION BY f.user_id,f.state ORDER BY d.distance,d.\"cluster\")=1), classified AS (SELECT f.*,coalesce(n.\"cluster\",0) \"cluster\",'К'||CAST(coalesce(n.\"cluster\",0) AS VARCHAR)||CASE WHEN coalesce(n.\"cluster\",0)=0 THEN ' — без покупок за 12 месяцев' ELSE ' — группа модели 2024' END cluster_name FROM features f LEFT JOIN nearest n USING(user_id,state)), user_rev AS (SELECT user_id,plan_id,period,SUM(revenue) revenue FROM direct_revenue GROUP BY 1,2,3), plan_cost AS (SELECT c.period,a.plan_id,SUM(a.allocated_amount) \"cost\" FROM read_parquet('cost_allocations.parquet') a JOIN read_parquet('cost_pools.parquet') c USING(pool_id) WHERE a.plan_id IN ('PL1','PL2','PL4') AND a.allocation_status<>'Неиспользованная мощность' GROUP BY 1,2), user_econ AS (SELECT r.*,r.revenue-coalesce(c.\"cost\",0)*r.revenue/nullif(SUM(r.revenue) OVER(PARTITION BY r.plan_id,r.period),0) profit FROM user_rev r LEFT JOIN plan_cost c USING(plan_id,period)), state_money AS (SELECT c.user_id,c.state,coalesce(SUM(e.revenue),0) revenue,coalesce(SUM(e.profit),0) profit FROM classified c LEFT JOIN user_econ e ON e.user_id=c.user_id AND e.period BETWEEN date_trunc('month',c.state)-INTERVAL 11 MONTH AND c.state GROUP BY 1,2), filter AS (SELECT CAST(? AS VARCHAR) region_filter,CAST(? AS VARCHAR) cluster_filter), selected AS (SELECT c.*,m.revenue,m.profit FROM classified c JOIN state_money m USING(user_id,state) CROSS JOIN filter WHERE (region_filter='all' OR region=region_filter) AND (cluster_filter='all' OR CAST(\"cluster\" AS VARCHAR)=cluster_filter)), category_money AS (SELECT s.cluster_name,p.category,SUM(p.amount) amount FROM selected s JOIN purchases p ON p.user_id=s.user_id AND p.dt BETWEEN date_trunc('month',s.state)-INTERVAL 11 MONTH AND s.state GROUP BY 1,2), ranked AS (SELECT *,row_number() OVER(PARTITION BY cluster_name ORDER BY amount DESC,category) \"rank\" FROM category_money), preferences AS (SELECT cluster_name,string_agg(category,', ' ORDER BY \"rank\") FILTER(WHERE \"rank\"<=2) preferences FROM ranked GROUP BY 1), agg AS (SELECT cluster_name \"name\",COUNT(*) clients,SUM(revenue) revenue,SUM(profit) profit,SUM(spend)/nullif(SUM(orders),0) check_value,SUM(orders)*1.0/COUNT(*) frequency,AVG(recency) recency,AVG(categories) categories FROM selected GROUP BY 1) SELECT a.\"name\",p.preferences,CAST(clients AS DOUBLE) AS clients,",
    "CAST(revenue AS DOUBLE) AS revenue,",
    "CAST(profit AS DOUBLE) AS profit,",
    "CAST(check_value AS DOUBLE) AS check_value,",
    "CAST(frequency AS DOUBLE) AS frequency,",
    "CAST(recency AS DOUBLE) AS recency,",
    "CAST(categories AS DOUBLE) AS categories,",
    "CAST(100*revenue/nullif(SUM(revenue) OVER(),0) AS DOUBLE) AS \"share\",",
    "CAST(100*clients/nullif(SUM(clients) OVER(),0) AS DOUBLE) AS user_share,",
    "CAST(100*profit/nullif(revenue,0) AS DOUBLE) AS margin FROM agg a LEFT JOIN preferences p ON p.cluster_name=a.\"name\" ORDER BY a.\"name\""
  ],
  "grain": "Указано в README графиков",
  "dateRole": "Период признания / дата состояния по методике",
  "filters": [
    "period"
  ],
  "limitation": "Модель заново обучена на 21021 покупателях 2024; k=6, seed=42, n_init=10, max_iter=150, стандартизация, веса долей 1/sqrt(8). Silhouette(1600)=0.344771. Центры и масштабы зафиксированы в SQL; модель не переобучается в 2025. Номера кластеров новой модели не равны историческим DataLens. Клиентская база — совершившие хотя бы одну покупку к дате состояния; никогда не покупавшие регистрации исключены. К0 — прежние покупатели без покупок за последние 12 месяцев.",
  "fields": {
    "name": {
      "label": "Кластер",
      "unit": "text"
    },
    "clients": {
      "label": "Клиенты",
      "unit": "users",
      "additive": true,
      "normalize": true
    },
    "revenue": {
      "label": "Признанная выручка за 12 месяцев",
      "unit": "rub",
      "additive": true,
      "normalize": true
    },
    "profit": {
      "label": "Прибыль по аллокациям",
      "unit": "rub",
      "additive": true,
      "normalize": true
    },
    "share": {
      "label": "Доля выручки",
      "unit": "percent"
    },
    "user_share": {
      "label": "Доля базы",
      "unit": "percent"
    },
    "margin": {
      "label": "Маржинальность",
      "unit": "percent"
    },
    "check_value": {
      "label": "Средний платёж",
      "unit": "rub"
    },
    "frequency": {
      "label": "Заказов на клиента",
      "unit": "number"
    },
    "recency": {
      "label": "Давность покупки, дней",
      "unit": "number"
    },
    "categories": {
      "label": "Категорий на клиента",
      "unit": "number"
    },
    "preferences": {
      "label": "Две крупнейшие категории",
      "unit": "text"
    }
  },
  "localFilters": [
    {
      "id": "region",
      "label": "Регион",
      "options": [
        {
          "value": "all",
          "label": "Все"
        },
        {
          "value": "Другие регионы",
          "label": "Другие регионы"
        },
        {
          "value": "Екатеринбург",
          "label": "Екатеринбург"
        },
        {
          "value": "Казань",
          "label": "Казань"
        },
        {
          "value": "Краснодар",
          "label": "Краснодар"
        },
        {
          "value": "Москва",
          "label": "Москва"
        },
        {
          "value": "Нижний Новгород",
          "label": "Нижний Новгород"
        },
        {
          "value": "Новосибирск",
          "label": "Новосибирск"
        },
        {
          "value": "Самара",
          "label": "Самара"
        },
        {
          "value": "Санкт-Петербург",
          "label": "Санкт-Петербург"
        }
      ]
    },
    {
      "id": "cluster",
      "label": "Кластер",
      "options": [
        {
          "value": "all",
          "label": "Все"
        },
        {
          "value": "0",
          "label": "К0"
        },
        {
          "value": "1",
          "label": "К1"
        },
        {
          "value": "2",
          "label": "К2"
        },
        {
          "value": "3",
          "label": "К3"
        },
        {
          "value": "4",
          "label": "К4"
        },
        {
          "value": "5",
          "label": "К5"
        },
        {
          "value": "6",
          "label": "К6"
        }
      ]
    }
  ]
};
