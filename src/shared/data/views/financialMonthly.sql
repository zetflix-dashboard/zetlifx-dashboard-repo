/*
{
  "label": "P&L · контрольные итоги",
  "sources": [
    "pl_control.parquet"
  ],
  "grain": "месяц",
  "dateRole": "месяц признания",
  "filters": [
    "period"
  ],
  "localFilters": [
    {
      "id": "quarter",
      "label": "Квартал",
      "options": [
        {
          "value": "all",
          "label": "Все кварталы"
        },
        {
          "value": "1",
          "label": "I квартал"
        },
        {
          "value": "2",
          "label": "II квартал"
        },
        {
          "value": "3",
          "label": "III квартал"
        },
        {
          "value": "4",
          "label": "IV квартал"
        }
      ]
    }
  ],
  "limitation": "Контрольные итоги PL_Control. Детальная сверка по фактам пока не реализована; сегментация недоступна.",
  "fields": {
    "period": {
      "label": "Месяц",
      "unit": "month"
    },
    "net_revenue": {
      "label": "Выручка",
      "unit": "rub"
    },
    "operating_profit": {
      "label": "Опер. прибыль",
      "unit": "rub"
    },
    "margin_pct": {
      "label": "Опер. маржа",
      "unit": "percent"
    }
  }
}
*/
WITH quarter_filter AS (SELECT CAST(? AS DATE) AS first, CAST(? AS DATE) AS last, CAST(? AS VARCHAR) AS quarter)
SELECT
  CAST(period AS VARCHAR) AS period,
  CAST(net_revenue AS DOUBLE) AS net_revenue,
  CAST(operating_profit AS DOUBLE) AS operating_profit,
  CAST(100.0 * operating_profit / NULLIF(net_revenue, 0) AS DOUBLE) AS margin_pct
FROM read_parquet('pl_control.parquet') CROSS JOIN quarter_filter f
WHERE period >= f.first AND period <= f.last
  AND (f.quarter = 'all' OR date_part('quarter', period) = try_cast(f.quarter AS INTEGER))
ORDER BY period
