@startuml C4_Container_Hotelio_ToBe
!include https://raw.githubusercontent.com/plantuml-stdlib/C4-PlantUML/master/C4_Container.puml

LAYOUT_WITH_LEGEND()

title Диаграмма контейнеров (C4 L2) — Целевая архитектура (To-Be) Hotelio

Person(client, "Клиент", "Ищет отели, просматривает отзывы, создаёт бронирования и применяет промокоды")

System_Boundary(hotelio, "Hotelio (Микросервисная платформа, To-Be)") {
    Container(api_gw, "API Gateway", "REST / HTTP", "Единая точка входа, маршрутизация запросов, базовая валидация, трассировка (trace_id)")

    Container(booking_svc, "Booking Service", "Java / Spring Boot", "Оркестрация создания бронирования, расчёт итоговой цены и скидки, идемпотентность")
    Container(user_svc, "User Service", "Java / Spring Boot", "Управление профилями, проверка активности пользователя и чёрного списка")
    Container(hotel_svc, "Hotel Service", "Java / Spring Boot", "Справочник отелей, валидация существования отеля для бронирования")
    Container(promo_svc, "PromoCode Service", "Java / Spring Boot", "Проверка действительности промокодов и их применимости к пользователю")
    Container(review_svc, "Review Service", "Java / Spring Boot", "Приём отзывов, расчёт и выдача рейтинга/репутации отеля")

    ContainerDb(booking_db, "Booking DB", "PostgreSQL", "Таблица: booking")
    ContainerDb(user_db, "User DB", "PostgreSQL", "Таблица: app_user")
    ContainerDb(hotel_db, "Hotel DB", "PostgreSQL", "Таблица: hotel")
    ContainerDb(promo_db, "PromoCode DB", "PostgreSQL", "Таблица: promo_code")
    ContainerDb(review_db, "Review DB", "PostgreSQL", "Таблица: review")
}

Rel(client, api_gw, "Выполняет запросы (поиск, отзывы, бронирование)", "HTTPS / REST")

Rel(api_gw, booking_svc, "Маршрутизирует запросы бронирования", "REST")
Rel(api_gw, user_svc, "Маршрутизирует запросы пользователей", "REST")
Rel(api_gw, hotel_svc, "Маршрутизирует запросы по отелям", "REST")
Rel(api_gw, promo_svc, "Маршрутизирует запросы по промокодам", "REST")
Rel(api_gw, review_svc, "Маршрутизирует запросы по отзывам", "REST")

Rel(booking_svc, user_svc, "Проверяет статус и чёрный список", "REST / gRPC")
Rel(booking_svc, hotel_svc, "Проверяет существование отеля", "REST / gRPC")
Rel(booking_svc, promo_svc, "Проверяет и применяет промокод", "REST / gRPC")
Rel(booking_svc, review_svc, "Проверяет рейтинг/репутацию отеля", "REST / gRPC")

Rel(booking_svc, booking_db, "Читает и записывает бронирования", "JDBC / SQL")
Rel(user_svc, user_db, "Читает и записывает пользователей", "JDBC / SQL")
Rel(hotel_svc, hotel_db, "Читает и записывает отели", "JDBC / SQL")
Rel(promo_svc, promo_db, "Читает и записывает промокоды", "JDBC / SQL")
Rel(review_svc, review_db, "Читает и записывает отзывы", "JDBC / SQL")

@enduml