#!/bin/bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

if [[ -n "${PROTO_DIR:-}" ]]; then
  PROTO_DIR="$(cd "${PROTO_DIR}" && pwd)"
elif [[ -f "${PROJECT_ROOT}/tasks/task2/booking.proto" ]]; then
  PROTO_DIR="${PROJECT_ROOT}/tasks/task2"
elif [[ -f "${SCRIPT_DIR}/../task2/booking.proto" ]]; then
  PROTO_DIR="$(cd "${SCRIPT_DIR}/../task2" && pwd)"
elif [[ -f "/app/booking.proto" ]]; then
  PROTO_DIR="/app"
else
  echo "❌ Не найден booking.proto"
  exit 1
fi

echo "🏁 Регрессионный тест до миграции Hotelio"

# Проверка соединения
echo "🧪 Проверка подключения к БД..."
nc -z -w 3 "$DB_HOST" "$DB_PORT"

# Загрузка фикстур
echo "🧪 Загрузка фикстур..."
PGPASSWORD="${DB_PASSWORD}" psql -h "${DB_HOST}" -p "${DB_PORT}" -U "${DB_USER}" "${DB_NAME}" < init-fixtures.sql

echo "🧪 Выполнение HTTP-тестов..."

pass() { echo "✅ $1"; }
fail() { echo "❌ $1"; exit 1; }

BASE="${API_URL:-http://localhost:8080}"

echo ""
echo "Тесты пользователей..."
# 1. Получение пользователя по ID
curl -sSf "${BASE}/api/users/test-user-1" | grep -q 'Alice' && pass "Получение test-user-1 по ID работает" || fail "Пользователь test-user-1 не найден"

# 2. Статус пользователя
curl -sSf "${BASE}/api/users/test-user-1/status" | grep -q 'ACTIVE' && pass "Статус test-user-1: ACTIVE" || fail "Неверный статус пользователя"

# 3. Блэклист
curl -sSf "${BASE}/api/users/test-user-1/blacklisted" | grep -q 'true' && pass "test-user-1 в блэклисте" || fail "Блэклист не работает"

# 4. Активность
curl -sSf "${BASE}/api/users/test-user-1/active" | grep -q 'true' && pass "test-user-1 активен" || fail "Активность не работает"

# 5. Авторизация
curl -sSf "${BASE}/api/users/test-user-1/authorized" | grep -q 'false' && pass "test-user-1 не авторизован (в блэклисте)" || fail "Авторизация работает неправильно"

# 6. VIP-статус
curl -sSf "${BASE}/api/users/test-user-3/vip" | grep -q 'true' && pass "test-user-3 — VIP-пользователь" || fail "VIP-статус не работает"

# 7. Авторизация: положительный кейс
curl -sSf "${BASE}/api/users/test-user-2/authorized" | grep -q 'true' && pass "test-user-2 авторизован" || fail "Авторизация (true) не работает"

echo ""
echo "Тесты отелей..."

# 1. Получение отеля по ID
curl -sSf "${BASE}/api/hotels/test-hotel-1" | grep -q 'Seoul' && pass "test-hotel-1 получен по ID" || fail "test-hotel-1 не найден"

# 2. Проверка operational
curl -sSf "${BASE}/api/hotels/test-hotel-1/operational" | grep -q 'true' && pass "test-hotel-1 работает" || fail "test-hotel-1 не работает"
curl -sSf "${BASE}/api/hotels/test-hotel-3/operational" | grep -q 'false' && pass "test-hotel-3 не работает" || fail "Статус работы test-hotel-3 некорректен"

# 3. Проверка fullyBooked
curl -sSf "${BASE}/api/hotels/test-hotel-2/fully-booked" | grep -q 'true' && pass "test-hotel-2 полностью забронирован" || fail "Статус fullyBooked test-hotel-2 неверен"

# 4. Поиск по городу
curl -sSf "${BASE}/api/hotels/by-city?city=Seoul" | grep -q 'Seoul' && pass "Поиск отелей в Сеуле работает" || fail "Поиск отелей в Сеуле не работает"

# 5. Топ-отели (по рейтингу, limit)
curl -sSf "${BASE}/api/hotels/top-rated?city=Seoul&limit=1" | grep -q 'Seoul' && pass "Топ-отели в Сеуле загружены" || fail "Топ-отели не найдены"

echo ""
echo "Тесты ревью..."

# 11. Отзывы по hotelId
curl -sSf "${BASE}/api/reviews/hotel/test-hotel-1" | grep -q 'Amazing experience' \
  && pass "Отзывы test-hotel-1 найдены" || fail "Отзывы test-hotel-1 не найдены"

