export default {
  "label": "Куда уходят подписчики после перехода на Базовый",
  "grain": "Кто снова оплатил Премиум до декабря 2025 года? Выберите месяц перехода с Премиума.",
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
    "),",
    "m as (",
    "select *,date_trunc('month',if(k=1,event_date,service_period_start+i*interval 1 month))::date dt,round(charged_amount/k,2) rev from (select *,if(billing_period='Год',12,1) k from pay),lateral range(k) t(i)",
    ")",
    ", cohort as (select a.user_id,a.dt from m a join m b on a.user_id=b.user_id and a.dt=b.dt+interval 1 month where a.plan_id='PL1' and b.plan_id='PL2' and a.dt=make_date(2025,coalesce(try_cast(? as int),3),1)),",
    "status as (select c.user_id,case when bool_or(plan_id='PL2') then 'Вернулись на Премиум' when max(a.dt)<date '2025-12-01' then 'Без оплаты в декабре' when count(*)<13-month(c.dt) then 'Базовый с перерывом' else 'Базовый без перерыва' end outcome from cohort c join m a using(user_id) where a.dt between c.dt and '2025-12-01' group by c.user_id,c.dt)",
    "select 'На Базовый' origin,outcome,count(*)::int people from status group by outcome order by 3 desc"
  ],
  "limitation": "Приоритет у любого возврата на Премиум. У оставшихся проверяем декабрь и пропуски месяцев. Поздние когорты наблюдаются меньше времени.",
  "fields": {
    "origin": {
      "label": "Переход",
      "unit": "text"
    },
    "outcome": {
      "label": "Результат",
      "unit": "text"
    },
    "people": {
      "label": "Клиенты",
      "unit": "users"
    }
  },
  "localFilters": [
    {
      "id": "cohort",
      "label": "Месяц 2025",
      "options": [
        {
          "value": "all",
          "label": "Март"
        },
        {
          "value": "1",
          "label": "Январь"
        },
        {
          "value": "2",
          "label": "Февраль"
        },
        {
          "value": "4",
          "label": "Апрель"
        },
        {
          "value": "5",
          "label": "Май"
        },
        {
          "value": "6",
          "label": "Июнь"
        },
        {
          "value": "7",
          "label": "Июль"
        },
        {
          "value": "8",
          "label": "Август"
        },
        {
          "value": "9",
          "label": "Сентябрь"
        },
        {
          "value": "10",
          "label": "Октябрь"
        },
        {
          "value": "11",
          "label": "Ноябрь"
        }
      ]
    }
  ]
};
