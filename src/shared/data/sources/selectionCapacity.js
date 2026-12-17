export default {
  "label": "AVOD: свободные показы и необходимый объём",
  "sources": [
    "ad_inventory.parquet"
  ],
  "sql": [
    "WITH settings AS (SELECT CASE WHEN choice='all' THEN 20.0 ELSE CAST(choice AS DOUBLE) END requested FROM (SELECT ? choice)),",
    "ad AS (SELECT month(period) pos,sum(sold_impressions) sold,sum(available_impressions) available FROM read_parquet('ad_inventory.parquet') WHERE year(period)=2025 GROUP BY 1)",
    "SELECT list_extract(['Янв','Фев','Мар','Апр','Май','Июн','Июл','Авг','Сен','Окт','Ноя','Дек'],pos) metric,",
    "CAST(available-sold AS DOUBLE) free,CAST(ceil(sold*requested/100.0) AS DOUBLE) needed",
    "FROM ad CROSS JOIN settings ORDER BY pos"
  ],
  "grain": "Одна строка на месяц 2025 года",
  "dateRole": "Фиксированный срез: январь-декабрь 2025. Общий период не применяется.",
  "filters": [],
  "limitation": "Свободные показы = доступные минус проданные в том же месяце. Необходимо дополнительно = проданные × выбранный процент роста (округление вверх до целого показа). Если нужно больше, чем свободно, сценарий превышает имеющуюся ёмкость. Допущение: доступное число показов неизменно; спрос не оценивается.",
  "fields": {
    "metric": {
      "label": "Месяц 2025",
      "unit": "text"
    },
    "free": {
      "label": "Свободные показы",
      "unit": "number"
    },
    "needed": {
      "label": "Нужно дополнительных показов",
      "unit": "number"
    }
  },
  "localFilters": [
    {
      "id": "scenario",
      "label": "Сценарий роста",
      "options": [
        {
          "value": "all",
          "label": "+20% (сценарий)"
        },
        {
          "value": "0",
          "label": "+0%"
        },
        {
          "value": "5",
          "label": "+5%"
        },
        {
          "value": "10",
          "label": "+10%"
        },
        {
          "value": "15",
          "label": "+15%"
        },
        {
          "value": "25",
          "label": "+25%"
        },
        {
          "value": "30",
          "label": "+30%"
        }
      ]
    }
  ]
};
