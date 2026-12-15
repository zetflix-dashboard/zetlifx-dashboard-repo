# C59 — Operating Profit Tree

Как доходные драйверы и расходы формируют операционную прибыль компании?

Реализация baseline по `zetflix_profit_tree_spec.md` v1.0 от 15.12.2026.
По прямому поручению заказчика C01 удалён, новая модель подключена к C59,
вопреки предложению MD сохранить C59 и внедрить модель в C01.
Источник `profitTreeFull`; прежний `homeworkProfitTree` не изменён.
Контракт `tree/dependency`, общая отрисовка сверху вниз, глобальные KPI и макет сохранены.
Сценарии из §4 спецификации — отдельная будущая работа; здесь только факты.

## Поля и структура

Одна строка — один визуальный экземпляр узла за выбранный период:
`node`, `parent`, `label`, `value`, `unit`, `operator`, `node_order`,
`description`, `formula`, `category`. 84 узла, 81 расчётная метрика.
Единственный корень `op`; порядок братьев начинается с 0.
TVOD показан дважды, retail volume — трижды с уникальными ID,
одинаковыми значениями и без повторного суммирования.
Оператор задаёт родитель; он отображается между дочерними блоками.
Формулы и определения доступны в tooltip и таблице, не исполняются renderer.
Процентные множители нормализуются делением на 100 в formula.

```text
op [-]: net, costs
  net [+]: svod_net, avod, tvod, partner
    svod_net [-]: svod_gross, refunds_total
      svod_gross [*]: arpu_period, unique_paying
        arpu_period [*]: arpu_month, avg_paid_months
          arpu_month [+]: pl1_contribution, pl2_contribution
            pl1_contribution [*]: arpu_pl1, share_pl1
            pl2_contribution [*]: arpu_pl2, share_pl2
              arpu_pl2 [+]: pl2_month_contribution, pl2_annual_contribution
                pl2_month_contribution [*]: arpu_pl2_month, share_pl2_month
                pl2_annual_contribution [*]: arpu_pl2_annual, share_pl2_annual
        unique_paying [+]: existing, new, returned
          new [+]: first_trial, first_no_trial
          returned [*]: inactive_base, react_rate
      refunds_total [*]: refund_count, refund_avg
    avod [*]: ecpm_unit, sold_impressions
      sold_impressions [*]: available_impressions, fill_rate
        available_impressions [*]: pl1_viewers, impressions_per_viewer
          impressions_per_viewer [*]: ad_load, hours_per_viewer
    tvod [*]: rent_aov, rentals_count
      rentals_count [*]: rentals_per_buyer, unique_rental_buyers
    partner [*]: partner_arpu, partner_units
      partner_units [*]: unique_partner_subs, avg_billed_months
  costs [+]: cor, opex
    cor [+]: content_cost, cdn, store_comm, payment_fees
      content_cost [+]: rental_licensor_cost, content_amort
        rental_licensor_cost [*]: tvod_cost, licensor_rate
        content_amort [+]: amort_licensed, amort_original
      cdn [*]: cdn_capacity, cdn_unit_cost
      store_comm [+]: apple_comm, google_comm
        apple_comm [*]: apple_sales, apple_rate
          apple_sales [*]: retail_volume_apple, apple_share
        google_comm [*]: google_sales, google_rate
          google_sales [*]: retail_volume_google, google_share
      payment_fees [*]: card_sales, acquiring_rate
        card_sales [*]: retail_volume_card, card_share
    opex [+]: support, marketing_spend, development, admin
      support [*]: support_capacity, support_unit_cost
```

## Расчёт и ограничения

- Поддерживается только период: целые календарные месяцы 2024–2025,
  от первого дня включительно до конца последнего месяца включительно.
  Компания целиком: регион, устройство, тариф и канал не применяются к несегментируемым расходам.
- `clean_users`: `users.is_test=false`. Для подписок дополнительно прямой account_type,
  PL1/PL2; события только успешные и не тестовые. Проверены user/plan/channel
  между подпиской и событием. Аренда, возвраты и просмотры исключают тестовых через ключи фактов.
- `recognized_all`: одна единица — event_id × месяц признания.
  Месячное списание целиком в event_date month; годовое — 12 долей
  `CAST(round(charged_amount/12,2) AS DECIMAL(18,2))` начиная с service_period_start month.
  История не фильтруется по выбранному P до разворачивания, carry-in сохраняется.
  Даты годового service period проверены: конец = начало + год − день;
  event_date совпадает с service_period_start на текущем снимке.
- N — distinct признанные плательщики за весь P; M — число единиц признания.
  Gross ARPU for Selected Period = R/N; Weighted Monthly ARPU = R/M;
  Avg. Paid Months = M/N. Это специальные метрики дерева, не нормативный EOM ARPU.
  Тарифные вклады и доли взвешены M, PL2 monthly/annual — M2.
  Никакого усреднения месячных distinct или арифметического среднего тарифных цен.
