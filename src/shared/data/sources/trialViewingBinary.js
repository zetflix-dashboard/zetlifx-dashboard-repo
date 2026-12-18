export default {
  "label": "Первая оплата: смотрели или нет",
  "dependencies": [
    "trialViewingFacts"
  ],
  "transform": "trialViewingBinaryV1",
  "grain": "Группа просмотров",
  "dateRole": "Начало пробы в 2024–2025; окончание не позднее 01.12.2025, окно 30 дней после окончания.",
  "filters": [],
  "limitation": "Первая успешная оплата привязанной подписки PL1/PL2 в течение 30 дней после пробы. Просмотры по trial_id. Связь не доказывает причинность. Фиксированный срез презентации. Глобальный период и прочие глобальные фильтры не применяются.",
  "fields": {
    "category": {
      "label": "Просмотр",
      "unit": "text"
    },
    "trials": {
      "label": "Пробы",
      "unit": "users",
      "additive": true
    },
    "paid": {
      "label": "Оплатили",
      "unit": "users",
      "additive": true
    },
    "pct": {
      "label": "Успешно оплатили",
      "unit": "percent"
    }
  }
};
