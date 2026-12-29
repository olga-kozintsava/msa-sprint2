# Описание изменений и решений — task4

## 1. Контекст и цель
В рамках поэтапной миграции **Hotelio** (паттерн Strangler Fig) в задании `task4` выполнена контейнеризация Go-сервиса `booking-service`, подготовлен Helm-чарт с окружениями `staging` и `prod`, настроен локальный CI/CD-пайплайн (`.gitlab-ci.yml` для `gitlab-ci-local`) и проверена работа Service Discovery через DNS внутри Minikube.

## 2. Внесённые изменения

### 2.1. Сервис `booking-service` (Go + Docker)
* **Эндпоинты и фича-флаг (`booking-service/main.go`):**
  * Реализован HTTP-сервер на порту `:8080`.
  * Добавлен маршрут `/ping` (возвращает `pong`).
  * Добавлен условный маршрут `/feature` (возвращает `Feature X is enabled!`), который регистрируется только при `ENABLE_FEATURE_X=true`.

### 2.2. Helm-чарт (`helm/booking-service/`)
* **Сохранение параметризации шаблонов:**
  * В `templates/deployment.yaml` и `templates/service.yaml` сохранены `{{ .Release.Name }}`, `{{ .Chart.Name }}` и `{{ .Values.service.type }}`.
* **Deployment (`templates/deployment.yaml`):**
  * Подключены `image.name`, `image.tag` и `imagePullPolicy` (по умолчанию `Never` для локальных образов Minikube).
  * Добавлены переменные окружения: `ENABLE_FEATURE_X` (из `.Values.featureX.enabled`) и список `.Values.env`.
  * Добавлены `resources` (`requests` и `limits`), а также `livenessProbe` и `readinessProbe` по пути `/ping` на `targetPort`.
* **Service (`templates/service.yaml`):**
  * Тип `ClusterIP` (через `values`), проброс `port: 80` → `targetPort: 8080`.
* **Профили окружений:**
  * `values-staging.yaml`: `replicaCount: 1`, `featureX.enabled: true`, `APP_ENV=staging`, базовые лимиты ресурсов.
  * `values-prod.yaml`: `replicaCount: 2`, `featureX.enabled: false`, `APP_ENV=prod`, повышенные лимиты ресурсов.

### 2.3. CI/CD пайплайн (`.gitlab-ci.yml`)
* Настроены 4 стадии для запуска через `gitlab-ci-local`:
  1. `build`: `docker build -t booking-service:latest ./booking-service`.
  2. `test`: запуск контейнера с `ENABLE_FEATURE_X=true`, проверка `/ping` (`pong`) и `/feature` (`Feature X is enabled!`), остановка контейнера через `trap`.
  3. `deploy`: загрузка образа в кластер через `minikube image load` и вызов `helm upgrade --install` с выбранным `values-*.yaml`.
  4. `tag`: создание git-тега с timestamp (`release-YYYYMMDD-HHMMSS`).

## 3. Архитектурные решения и компромиссы
* **Локальный образ и `imagePullPolicy: Never`:** выбрано для работы в офлайн/локальном Minikube без внешнего registry. Компромисс: при обновлении кода обязательно повторять `minikube image load` перед `helm upgrade`, иначе под продолжит использовать старый слой.
* **Пробы по `/ping`:** упрощённый health-check подходит для учебного стенда; в продакшене для `readinessProbe` целесообразно отделять готовность зависимостей (БД/брокер) от живости процесса.
* **Фича-флаг через `ENABLE_FEATURE_X`:** позволяет безопасно проверять разное поведение между `staging` и `prod` без пересборки образа.
