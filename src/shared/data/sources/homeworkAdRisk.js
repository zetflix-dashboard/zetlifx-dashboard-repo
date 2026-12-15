export default {
  "label": "homeworkAdRisk",
  "sources": [
    "ad_payments.parquet",
    "ad_revenue.parquet",
    "advertisers.parquet"
  ],
  "sql": [
    "WITH bounds AS (SELECT CAST(? AS DATE) lo, last_day(CAST(? AS DATE)) hi), months AS (SELECT CAST(m AS DATE) period FROM bounds, UNNEST(generate_series(lo,date_trunc('month',hi),INTERVAL 1 MONTH)) t(m)), a AS (SELECT a.* FROM read_parquet('advertisers.parquet') a CROSS JOIN bounds WHERE contract_start_date<=hi), payments AS (SELECT p.ad_revenue_id,SUM(p.amount) paid,MAX(payment_date) last_payment FROM read_parquet('ad_payments.parquet') p CROSS JOIN bounds WHERE payment_date<=hi GROUP BY 1), invoices AS (SELECT r.*,coalesce(p.paid,0) paid,p.last_payment,coalesce(p.paid,0)>=r.revenue-.01 closed,greatest(r.revenue-coalesce(p.paid,0),0) balance FROM read_parquet('ad_revenue.parquet') r CROSS JOIN bounds LEFT JOIN payments p USING(ad_revenue_id) WHERE period BETWEEN lo AND hi AND invoice_date<=hi), stats AS (SELECT advertiser_id,SUM(revenue) revenue,SUM(impressions) impressions,AVG(greatest(date_diff('day',due_date,last_payment),0)) FILTER(WHERE closed) delay,COUNT(*) FILTER(WHERE closed) closed,COUNT(*) FILTER(WHERE closed AND last_payment>due_date) late,SUM(balance) debt,SUM(CASE WHEN due_date<hi THEN balance ELSE 0 END) overdue FROM invoices CROSS JOIN bounds GROUP BY 1), risk AS (SELECT a.*,coalesce(revenue,0) revenue,coalesce(impressions,0) impressions,delay,coalesce(debt,0) debt,coalesce(overdue,0) overdue,100.0*late/nullif(closed,0) late_share,CASE WHEN overdue>0 THEN 'Просроченная задолженность' WHEN coalesce(closed,0)=0 THEN 'Нет закрытых счетов' WHEN late*1.0/closed>.5 THEN 'Частые задержки' WHEN late*1.0/closed>.2 THEN 'Умеренные задержки' ELSE 'Низкий риск' END risk FROM a LEFT JOIN stats USING(advertiser_id)), filters AS (SELECT CAST(? AS VARCHAR) industry_filter,CAST(? AS VARCHAR) type_filter) SELECT advertiser_id id,advertiser_name \"name\",industry,buyer_type,risk,CAST(revenue AS DOUBLE) AS revenue,",
    "CAST(impressions AS DOUBLE) AS impressions,",
    "CAST(delay AS DOUBLE) AS delay,",
    "CAST(debt AS DOUBLE) AS debt,",
    "CAST(overdue AS DOUBLE) AS overdue,",
    "CAST(late_share AS DOUBLE) AS late_share FROM risk CROSS JOIN filters WHERE  (industry_filter='all' OR industry=industry_filter) AND (type_filter='all' OR buyer_type=type_filter) ORDER BY revenue DESC"
  ],
  "grain": "Указано в README графиков",
  "dateRole": "Период признания / дата состояния по методике",
  "filters": [
    "period"
  ],
  "limitation": "Незакрытые счета не имеют значения средней просрочки; такие рекламодатели сохранены в таблице и не помещаются на X=0.",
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
    "risk": {
      "label": "Платёжный риск",
      "unit": "text"
    },
    "revenue": {
      "label": "Выручка",
      "unit": "rub",
      "additive": true,
      "normalize": true
    },
    "impressions": {
      "label": "Показы",
      "unit": "number",
      "additive": true,
      "normalize": true
    },
    "delay": {
      "label": "Средняя просрочка, дней",
      "unit": "number"
    },
    "debt": {
      "label": "Неоплаченный остаток",
      "unit": "rub",
      "additive": true,
      "normalize": true
    },
    "overdue": {
      "label": "Просроченная задолженность",
      "unit": "rub",
      "additive": true,
      "normalize": true
    },
    "late_share": {
      "label": "Доля просроченных оплат",
      "unit": "percent"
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
