export default {
  "label": "Первая оплата внутри каждого канала",
  "dependencies": [
    "trialViewingFacts"
  ],
  "transform": "trialViewingChannelsV1",
  "grain": "Канал привлечения",
  "dateRole": "Начало пробы в 2024–2025; окончание не позднее 01.12.2025, окно 30 дней после окончания.",
  "filters": [],
  "limitation": "Сравнение внутри каналов, не эксперимент. При отсутствии наблюдений доля NULL. Первая успешная оплата привязанной подписки PL1/PL2 в течение 30 дней после пробы. Просмотры по trial_id. Связь не доказывает причинность. Фиксированный срез презентации. Глобальный период и прочие глобальные фильтры не применяются.",
  "fields": {
    "channel": {
      "label": "Канал привлечения",
      "unit": "text"
    },
    "notWatched": {
      "label": "Не смотрели",
      "unit": "percent"
    },
    "watched": {
      "label": "Смотрели",
      "unit": "percent"
    },
    "baseNotWatched": {
      "label": "Не смотрели · пробы",
      "unit": "users",
      "additive": true
    },
    "baseWatched": {
      "label": "Смотрели · пробы",
      "unit": "users",
      "additive": true
    },
    "paidNotWatched": {
      "label": "Не смотрели · оплатили",
      "unit": "users",
      "additive": true
    },
    "paidWatched": {
      "label": "Смотрели · оплатили",
      "unit": "users",
      "additive": true
    }
  }
};