- Классификация уникальна на P: Existing — действующая подписка перед началом P
  или признание carry-in; затем New — без прежней платной истории; иначе Returned.
  История включает старые подписки и первую подписку с признаком старой базы/возврата,
  а не только первую наблюдаемую оплату. Последующая реактивация New внутри P
  не делает его Returned. Eligible inactive base включает и не вернувшихся.
  Первая успешная оплата связывается с её trial_id, тем же user/subscription,
  is_converted, start_reason и окончанием trial. Конфликтов на текущем снимке нет.
- SVOD refunds положительны и вычитаются один раз по refund_date,
  включая платежи прошлых месяцев. Refund count — distinct refund_id.
- Реклама: доход/проданные показы из ad_revenue, доступные показы из ad_inventory;
  distinct PL1 viewers и часы — clean viewing_daily, Подписка и Пробный период,
  включая просмотры с нулевыми показами. eCPM / 1000 — RUB/impression, не цена тысячи.
- TVOD — цена покупки по локальной дате rental_datetime; licensor cost из
  licensor_share_amount. Unique buyers — distinct за P, включая допустимых партнёрских пользователей.
- PL3 — начисления partner_settlements по месяцу доступа, не дате оплаты.
  Billed units — сумма billed_subscribers; distinct subscribers — пересечение
  интервалов subscriptions с месяцем (end_date включительно), без тестовых.
- Амортизация — content_amortization.amortization_amount с origin из content_titles,
  отдельно Лицензия/Оригинал; без повторного расчёта графика или платежей за контент.
- Комиссионная база — полные успешные оплаты по event_date + rentals.price
  по дате покупки, без вычета refunds, PL3 и AVOD. Годовой платёж включён целиком:
  retail volume не равен признанным SVOD + TVOD. Комиссии магазинов — суммы
  фактических store_commission; ставки взвешены валовыми продажами.
  App Store 30%, Google Play 15%, карта 1,8% подтверждены billing_channels и фактами.
  Эквайринг — сумма округлённых до копейки комиссий отдельных операций сайта;
  точная ставка преобразована в DECIMAL до умножения. Магазины не платят эквайринг второй раз.
- CDN и Support — фактические пулы; ставки = сумма pool_amount / сумма capacity_quantity.
  Мощность не подменяется driver_total, расходы не растут автоматически от просмотров.
  Support capacity — account-months, не уникальные пользователи. Маркетинг — marketing_spend.spend;
  разработка/управление — соответствующие cost_pools. Нет повторного добавления аллокаций.
- Суммы денег — DECIMAL до конечного числового значения; доли/средние не округляются
  перед вычислениями. Нулевые аддитивные объёмы = 0, отношения без знаменателя = NULL.
  При нулевой группе вклад = 0, ставка NULL; произведение с NULL неприменимо.
  Неизвестные единицы отображаются допустимым number с точной единицей в description.
  PL_Control используется только в независимой проверке, не в источнике дерева.

## Фактически выполненная числовая проверка

На Parquet репозитория выполнены независимые запросы в DuckDB.
456/456 сравнений (19 денежных полей × 24 месяца) совпали с PL_Control:
каждая delta = 0.00 RUB, tolerance = 0.01 RUB. Дополнительно 76/76 сравнений
за 2024, 2025, 2024–2025 и январь–март 2025 совпали с суммой месячных контролей.
Никаких балансирующих поправок или произвольного расширения допуска.

Соответствие проверенных полей:

| PL_Control            | Метрика дерева       |
| --------------------- | -------------------- |
| revenue_subscriptions | svod_gross           |
| revenue_partners      | partner              |
| revenue_rentals       | tvod                 |
| revenue_ads           | avod                 |
| refunds               | refunds_total        |
| net_revenue           | net                  |
| content_amortization  | content_amort        |
| rental_licensor_share | rental_licensor_cost |
| video_delivery        | cdn                  |
| store_commissions     | store_comm           |
| payment_fees          | payment_fees         |
| cost_of_revenue       | cor                  |
| gross_profit          | net − cor            |
| support               | support              |
| marketing             | marketing_spend      |
| product_development   | development          |
| admin                 | admin                |
| operating_expenses    | opex                 |
| operating_profit      | op                   |

Месячный контроль: в колонке «Δ всех 19» указан общий результат каждого из
19 сравнений данного месяца; у каждой статьи нулевая дельта, в том числе у OP.

