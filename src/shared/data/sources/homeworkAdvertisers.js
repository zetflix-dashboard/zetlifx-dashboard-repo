export default {
  "label": "homeworkAdvertisers",
  "sources": [
    "ad_revenue.parquet",
    "advertisers.parquet"
  ],
  "sql": [
    "WITH bounds AS (SELECT CAST(? AS DATE) lo, last_day(CAST(? AS DATE)) hi), months AS (SELECT CAST(m AS DATE) period FROM bounds, UNNEST(generate_series(lo,date_trunc('month',hi),INTERVAL 1 MONTH)) t(m)), advertisers AS (SELECT * FROM read_parquet('advertisers.parquet')), ad AS (SELECT * FROM read_parquet('ad_revenue.parquet')), state_dates AS (SELECT lo,hi,hi state,lo window_start FROM bounds), eligible AS (SELECT a.*,d.state,d.window_start FROM advertisers a CROSS JOIN state_dates d WHERE contract_start_date<=d.state), totals AS (SELECT e.advertiser_id,e.state,coalesce(SUM(a.revenue),0) revenue,coalesce(SUM(a.impressions),0) impressions,COUNT(DISTINCT a.period) active FROM eligible e LEFT JOIN ad a ON e.advertiser_id=a.advertiser_id AND a.period BETWEEN e.window_start AND e.state GROUP BY 1,2), last_ad AS (SELECT e.advertiser_id,e.state,MAX(a.period) last_period FROM eligible e LEFT JOIN ad a ON e.advertiser_id=a.advertiser_id AND a.period<=e.state GROUP BY 1,2), gaps AS (SELECT e.advertiser_id,e.state,a.period,date_diff('month',lag(a.period) OVER(PARTITION BY e.advertiser_id,e.state ORDER BY a.period),a.period) gap FROM eligible e JOIN (SELECT DISTINCT advertiser_id,period FROM ad) a ON e.advertiser_id=a.advertiser_id AND a.period BETWEEN e.window_start AND e.state), regularity AS (SELECT advertiser_id,state,CASE WHEN COUNT(gap)>=3 THEN stddev_pop(gap)/nullif(AVG(gap),0) END cv FROM gaps GROUP BY 1,2), raw AS (SELECT e.*,t.revenue,t.impressions,t.active,l.last_period,r.cv,date_diff('month',greatest(date_trunc('month',e.contract_start_date),e.window_start),e.state)+1 available,date_diff('month',l.last_period,e.state) recency,quantile_cont(t.revenue,0.25) OVER(PARTITION BY e.state) p25,quantile_cont(t.revenue,0.75) OVER(PARTITION BY e.state) p75 FROM eligible e JOIN totals t USING(advertiser_id,state) JOIN last_ad l USING(advertiser_id,state) LEFT JOIN regularity r USING(advertiser_id,state)), scored AS (SELECT *,CASE WHEN recency=0 THEN 3 WHEN recency=1 THEN 2 ELSE 1 END r,CASE WHEN active*1.0/nullif(available,0)>=.8 THEN 3 WHEN active*1.0/nullif(available,0)>=.5 THEN 2 ELSE 1 END f,CASE WHEN revenue<=p25 THEN 1 WHEN revenue>=p75 THEN 3 ELSE 2 END m,CASE WHEN cv IS NULL THEN NULL WHEN cv<=.2 THEN 3 WHEN cv<=.4 THEN 2 ELSE 1 END s FROM raw), filters AS (SELECT CAST(? AS VARCHAR) industry_filter,CAST(? AS VARCHAR) type_filter) SELECT advertiser_id id,advertiser_name \"name\",industry,buyer_type,CAST(r AS VARCHAR)||CAST(f AS VARCHAR)||CAST(m AS VARCHAR) rfm,CASE WHEN s IS NULL THEN 'Короткая история' ELSE CAST(r AS VARCHAR)||CAST(f AS VARCHAR)||CAST(s AS VARCHAR) END rfs,CAST(recency AS DOUBLE) AS recency,",
    "CAST(active AS DOUBLE) AS active,",
    "CAST(revenue AS DOUBLE) AS revenue,",
    "CAST(impressions AS DOUBLE) AS impressions,",
    "CAST(100.0*active/nullif(available,0) AS DOUBLE) AS activity,",
    "CAST(cv AS DOUBLE) AS cv FROM scored CROSS JOIN filters WHERE  (industry_filter='all' OR industry=industry_filter) AND (type_filter='all' OR buyer_type=type_filter) ORDER BY revenue DESC"
  ],
  "grain": "Указано в README графиков",
  "dateRole": "Период признания / дата состояния по методике",
  "filters": [
    "period"
  ],
  "limitation": "Все договоры до даты состояния, включая нулевую выручку. P25/P75 непрерывные, считаются до фильтров. S требует 3 интервала.",
  "fields": {
    "id": {
      "label": "ID",
      "unit": "text"
    },
    "name": {
      "label": "Рекламодатель",
      "unit": "text"
    },
    "industry": {
      "label": "Индустрия",
      "unit": "text"
    },
    "buyer_type": {
      "label": "Тип",
      "unit": "text"
    },
    "rfm": {
      "label": "RFM",
      "unit": "text"
    },
    "rfs": {
      "label": "RFS",
      "unit": "text"
    },
    "recency": {
      "label": "Месяцев с размещения",
      "unit": "number"
    },
    "active": {
      "label": "Активные месяцы",
      "unit": "number"
    },
    "revenue": {
      "label": "Выручка",
      "unit": "rub"
    },
    "impressions": {
      "label": "Показы",
      "unit": "number"
    },
    "activity": {
      "label": "Доля активности",
      "unit": "percent"
    },
    "cv": {
      "label": "Регулярность",
      "unit": "number"
    }
  },
  "localFilters": [
    {
      "id": "industry",
      "label": "Индустрия",
      "options": [
        {
          "value": "all",
          "label": "Все"
        },
        {
          "value": "Автомобили",
          "label": "Автомобили"
        },
        {
          "value": "Еда и напитки",
          "label": "Еда и напитки"
        },
        {
          "value": "Маркетплейсы",
          "label": "Маркетплейсы"
        },
        {
          "value": "Образование",
          "label": "Образование"
        },
        {
          "value": "Развлечения",
          "label": "Развлечения"
        },
        {
          "value": "Ритейл",
          "label": "Ритейл"
        },
        {
          "value": "Телеком",
          "label": "Телеком"
        },
        {
          "value": "Финансы",
          "label": "Финансы"
        }
      ]
    },
    {
      "id": "buyerType",
      "label": "Тип рекламодателя",
      "options": [
        {
          "value": "all",
          "label": "Все"
        },
        {
          "value": "Агентство",
          "label": "Агентство"
        },
        {
          "value": "Прямой рекламодатель",
          "label": "Прямой рекламодатель"
        }
      ]
    }
  ]
};
