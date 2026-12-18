export default {
  "label": "Окупаемость рассылки по месяцам 2025 года",
  "grain": "Одна строка на месяц 2025 года.",
  "dateRole": "Фиксированный период исследования 2024-2025. Общий фильтр дат не применяется.",
  "filters": [],
  "sources": [
    "ad_inventory.parquet",
    "ad_revenue.parquet",
    "billing_channels.parquet",
    "billing_events.parquet",
    "price_history.parquet",
    "refunds.parquet",
    "subscriptions.parquet",
    "users.parquet",
    "viewing_daily.parquet"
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
    "),",
    "adrate as (",
    "select period,sum(revenue)/max(available_impressions) rate,sum(revenue)/max(sold_impressions) high from read_parquet('ad_inventory.parquet') inv join read_parquet('ad_revenue.parquet') using(period) group by all",
    "),",
    "v as (",
    "select user_id,subscription_id,view_date,ad_impressions ads,hours_watched hrs,ad_impressions*rate val,ad_impressions*high topval from read_parquet('viewing_daily.parquet') join adrate on date_trunc('month',view_date)=period where plan_id='PL1' and access_type='Подписка'",
    "),",
    "switches as (",
    "select s.user_id,s.subscription_id,s.nd,p.subscription_id premium,min(p.event_date) firstpaid from s join pay p on p.user_id=s.user_id and p.start_date=s.nd and p.plan_id='PL2' and p.start_reason='Смена тарифа' where s.plan_id='PL1' and s.end_reason='Смена тарифа' and s.np='PL2' and s.nd=s.end_date+1 group by all",
    "),",
    "crm_dates as (",
    "select dt as sent,year(dt) yr from mix",
    "),",
    "cm as (",
    "with hist as (",
    "select *,row_number() over(partition by subscription_id order by event_date,event_id) seq from pay where plan_id='PL1' and billing_period='Месяц')",
    "select p.user_id,p.subscription_id,p.event_id,p.seq,p.billing_channel_id,sent,yr,service_period_end+1 due,coalesce(hours30,0) hours30,coalesce(ads30,0) ads30",
    "from hist p join crm_dates on p.event_date<sent and service_period_start<=sent and service_period_end+1>=sent+3 and year(service_period_end+1)=yr and (p.end_date is null or p.end_date>=sent)",
    "left join lateral (select sum(hrs) hours30,sum(ads) ads30 from v where v.user_id=p.user_id and v.subscription_id=p.subscription_id and v.view_date between sent-30 and sent-1) z on true where p.seq>=2",
    "),",
    "mail as (",
    "with candidates as (select * from cm where ads30>0 qualify row_number() over(partition by user_id,yr order by sent,event_id)=1)",
    "select c.*,if(w.nd=c.due and w.firstpaid between c.due and c.due+7,1,0) nowup,if(w.firstpaid between c.due and c.due+89,1,0) laterup",
    "from candidates c left join switches w using(user_id,subscription_id)",
    "),",
    "cfg as (",
    "select coalesce(try_cast(? as int),0) pilot,coalesce(try_cast(? as double),2) lift,coalesce(try_cast(? as int),95000) budget,coalesce(try_cast(? as int),0) stress",
    "),",
    "rollout as (",
    "select user_id,subscription_id,sent contact,due,if(month(sent)=1,'pilot','later') grp from mail where yr=2025",
    "),",
    "future as (",
    "",
    "select a.grp,a.contact,a.due,p.*,row_number() over(partition by a.grp,p.user_id order by p.event_date,p.event_id) j,",
    "h.price p2,round(h.price*p.store_commission_rate,2)+round(h.price*bc.acquiring_fee_rate,2) f2,",
    "coalesce(rf.amount,0) refunded,rf.refund_date",
    "from rollout a join pay p on p.subscription_id=a.subscription_id and p.user_id=a.user_id and p.plan_id='PL1' and p.event_date between a.due and '2025-12-31'",
    "join read_parquet('billing_channels.parquet') bc on bc.billing_channel_id=p.billing_channel_id",
    "join read_parquet('price_history.parquet') h on h.plan_id='PL2' and h.billing_period='Месяц' and p.event_date between h.valid_from and coalesce(h.valid_to,date '2100-01-01')",
    "left join read_parquet('refunds.parquet') rf on rf.event_id=p.event_id and year(rf.refund_date)=2025",
    "),",
    "movements as (",
    "",
    "select grp,contact,j,month(event_date) m,p2-charged_amount-(f2-fee) gain,charged_amount-fee loss,1 unit from future",
    "union all select grp,contact,j,month(refund_date),refunded-round(refunded*p2/charged_amount,2),-refunded,0 from future where refunded>0",
    "union all select grp,contact,j,month(view_date),-val,val,0 from future f join v on v.subscription_id=f.subscription_id and v.view_date between f.service_period_start and f.service_period_end",
    ")",
    ", factors as (select count(distinct a.user_id)/count(distinct f.user_id) weight from rollout a left join future f using(user_id)),",
    "monthlyflow as (select m,budget,sum((if(j<=if(stress=3,3,if(stress=1,1,12)),gain*lift,0)-loss*if(stress=2,0.2,0.05))*weight/100*if(stress in (80,90),stress/100,1)*if(pilot=0,1,case when month(contact)=1 then 0.5 when month(contact)>=6 then 1 else 0 end)) amount from movements cross join factors cross join cfg group by m,budget)",
    "select lpad(m::varchar,2,'0') period,amount,sum(amount) over(order by m) running,budget,running-budget net from monthlyflow order by m"
  ],
  "limitation": "Сценарий полного запуска на 6 434 клиентах: конверсия с 0,60% до 2,60%, уход +0,05 п.п., замена всех оставшихся оплат до декабря. Бюджет 95 000 ₽ резервируется сразу. Пилот охватывает половину январской группы, с июня добавляются только новые группы. Комиссии, потери рекламы и возвраты учтены. Сценарии не являются результатами эксперимента.",
  "fields": {
    "period": {
      "label": "Месяц",
      "unit": "text"
    },
    "amount": {
      "label": "За месяц",
      "unit": "rub"
    },
    "running": {
      "label": "Накоплено",
      "unit": "rub"
    },
    "budget": {
      "label": "Бюджет",
      "unit": "rub"
    },
    "net": {
      "label": "После затрат",
      "unit": "rub"
    }
  },
  "localFilters": [
    {
      "id": "launch",
      "label": "Запуск",
      "options": [
        {
          "value": "all",
          "label": "Полный с января"
        },
        {
          "value": "1",
          "label": "Пилот, расширение с июня"
        }
      ]
    },
    {
      "id": "lift",
      "label": "Прирост переходов",
      "options": [
        {
          "value": "all",
          "label": "+2 п.п."
        },
        {
          "value": "0",
          "label": "0 п.п."
        },
        {
          "value": "0.5",
          "label": "+0,5 п.п."
        },
        {
          "value": "1",
          "label": "+1 п.п."
        },
        {
          "value": "1.5",
          "label": "+1,5 п.п."
        },
        {
          "value": "1.65",
          "label": "+1,65 п.п."
        },
        {
          "value": "2.5",
          "label": "+2,5 п.п."
        },
        {
          "value": "3",
          "label": "+3 п.п."
        },
        {
          "value": "5",
          "label": "+5 п.п."
        }
      ]
    },
    {
      "id": "budget",
      "label": "Бюджет",
      "options": [
        {
          "value": "all",
          "label": "95 тыс. ₽"
        },
        {
          "value": "80000",
          "label": "80 тыс. ₽"
        },
        {
          "value": "90000",
          "label": "90 тыс. ₽"
        },
        {
          "value": "100000",
          "label": "100 тыс. ₽"
        },
        {
          "value": "115000",
          "label": "115 тыс. ₽"
        },
        {
          "value": "150000",
          "label": "150 тыс. ₽"
        },
        {
          "value": "200000",
          "label": "200 тыс. ₽"
        },
        {
          "value": "250000",
          "label": "250 тыс. ₽"
        },
        {
          "value": "300000",
          "label": "300 тыс. ₽"
        }
      ]
    },
    {
      "id": "stress",
      "label": "Условие",
      "options": [
        {
          "value": "all",
          "label": "Все оплаты до декабря"
        },
        {
          "value": "1",
          "label": "Одна оплата"
        },
        {
          "value": "3",
          "label": "До трёх оплат"
        },
        {
          "value": "80",
          "label": "Охват 80%"
        },
        {
          "value": "90",
          "label": "Охват 90%"
        },
        {
          "value": "2",
          "label": "Уход +0,2 п.п."
        }
      ]
    }
  ]
};
