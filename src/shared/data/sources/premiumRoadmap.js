export default {
  "label": "План проверки письма и расширения рассылки",
  "grain": "Выберите этап, чтобы увидеть исполнителя и условие продолжения. Недели отсчитываются от старта проекта.",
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
    ", plan as (select * from (values",
    "('Контакты',0,1,'CRM','Проверить адреса и согласия'),",
    "('Отбор',0,2,'Аналитик','Исключить повторы и тестовые записи'),",
    "('Письмо',1,1,'Дизайнер','Сверить цену и дату продления'),",
    "('Биллинг',1,2,'Разработка','Проверить смену тарифа и отмену'),",
    "('A/B-тест',3,1,'CRM','Половина группы получает письмо'),",
    "('Оплаты',4,4,'Аналитик','Сравнить оплаты через 7 дней после продления'),",
    "('Удержание',13,4,'Аналитик','Проверить вклад и отток через 90 дней'),",
    "('Решение',17,1,'Продукт','Расширять при положительном эффекте после затрат'),",
    "('Расширение',18,34,'CRM','Новые клиенты без повторной отправки'),",
    "('Контроль',26,26,'Аналитик','Сверить эффект через 180 дней')) t(task,offsetWeeks,duration,owner,gate))",
    "select * from plan where exists(select 1 from pay where plan_id='PL1') order by offsetWeeks,duration"
  ],
  "limitation": "Проектный график на 52 недели. Расширение условно и зависит от результатов пилота. По горизонтали недели от начала проекта.",
  "fields": {
    "task": {
      "label": "Этап",
      "unit": "text"
    },
    "offsetWeeks": {
      "label": "Недель до старта",
      "unit": "number"
    },
    "duration": {
      "label": "Недель работы",
      "unit": "number"
    },
    "owner": {
      "label": "Ответственный",
      "unit": "text"
    },
    "gate": {
      "label": "Критерий",
      "unit": "text"
    }
  },
  "localFilters": []
};
