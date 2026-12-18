export default {
  "label": "Смена тарифа между соседними месяцами",
  "grain": "Сколько клиентов сменили тариф в каждом направлении? Отрицательные значения означают переход на Базовый.",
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
    ", flow as (select dt,plan_id,lead(dt) over w d,lead(plan_id) over w nxt from m window w as(partition by user_id order by dt))",
    "select strftime(d,'%Y-%m') period,countif(plan_id='PL1' and nxt='PL2')::int upward,-countif(plan_id='PL2' and nxt='PL1')::int downward,upward+downward balance from flow where datediff('month',dt,d)=1 and d between '2024-02-01' and '2025-12-01' group by 1 order by 1"
  ],
  "limitation": "Сравниваем только пользователей с оплатой в обоих месяцах. Новые клиенты и полный уход не входят в баланс.",
  "fields": {
    "period": {
      "label": "Месяц",
      "unit": "text"
    },
    "upward": {
      "label": "На Премиум",
      "unit": "users"
    },
    "downward": {
      "label": "На Базовый",
      "unit": "users"
    },
    "balance": {
      "label": "Баланс",
      "unit": "users"
    }
  },
  "localFilters": []
};
