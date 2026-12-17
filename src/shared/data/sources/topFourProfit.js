export default {
  "label": "ТОП-4 · От убытка к прибыли · млн ₽",
  "sources": [
    "pl_control.parquet"
  ],
  "sql": [
    "WITH annual AS (",
    " SELECT year(period) AS yr, sum(net_revenue) AS rev, sum(operating_profit) AS op",
    " FROM read_parquet('pl_control.parquet') WHERE year(period) IN (2024,2025)",
    " GROUP BY 1 HAVING count(DISTINCT period)=12",
    ")",
    "SELECT stage,kind,amount::DOUBLE/1000000 AS millions",
    "FROM annual a CROSS JOIN annual b CROSS JOIN LATERAL (VALUES",
    " (1,'2024','total',a.op),",
    " (2,'Выручка','delta',b.rev-a.rev),",
    " (3,'Расходы','delta',(a.rev-a.op)-(b.rev-b.op)),",
    " (4,'2025','total',b.op)",
    ") t(idx,stage,kind,amount)",
    "WHERE a.yr=2024 AND b.yr=2025 ORDER BY idx"
  ],
  "grain": "Шаг изменения операционной прибыли",
  "dateRole": "Полные 2024 и 2025 годы. Срез исследования фиксирован, общий период не применяется.",
  "filters": [],
  "limitation": "PL_Control. Чистая выручка за вычетом себестоимости и операционных расходов. Суммы в миллионах рублей.",
  "fields": {
    "stage": {
      "label": "Шаг",
      "unit": "text"
    },
    "kind": {
      "label": "Тип",
      "unit": "text"
    },
    "millions": {
      "label": "Вклад, млн ₽",
      "unit": "number"
    }
  }
};
