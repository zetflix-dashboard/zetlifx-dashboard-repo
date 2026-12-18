export default {
  "label": "Премиум в оплаченных месяцах прямых подписок",
  "grain": "Как менялась доля Премиума и сколько месяцев оплатили на каждом тарифе?",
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
    "),",
    "base as (",
    "select dt,countif(plan_id='PL1') m1,countif(plan_id='PL2' and k=1) monthly,countif(k=12) annual,count(distinct user_id) people,sum(rev) gross from m where year(dt) in (2024,2025) group by dt",
    "),",
    "mix as (",
    "select *,100*(monthly+annual)/(m1+monthly+annual) pct from base",
    ")",
    "select strftime(dt,'%Y-%m') period,m1::int low,(monthly+annual)::int high,pct from mix order by dt"
  ],
  "limitation": "Годовую оплату делим на 12 месяцев. Доля = месяцы Премиума / все оплаченные месяцы прямых подписок. Изменение цен в марте 2025 года не доказывает причину спада.",
  "fields": {
    "period": {
      "label": "Месяц",
      "unit": "text"
    },
    "low": {
      "label": "Базовый",
      "unit": "number"
    },
    "high": {
      "label": "Премиум",
      "unit": "number"
    },
    "pct": {
      "label": "Доля Премиума",
      "unit": "percent"
    }
  },
  "localFilters": []
};
