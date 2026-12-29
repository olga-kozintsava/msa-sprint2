# Отчёт о реализации федеративного GraphQL API (`task3`)

## 1. Резюме
Завершена реализация BFF-слоя и федеративного GraphQL API на базе **Apollo Federation** для проекта **Hotelio** (`apollo-gateway`, `booking-subgraph`, `hotel-subgraph`). Сохранены исходные контракты (`bookingsByUser`, `hotelsByIds`, `stars: Int`, `discountPercent: Int`), добавлен ACL на уровне запросов и полей, а также интеграции с внешними источниками и безопасные fallback-механизмы.

## 2. Внесённые изменения

* **`apollo-gateway/index.js` (BFF и проброс контекста)**
  * Реализован кастомный `BffForwardDataSource` (`RemoteGraphQLDataSource` + `willSendRequest`) для передачи заголовков `x-user-id`, `x-user-role` и `authorization` из входящего запроса в субграфы.
  * Настроена композиция субграфов `booking` (`:4001`) и `hotel` (`:4002`) через `IntrospectAndCompose`.
* **`booking-subgraph/index.js` (бронирования, интеграция и ACL)**
  * Исправлен вызов `buildSubgraphSchema` (передача объекта `{ typeDefs, resolvers }` вместо массива).
  * Заменены заглушки в `bookingsByUser` на вызов gRPC `BookingService.ListBookings` с fallback на PostgreSQL (`bookings`) и локальные моки при недоступности зависимостей.
  * Реализован ACL (`assertBookingAccess`): проверка `x-user-id` (`UNAUTHENTICATED`), запрет доступа к чужим бронированиям для `USER` (`FORBIDDEN`), доступ для `ADMIN`.
  * Добавлены резолверы полей `promoCode` и `discountPercent` с проверкой ACL и связка `Booking.hotel` → `Hotel` по `@key(fields: "id")`.
  * Добавлено структурированное логирование решений ACL (`[ACL] ALLOWED`, `[ACL] DENIED FORBIDDEN`, `[ACL] DENIED UNAUTHENTICATED`).
* **`hotel-subgraph/index.js` (справочник отелей и федерация)**
  * Исправлен вызов `buildSubgraphSchema`.
  * Реализованы `hotelsByIds` и `Hotel.__resolveReference` с обращением к внешнему REST API (`EXTERNAL_HOTEL_API_URL`), in-memory кэшированием и fallback-данными.

## 3. Проверка и артефакты (`task3/results/`)
* **Инфраструктура:** запуск всех трёх контейнеров в сети `hotelio-net` (`docker compose up -d --build`), фиксация статусов в `docker-ps.txt`.
* **Успешный вызов (`success-query.png`):** запрос `bookingsByUser(userId: "user-1")` с `x-user-id: user-1` через `:4000` возвращает бронирования и вложенный `hotel { id name city stars }`.
* **Отказ по ACL (`acl-deny.png`):** тот же запрос с `x-user-id: user-2` возвращает ошибку `FORBIDDEN`.
* **Логи (`booking-subgraph.log`):** выгрузка логов только `booking-subgraph` после двух проверочных запросов.

## 4. Ограничения и допущения стенда
* Fallback на БД/моки в `booking-subgraph` и кэш/fallback в `hotel-subgraph` оставлены для устойчивой проверки в изолированном окружении.
* Полноценная верификация подписи токенов и централизованный auth-слой вынесены за рамки текущей задачи (в шлюзе используются заголовки `x-user-id` и `x-user-role`).