| Период           | OP рассчитано, RUB | OP контроль, RUB | Δ всех 19, RUB | Допуск, RUB | Статус     |
| ---------------- | -----------------: | ---------------: | -------------: | ----------: | ---------- |
| 2024-01          |         -328649.07 |       -328649.07 |           0.00 |        0.01 | 19/19 PASS |
| 2024-02          |         -317661.53 |       -317661.53 |           0.00 |        0.01 | 19/19 PASS |
| 2024-03          |         -365895.40 |       -365895.40 |           0.00 |        0.01 | 19/19 PASS |
| 2024-04          |         -407860.12 |       -407860.12 |           0.00 |        0.01 | 19/19 PASS |
| 2024-05          |         -338238.22 |       -338238.22 |           0.00 |        0.01 | 19/19 PASS |
| 2024-06          |         -417657.82 |       -417657.82 |           0.00 |        0.01 | 19/19 PASS |
| 2024-07          |         -384877.19 |       -384877.19 |           0.00 |        0.01 | 19/19 PASS |
| 2024-08          |         -270404.76 |       -270404.76 |           0.00 |        0.01 | 19/19 PASS |
| 2024-09          |         -147053.28 |       -147053.28 |           0.00 |        0.01 | 19/19 PASS |
| 2024-10          |          -80618.80 |        -80618.80 |           0.00 |        0.01 | 19/19 PASS |
| 2024-11          |           31453.63 |         31453.63 |           0.00 |        0.01 | 19/19 PASS |
| 2024-12          |          116657.72 |        116657.72 |           0.00 |        0.01 | 19/19 PASS |
| 2025-01          |           94727.14 |         94727.14 |           0.00 |        0.01 | 19/19 PASS |
| 2025-02          |          337109.94 |        337109.94 |           0.00 |        0.01 | 19/19 PASS |
| 2025-03          |          315535.84 |        315535.84 |           0.00 |        0.01 | 19/19 PASS |
| 2025-04          |        -3187137.26 |      -3187137.26 |           0.00 |        0.01 | 19/19 PASS |
| 2025-05          |        -1795818.64 |      -1795818.64 |           0.00 |        0.01 | 19/19 PASS |
| 2025-06          |         -868590.33 |       -868590.33 |           0.00 |        0.01 | 19/19 PASS |
| 2025-07          |         1291389.25 |       1291389.25 |           0.00 |        0.01 | 19/19 PASS |
| 2025-08          |         1017443.83 |       1017443.83 |           0.00 |        0.01 | 19/19 PASS |
| 2025-09          |         1179025.91 |       1179025.91 |           0.00 |        0.01 | 19/19 PASS |
| 2025-10          |          798822.29 |        798822.29 |           0.00 |        0.01 | 19/19 PASS |
| 2025-11          |         1154831.54 |       1154831.54 |           0.00 |        0.01 | 19/19 PASS |
| 2025-12          |         1149088.03 |       1149088.03 |           0.00 |        0.01 | 19/19 PASS |
| 2024-01..2024-12 |        -2910804.84 |      -2910804.84 |           0.00 |        0.01 | 19/19 PASS |
| 2025-01..2025-12 |         1486427.54 |       1486427.54 |           0.00 |        0.01 | 19/19 PASS |
| 2024-01..2025-12 |        -1424377.30 |      -1424377.30 |           0.00 |        0.01 | 19/19 PASS |
| 2025-01..2025-03 |          747372.92 |        747372.92 |           0.00 |        0.01 | 19/19 PASS |

Округление годовых долей подтверждено отдельно: без покомпонентного округления
расхождение subscription revenue с контролем возрастает от +0.25 RUB в марте
до +3.243333 RUB в декабре 2025. После округления каждой доли все месяцы совпадают.
Эквайринг по операциям также совпадает до копейки.

Проверены все внутренние тождества на полной выходной точности за 28 периодов
(24 месяца + 4 агрегата), доли 0–100%, одинаковые повторные значения, связи,
уникальные ID, sibling order, отсутствие NaN/Infinity и пустой период за пределами снимка.
В пустом периоде структура сохраняется, факты равны 0, отношения — NULL;
историческая inactive base остаётся исторической базой, а не событием в P.

Проверки PK: 16 таблиц, дубликатов/NULL ключей нет. Основные FK и совпадение
user/plan/channel событий с подписками — без ошибок; unmatched titles нет.
Пулы всех 9 категорий сверены по 24 месяцам с деталями, расхождений нет.
Положительные CDN/Support имеют положительную мощность.
Рекламные available/sold и доходы, PL3 units/rate/amount по partner × month,
валовые продажи и комиссии store_settlements по channel × month совпадают.
Проверены фактические ставки комиссий событий/аренд, доля правообладателей,
исключение отказов/тестовых, цены до/после марта 2025 и тарифные суммы.
Классификация N сходится, trial-конфликтов нет. За 2024–2025:
N=30989, Existing=7995, New=21086 (trial=16675, no trial=4411), Returned=1908.
Carry-in до 2024: 3442 единицы, 1144465.00 RUB.
Перекрывающихся user × recognition month на снимке не обнаружено;
определение M сохраняет события и допускает их в будущих снимках.
Возвраты в месяце после оплаты: 280 записей за выбранный полный период.

## Управление и проверка UI

Начальная глубина 2, на мобильном сначала корень. Щелчок раскрывает ветку;
«Раскрыть всё», «Свернуть всё», выбор ветки, масштаб, Ctrl/⌘ + колесо,
перетаскивание и «Вписать дерево» используют штатное управление.
84 узла в полном раскрытии требуют увеличения/перемещения для чтения;
полные названия, формулы и специальные единицы доступны в подсказке и таблице.
Сохранённые пространства продолжают ссылаться на C59; карточки удалённого C01
обрабатываются штатным механизмом отсутствующего графика, автоматической миграции макета нет.

Проверки кода и браузера фиксируются в PR отдельно от числовой сверки.
