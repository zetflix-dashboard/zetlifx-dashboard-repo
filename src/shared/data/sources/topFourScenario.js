export default {
  "label": "ТОП-4 · Сценарий 10% · как изменятся годовые показатели",
  "sources": [
    "pl_control.parquet"
  ],
  "sql": [
    "WITH scenarios AS (SELECT * FROM (VALUES",
    " (1,'Месяцы на человека',130760,23549.0,747.06017,'мес.'),",
    " (2,'Доля PL2, %',86934,1307.60,330.51259,'замен PL1'),",
    " (3,'Оплаты после пробы',10166,1.0,243.0,'клиента'),",
    " (4,'Покупатели PL4',11486,1.0,81.31708,'покупателей')",
    ") v(pos,metric,base,denom,gap,unitName)),",
    "steps AS (SELECT *,round(gap*0.1)::INTEGER AS extra FROM scenarios)",
    "SELECT metric,extra||' '||unitName AS changeText,base/denom AS baseline,(base+extra)/denom AS goal,100.0*extra/base AS growth",
    "FROM steps ORDER BY pos"
  ],
  "grain": "Отдельный сценарий C59",
  "dateRole": "Полные 2024 и 2025 годы. Срез исследования фиксирован, общий период не применяется.",
  "filters": [],
  "limitation": "Top4, с. 3. Округление до целых событий. Один сохранённый месяц PL2 заменяет месяц PL1. Шкала показывает относительный рост метрики, не прибыли. Сценарии нельзя складывать.",
  "fields": {
    "metric": {
      "label": "Метрика",
      "unit": "text"
    },
    "changeText": {
      "label": "Дополнительно",
      "unit": "text"
    },
    "baseline": {
      "label": "Факт 2025",
      "unit": "number"
    },
    "goal": {
      "label": "Сценарий",
      "unit": "number"
    },
    "growth": {
      "label": "Рост, %",
      "unit": "percent"
    }
  }
};
