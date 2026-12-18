export default {
  "label": "Исходы повторных попыток",
  "dependencies": [
    "trialRetryFacts"
  ],
  "transform": "trialRetryTreeV1",
  "grain": "Узел дерева",
  "dateRole": "Начало пробы в 2025 году; окончание не позднее 01.12.2025, окно наблюдения 30 дней.",
  "filters": [],
  "limitation": "Первый отказ и повторные попытки первого цикла той же подписки (через 3 и 7 дней); без тестовых. Фиксированный срез презентации. Глобальный период и прочие глобальные фильтры не применяются.",
  "fields": {
    "node": {
      "label": "ID узла",
      "unit": "text"
    },
    "parent": {
      "label": "ID родителя",
      "unit": "text"
    },
    "label": {
      "label": "Показатель",
      "unit": "text"
    },
    "value": {
      "label": "Значение",
      "unit": "users"
    },
    "node_order": {
      "label": "Порядок",
      "unit": "number"
    },
    "description": {
      "label": "Методика / доля",
      "unit": "text"
    }
  }
};