# 12. Надёжный отель (>=10 отзывов и avgRating >= 4.0)
curl -sSf "${BASE}/api/reviews/hotel/test-hotel-1/trusted" | grep -q 'true' \
  && pass "test-hotel-1 признан надёжным" || fail "Надёжность test-hotel-1 не определена"

# 13. Сомнительный отель (мало отзывов/низкий рейтинг)
curl -sSf "${BASE}/api/reviews/hotel/test-hotel-3/trusted" | grep -q 'false' \
  && pass "test-hotel-3 НЕ признан надёжным (ожидаемо)" || fail "Надёжность test-hotel-3 некорректно определена"

echo ""
echo "Тесты промокодов..."

# 1. Получение промо по коду
curl -sSf "${BASE}/api/promos/TESTCODE1" | grep -q 'TESTCODE1' && pass "Промокод TESTCODE1 найден" || fail "Промокод TESTCODE1 не найден"

# 2. Проверка VIP промо — для VIP
curl -sSf "${BASE}/api/promos/TESTCODE-VIP/valid?isVipUser=true" | grep -q 'true' && pass "VIP-промо доступен VIP" || fail "VIP-промо НЕ доступен VIP"

# 3. Проверка VIP промо — для обычного
curl -sSf "${BASE}/api/promos/TESTCODE-VIP/valid?isVipUser=false" | grep -q 'false' && pass "VIP-промо недоступен обычному" || fail "VIP-промо доступен обычному"

# 4. Проверка обычного промо
curl -sSf "${BASE}/api/promos/TESTCODE1/valid" | grep -q 'true' && pass "Обычный промо доступен" || fail "Обычный промо недоступен"

# 5. Проверка истекшего промо
curl -sSf "${BASE}/api/promos/TESTCODE-OLD/valid" | grep -q 'false' && pass "Истекший промо недоступен" || fail "Истекший промо доступен"

# 6. Валидация промо для user-2 (обычного)
curl -sSf -X POST "${BASE}/api/promos/validate?code=TESTCODE1&userId=test-user-2" | grep -q 'TESTCODE1' && pass "POST /validate промо прошёл" || fail "POST /validate не прошёл"

echo ""
BOOKING_GRPC="${BOOKING_GRPC_ADDR:-booking-service:9090}"

echo ""
echo "Тесты бронирования (gRPC BookingService)..."

# 1. Создание бронирования без промокода
resp_no_promo=$(grpcurl -plaintext \
  -import-path "${PROTO_DIR}" -proto booking.proto \
  -d '{"user_id":"test-user-3","hotel_id":"test-hotel-1","promo_code":""}' \
  "${BOOKING_GRPC}" booking.BookingService/CreateBooking)

echo "$resp_no_promo" | grep -q '"hotelId": "test-hotel-1"' \
  && pass "gRPC CreateBooking (без промо) прошёл" \
  || fail "gRPC CreateBooking (без промо) не прошёл"

# 2. Создание бронирования с промокодом (в текущей реализации даёт 15% за HOTELIO15, иначе 10%)
resp_promo=$(grpcurl -plaintext \
  -import-path "${PROTO_DIR}" -proto booking.proto \
  -d '{"user_id":"test-user-2","hotel_id":"test-hotel-1","promo_code":"HOTELIO15"}' \
  "${BOOKING_GRPC}" booking.BookingService/CreateBooking)

echo "$resp_promo" | grep -q '"discountPercent": 15' \
  && pass "gRPC CreateBooking (HOTELIO15 -> 15%) прошёл" \
  || fail "gRPC CreateBooking (HOTELIO15) вернул неожиданную скидку"

# 3. Получение списка бронирований пользователя
list_resp=$(grpcurl -plaintext \
  --import-path "${PROTO_DIR}" -proto booking.proto \
  -d '{"user_id":"test-user-2"}' \
  "${BOOKING_GRPC}" booking.BookingService/ListBookings)

echo "$list_resp" | grep -q '"userId": "test-user-2"' \
  && pass "gRPC ListBookings вернул бронирования test-user-2" \
  || fail "gRPC ListBookings не вернул бронирования test-user-2"

# 4. Ошибка INVALID_ARGUMENT при пустом hotel_id
err_code=0
grpcurl -plaintext \
  -import-path "${PROTO_DIR}" -proto booking.proto \
  -d '{"user_id":"test-user-2","hotel_id":""}' \
  "${BOOKING_GRPC}" booking.BookingService/CreateBooking >/dev/null 2>grpc_err.txt || err_code=$?

grep -q 'InvalidArgument' grpc_err.txt \
  && pass "Отклонено: пустой hotel_id (InvalidArgument)" \
  || fail "Ожидался InvalidArgument при пустом hotel_id (exit=$err_code)"
echo "✅ Все HTTP-тесты пройдены!"