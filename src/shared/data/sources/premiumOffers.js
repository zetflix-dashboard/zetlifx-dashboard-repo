export default {
  "label": "Что приносит один переход на Премиум",
  "grain": "Почему сначала проверяем письмо без скидки? Сравнение механик на аудитории плеера за 2025 год.",
  "dateRole": "Фиксированный период исследования 2024-2025. Общий фильтр дат не применяется.",
  "filters": [],
  "sources": [
    "billing_channels.parquet",
    "billing_events.parquet",
    "subscriptions.parquet",
    "users.parquet"
  ],
  "sql": [
    "with s as (",
    "select s.*,lead(plan_id) over w np, lead(start_date) over w nd",
    "from read_parquet('subscriptions.parquet') s join read_parquet('users.parquet') using(user_id) where not is_test and account_type='Прямой пользователь' and plan_id in ('PL1','PL2')",
    "window w as (partition by user_id order by start_date,subscription_id)",
    "),",
    "b as (",
    "select e.*,s.billing_period,s.start_date,s.end_date,s.end_reason,s.np,s.nd,s.start_reason,store_commission+round(charged_amount*acquiring_fee_rate,2) fee",
    "from read_parquet('billing_events.parquet') e join s using(user_id,subscription_id,plan_id) join read_parquet('billing_channels.parquet') c on e.billing_channel_id=c.billing_channel_id where not e.is_test",
    "),",
    "pay as (",
    "select * from b where event_status='Успешно'",
    ")",
    ", sample as (select count(*) n from pay where plan_id='PL2' and year(event_date)=2025)",
    "select offer,gain,cost,risk from sample cross join (values ('Полная цена',459,0,'Нужно проверить спрос'),('Скидка 100 ₽',369,3077,'Скидка и без прироста'),('Выходные',459,11485,'Теряем рекламу'),('Годовой',1048,0,'Высокий первый платёж')) t(offer,gain,cost,risk) where n>0 order by gain desc,cost"
  ],
  "limitation": "Фиксированные оценки исследования Zetflix CRM ROI, стр. 23-25. До трёх замен для помесячных предложений. Потери на группе учитываются один раз. Годовой тариф учитывает месяцы до декабря. Это отдельная аудитория плеера, не прогноз рассылки.",
  "fields": {
    "offer": {
      "label": "Предложение",
      "unit": "text"
    },
    "gain": {
      "label": "Вклад за переход",
      "unit": "rub"
    },
    "cost": {
      "label": "Потери на группе",
      "unit": "rub"
    },
    "risk": {
      "label": "Ограничение",
      "unit": "text"
    }
  },
  "localFilters": []
};
