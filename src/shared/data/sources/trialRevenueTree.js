export default {
  "label": "Источники чистой выручки в 2025 году",
  "sources": [
    "pl_control.parquet",
    "price_history.parquet"
  ],
  "sql": [
    "WITH amounts AS (",
    " SELECT sum(net_revenue)::DOUBLE AS net,",
    " sum(revenue_subscriptions-refunds)::DOUBLE AS svod,",
    " sum(revenue_ads)::DOUBLE AS avod,sum(revenue_rentals)::DOUBLE AS tvod,",
    " sum(revenue_partners)::DOUBLE AS b2b",
    " FROM read_parquet('pl_control.parquet') WHERE year(period)=2025",
    "), prices AS (",
    " SELECT max(price) FILTER(WHERE plan_id='PL1' AND billing_period='Месяц')::DOUBLE AS pl1,",
    " max(price) FILTER(WHERE plan_id='PL2' AND billing_period='Месяц')::DOUBLE AS pl2,",
    " max(price) FILTER(WHERE plan_id='PL2' AND billing_period='Год')::DOUBLE AS annual",
    " FROM read_parquet('price_history.parquet')",
    " WHERE valid_from<=DATE '2025-03-01' AND (valid_to IS NULL OR valid_to>=DATE '2025-03-01')",
    ")",
    "SELECT n.node,n.parent,n.label,n.value,n.node_order,n.description,'rub' AS unit,n.category",
    "FROM amounts CROSS JOIN prices CROSS JOIN LATERAL (VALUES",
    " ('net',NULL,'Чистая выручка',net,0,'100% чистой выручки','total'),",
    " ('svod','net','Прямые подписки',svod,0,concat(round(100*svod/nullif(net,0),1),'% чистой выручки, за вычетом возвратов'),'intermediate'),",
    " ('avod','net','Реклама (AVOD)',avod,1,concat(round(100*avod/nullif(net,0),1),'% чистой выручки'),'intermediate'),",
    " ('tvod','net','Аренда (TVOD)',tvod,2,concat(round(100*tvod/nullif(net,0),1),'% чистой выручки'),'intermediate'),",
    " ('b2b','net','Партнёрские B2B2C',b2b,3,concat(round(100*b2b/nullif(net,0),1),'% чистой выручки'),'intermediate'),",
    " ('pl1','svod','Базовый · месяц',pl1,0,'Цена с 01.03.2025, ₽/мес. Не доля выручки.','auxiliary'),",
    " ('pl2','svod','Премиум · месяц',pl2,1,'Цена с 01.03.2025, ₽/мес. Не доля выручки.','auxiliary'),",
    " ('pl2a','svod','Премиум · год',annual,2,'Цена с 01.03.2025, ₽/год. Не доля выручки.','auxiliary')",
    ") n(node,parent,label,value,node_order,description,category)"
  ],
  "grain": "Узел дерева",
  "dateRole": "2025 год, цена на 01.03.2025",
  "filters": [],
  "limitation": "Контроль PL_Control; возвраты отнесены к прямым подпискам. Цены не компоненты суммы, а справочные величины. Фиксированный срез презентации. Глобальный период и прочие глобальные фильтры не применяются.",
  "fields": {
    "node": {
      "label": "ID узла",
      "unit": "text"
    },
    "parent": {
      "label": "ID родителя",
      "unit": "text"
    },
    "label": {
      "label": "Показатель",
      "unit": "text"
    },
    "value": {
      "label": "Значение",
      "unit": "rub"
    },
    "node_order": {
      "label": "Порядок",
      "unit": "number"
    },
    "description": {
      "label": "Методика / доля",
      "unit": "text"
    },
    "unit": {
      "label": "Единица",
      "unit": "text"
    },
    "category": {
      "label": "Тип узла",
      "unit": "text"
    }
  }
};
