# Описание изменений и решений — task5 (Istio Service Mesh)

## 1. Контекст и цель

В рамках финального этапа миграции **Hotelio** (`task5`) для Go-сервиса `booking-service` настроен **Istio Service Mesh** в локальном кластере Minikube с включённой автоматической sidecar-инъекцией (`istio-injection=enabled` в `default` namespace). Реализованы канареечный релиз (`90/10`), маршрутизация по фича-флагу (`X-Feature-Enabled: true`), механизмы устойчивости (`retries`, `connectionPool`, `outlierDetection`) и проверка через готовые скрипты.

## 2. Внесённые изменения и артефакты (`task5/results/`)

* **`values-v1.yaml` и `values-v2.yaml`** — раздельные конфигурации версий сервиса:
  * `v1` (основная): `replicaCount: 2`, `SERVICE_VERSION: "v1"`, `ENABLE_FEATURE_X: "false"`, `imagePullPolicy: Never`.
  * `v2` (канареечная): `replicaCount: 1`, `SERVICE_VERSION: "v2"`, `ENABLE_FEATURE_X: "true"`, `imagePullPolicy: Never`.
* **`destination-rule.yaml`** — `DestinationRule` (`booking-service-dr`) с подмножествами `v1` и `v2` (по метке `version`), ограничениями пула соединений (`connectionPool`) и **Circuit Breaking** через `outlierDetection` (`consecutive5xxErrors: 2`, `interval: 5s`, `baseEjectionTime: 15s`, `maxEjectionPercent: 100`).
* **`virtual-service.yaml`** — `Gateway` (`booking-gateway` на порту `80` для `istio-ingressgateway`) и два `VirtualService` (`booking-service-ingress-vs` для внешнего шлюза и `booking-service-mesh-vs` для внутрикластерного `mesh`):
  * приоритетное правило по заголовку `x-feature-enabled: "true"` → 100% на `v2`;
  * базовое распределение 90% на `v1` и 10% на `v2`;
  * `retries` (`attempts: 3`, `perTryTimeout: 2s`, `retryOn: 5xx,reset,connect-failure,refused-stream`).
* **`envoy-filter.yaml`** — `EnvoyFilter` (`feature-flag-header-filter` в `istio-system`) с Lua-обработчиком запроса, проставляющим служебный заголовок `x-istio-route-v2: "true"` при `x-feature-enabled: "true"`.

## 3. Исправления при применении манифестов

1. **API-версия `EnvoyFilter`:** заменён `networking.istio.io/v1alpha1` на `networking.istio.io/v1alpha3`, так как CRD в установленной версии Istio зарегистрирован в `v1alpha3`.
2. **Wildcard-хост для `mesh`:** устранён отказ admission webhook (`wildcard host * is not allowed for virtual services bound to the mesh gateway`) за счёт разделения на `booking-service-ingress-vs` (`hosts: ["*"]`, `gateways: ["booking-gateway"]`) и `booking-service-mesh-vs` (`hosts: ["booking-service"]`, `gateways: ["mesh"]`).

## 4. Архитектурные решения и ограничения

* **Fallback через `outlierDetection` + `retries`:** в Istio HTTP-маршрутизации нет отдельного «весового fallback» в одном блоке `route`, поэтому защита от деградации `v1` реализована связкой повторных запросов и выбивания нездоровых эндпоинтов из пула.
* **Чувствительность `EnvoyFilter`:** Lua-патч привязан к цепочке фильтров `ingressgateway`; если конкретная версия Envoy отклоняет `subFilter`, маршрутизация по заголовку в `VirtualService` остаётся рабочей.
* **Локальные образы (`imagePullPolicy: Never`):** требуют повторного `minikube image load` после пересборки `booking-service`.

## 5. Проверка

Доступ к шлюзу открывался через `kubectl port-forward -n istio-system svc/istio-ingressgateway 9090:80`, после чего выполнены и сохранены результаты проверок:

* `check-istio.sh` — проверка подов в `istio-system`, метки `istio-injection=enabled` и наличия Envoy sidecar в подах `booking-service`.
* `check-canary.sh` — 100 запросов к `/ping` для оценки распределения ~90% `v1` / ~10% `v2`.
* `check-fallback.sh` — проверка поведения при ошибках / остановке пода с учётом `retries` и `outlierDetection`.
* `check-feature-flag.sh` — проверка маршрутизации на `v2` при передаче заголовка `X-Feature-Enabled: true`.