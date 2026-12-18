export default {
  "label": "Как часто зрители Базового переходят на Премиум",
  "grain": "Есть ли устойчивое преимущество сегмента в обоих годах? Размеры групп и интервалы доступны в таблице.",
  "dateRole": "Фиксированный период исследования 2024-2025. Общий фильтр дат не применяется.",
  "filters": [],
  "sources": [
    "ad_inventory.parquet",
    "ad_revenue.parquet",
    "billing_channels.parquet",
    "billing_events.parquet",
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
    ")",
    ", cfg as (select coalesce(try_cast(? as int),7) horizon),",
    "groupset as (select yr,case when horizon=7 then if(exists(select 1 from pay p where p.user_id=a.user_id and p.plan_id='PL2' and p.event_date<a.sent),'Был Премиум','Без Премиума') else case when ads30<30 then '1-29' when ads30<60 then '30-59' when ads30<90 then '60-89' else '90+' end end segment,if(horizon=7,nowup,laterup) hit from mail a cross join cfg where due+if(horizon=7,7,89)<=date '2025-12-31'),",
    "rates as (select yr,segment,count(*) n,sum(hit) h,h/n r,(r+1.9208/n)/(1+3.8416/n) mid,1.96*sqrt(r*(1-r)/n+0.9604/n/n)/(1+3.8416/n) halfwidth,concat(h,' / ',n,printf(' (%.2f–%.2f%%)',100*(mid-halfwidth),100*(mid+halfwidth))) sampleinfo from groupset group by yr,segment)",
    "select segment,100*a.r previousYear,100*b.r recent,a.sampleinfo sampleOld,b.sampleinfo sampleNew from rates a join rates b using(segment) where a.yr=2024 and b.yr=2025 order by segment"
  ],
  "limitation": "История оплат до отбора и переход при продлении с окном +7 дней. Для рекламных мест за 30 дней оцениваем переходы за 90 дней. Только полные окна. Интервалы Уилсона.",
  "fields": {
    "segment": {
      "label": "Сегмент",
      "unit": "text"
    },
    "previousYear": {
      "label": "2024",
      "unit": "percent"
    },
    "recent": {
      "label": "2025",
      "unit": "percent"
    },
    "sampleOld": {
      "label": "2024 переходы / база и 95% ДИ",
      "unit": "text"
    },
    "sampleNew": {
      "label": "2025 переходы / база и 95% ДИ",
      "unit": "text"
    }
  },
  "localFilters": [
    {
      "id": "segment",
      "label": "Разрез и окно",
      "options": [
        {
          "value": "all",
          "label": "История PL2, продление +7 дней"
        },
        {
          "value": "90",
          "label": "Рекламные места, 90 дней"
        }
      ]
    }
  ]
};
