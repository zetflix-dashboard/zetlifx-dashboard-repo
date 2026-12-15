export default {
  "label": "Чувствительность операционной прибыли",
  "dependencies": [
    "profitTreeFull"
  ],
  "transform": "profitTreeSensitivityV1",
  "grain": "Одна строка на визуальный узел актуального C59; независимые неаддитивные сценарии за весь период",
  "dateRole": "Период и факты profitTreeFull без повторного чтения Parquet",
  "filters": [
    "period"
  ],
  "limitation": "Таблица показывает чувствительность операционной прибыли к условному изменению каждой метрики на 20% при прочих равных условиях. Эффекты отдельных сценариев не суммируются. Результаты не являются прогнозом достижимого роста прибыли и не учитывают неформализованные поведенческие зависимости и стоимость инициатив. Высокое влияние агрегата не означает его управляемость. Экономия не учитывает ухудшение продукта, привлечения и удержания.",
  "fields": {
    "node": {
      "label": "ID узла",
      "unit": "text"
    },
    "parent": {
      "label": "Родитель",
      "unit": "text"
    },
    "metric_id": {
      "label": "ID метрики",
      "unit": "text"
    },
    "label": {
      "label": "Метрика",
      "unit": "text"
    },
    "node_order": {
      "label": "Порядок",
      "unit": "number",
      "additive": false
    },
    "unit": {
      "label": "Единица измерения",
      "unit": "text"
    },
    "baseline_value": {
      "label": "Фактическое значение",
      "unit": "number",
      "additive": false
    },
    "direction": {
      "label": "Направление",
      "unit": "text"
    },
    "requested_change_pct": {
      "label": "Запрошенное изменение, %",
      "unit": "percent",
      "additive": false
    },
    "actual_change_pct": {
      "label": "Изменение, %",
      "unit": "percent",
      "additive": false
    },
    "scenario_value": {
      "label": "Сценарное значение",
      "unit": "number",
      "additive": false
    },
    "baseline_profit": {
      "label": "Базовая прибыль",
      "unit": "rub",
      "additive": false
    },
    "scenario_profit": {
      "label": "Прибыль после изменения",
      "unit": "rub",
      "additive": false
    },
    "profit_delta": {
      "label": "Изменение прибыли, ₽",
      "unit": "rub",
      "additive": false
    },
    "profit_delta_pct": {
      "label": "Изменение прибыли, %",
      "unit": "percent",
      "additive": false
    },
    "formula": {
      "label": "Формула",
      "unit": "text"
    },
    "scenario_status": {
      "label": "Статус",
      "unit": "text"
    },
    "scenario_note": {
      "label": "Допущения и ограничения",
      "unit": "text"
    },
    "relative_effect_note": {
      "label": "Пояснение относительного эффекта",
      "unit": "text"
    },
    "unit_label": {
      "label": "Единица измерения",
      "unit": "text"
    }
  }
};
