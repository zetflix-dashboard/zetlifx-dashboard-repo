export default {
  "label": "Конверсия участников пробы",
  "dependencies": [
    "trialViewingFacts"
  ],
  "transform": "trialConversionFunnelV1",
  "grain": "Этап воронки",
  "dateRole": "Начало пробы в 2024–2025; окончание не позднее 01.12.2025, окно 30 дней после окончания.",
  "filters": [],
  "limitation": "Доли от всех начавших зрелую пробу, созданная подписка по is_converted; успешная первая оплата в 30 дней. Фиксированный срез презентации. Глобальный период и прочие глобальные фильтры не применяются.",
  "fields": {
    "stage": {
      "label": "Этап",
      "unit": "text"
    },
    "pct": {
      "label": "Доля от начавших пробу",
      "unit": "percent"
    },
    "clients": {
      "label": "Пробы",
      "unit": "users"
    }
  }
};
