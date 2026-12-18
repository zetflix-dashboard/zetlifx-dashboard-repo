export default {
  "label": "Регистрации и дальнейшие действия 2025",
  "sources": [
    "users.parquet",
    "trials.parquet",
    "subscriptions.parquet"
  ],
  "sql": [
    "WITH people AS (",
    " SELECT user_id FROM read_parquet('users.parquet')",
    " WHERE NOT is_test AND account_type='Прямой пользователь' AND year(registration_date)=2025",
    "), activities AS (",
    " SELECT p.user_id,",
    " EXISTS(SELECT 1 FROM read_parquet('trials.parquet') t WHERE t.user_id=p.user_id AND t.trial_start_date<=DATE '2025-12-31') AS starts_trial,",
    " EXISTS(SELECT 1 FROM read_parquet('subscriptions.parquet') s WHERE s.user_id=p.user_id AND s.plan_id IN ('PL1','PL2') AND s.start_reason='Конверсия пробного периода' AND s.start_date<=DATE '2025-12-31') AS after_trial,",
    " EXISTS(SELECT 1 FROM read_parquet('subscriptions.parquet') s WHERE s.user_id=p.user_id AND s.plan_id IN ('PL1','PL2') AND s.start_reason='Подписка без пробного периода' AND s.start_date<=DATE '2025-12-31') AS direct",
    " FROM people p",
    "), totals AS (",
    " SELECT count(*)::INTEGER AS registrations,",
    " count(*) FILTER(WHERE starts_trial)::INTEGER AS trial,",
    " count(*) FILTER(WHERE NOT starts_trial)::INTEGER AS no_trial,",
    " count(*) FILTER(WHERE starts_trial AND after_trial)::INTEGER AS converted,",
    " count(*) FILTER(WHERE starts_trial AND NOT after_trial)::INTEGER AS unconverted,",
    " count(*) FILTER(WHERE NOT starts_trial AND direct)::INTEGER AS direct_sub,",
    " count(*) FILTER(WHERE NOT starts_trial AND NOT direct)::INTEGER AS no_action",
    " FROM activities",
    ")",
    "SELECT n.* FROM totals CROSS JOIN LATERAL (VALUES",
    " ('reg',NULL,'Зарегистрировались',registrations,0,'Все прямые нетестовые регистрации 2025'),",
    " ('trial','reg','Начали пробу',trial,0,concat(round(100.0*trial/nullif(registrations,0),1),'% регистраций')),",
    " ('no_trial','reg','Не начали пробу',no_trial,1,concat(round(100.0*no_trial/nullif(registrations,0),1),'% регистраций')),",
    " ('converted','trial','Создали подписку',converted,0,concat(round(100.0*converted/nullif(trial,0),1),'% начавших пробу')),",
    " ('unconverted','trial','Не создали подписку',unconverted,1,concat(round(100.0*unconverted/nullif(trial,0),1),'% начавших пробу')),",
    " ('direct','no_trial','Создали подписку',direct_sub,0,concat(round(100.0*direct_sub/nullif(no_trial,0),1),'% не начавших пробу')),",
    " ('inactive','no_trial','Не создали подписку',no_action,1,concat(round(100.0*no_action/nullif(no_trial,0),1),'% не начавших пробу, ',round(100.0*no_action/nullif(registrations,0),1),'% всех регистраций'))",
    ") n(node,parent,label,value,node_order,description)"
  ],
  "grain": "Узел дерева",
  "dateRole": "Регистрация 2025; действия по 31.12.2025",
  "filters": [],
  "limitation": "Это наличие пробы и создание подписки, не успешная оплата. Декабрьские регистрации имеют меньше наблюдаемого времени; отсутствие действия до среза не доказывает отказ. Фиксированный срез презентации. Глобальный период и прочие глобальные фильтры не применяются.",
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
      "unit": "users"
    },
    "node_order": {
      "label": "Порядок",
      "unit": "number"
    },
    "description": {
      "label": "Методика / доля",
      "unit": "text"
    }
  }
};
