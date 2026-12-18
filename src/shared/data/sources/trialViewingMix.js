export default {
  "label": "Состав каналов внутри групп просмотра",
  "dependencies": [
    "trialViewingFacts"
  ],
  "transform": "trialViewingMixV1",
  "grain": "Интервал часов × группа каналов",
  "dateRole": "Начало пробы в 2024–2025; окончание не позднее 01.12.2025, окно 30 дней после окончания.",
  "filters": [],
  "limitation": "Доли считаются внутри каждого интервала просмотра; не доли от всех пользователей. Фиксированный срез презентации. Глобальный период и прочие глобальные фильтры не применяются.",
  "fields": {
    "category": {
      "label": "Часы просмотра",
      "unit": "text"
    },
    "segment": {
      "label": "Канал",
      "unit": "text"
    },
    "clients": {
      "label": "Пробы",
      "unit": "users",
      "additive": true
    }
  }
};
