export default {
  "label": "Выбор конечных метрик по эффекту на прибыль",
  "dependencies": [
    "profitTreeSensitivity"
  ],
  "transform": "profitMetricSelectionV1",
  "grain": "Одна строка на уникальную конечную экономическую метрику; независимые сценарии",
  "dateRole": "Период C59/C60 без повторного расчёта фактов и сценариев",
  "filters": [
    "period"
  ],
  "limitation": "Только уникальные конечные экономические метрики C59; агрегаты и повторные экземпляры исключены. Эффекты независимых сценариев не суммируются. Конечный узел не гарантирует управляемость: стоимость инициатив и поведенческие последствия не учтены. Достижение 20% — математически допустимая доля изменения в модели, а не вероятность успеха.",
  "fields": {
    "metric_id": {
      "label": "Метрика ID",
      "unit": "text"
    },
    "label": {
      "label": "Метрика",
      "unit": "text"
    },
    "display_label": {
      "label": "Метрика",
      "unit": "text"
    },
    "rank": {
      "label": "Место по эффекту",
      "unit": "number",
      "additive": false
    },
    "profit_delta": {
      "label": "Эффект на прибыль, ₽",
      "unit": "rub",
      "additive": false
    },
    "profit_delta_pct": {
      "label": "Эффект относительно базовой прибыли, %",
      "unit": "percent",
      "additive": false
    },
    "actual_change_pct": {
      "label": "Фактическое изменение, %",
      "unit": "percent",
      "additive": false
    },
    "requested_change_pct": {
      "label": "Запрошенное изменение, %",
      "unit": "percent",
      "additive": false
    },
    "achievement_pct": {
      "label": "Достижение изменения 20%, %",
      "unit": "percent",
      "additive": false
    },
    "direction": {
      "label": "Направление изменения",
      "unit": "text"
    },
    "scenario_status": {
      "label": "Статус сценария",
      "unit": "text"
    },
    "scenario_note": {
      "label": "Допущения и ограничения",
      "unit": "text"
    }
  }
};
