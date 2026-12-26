# Project Manager — управление проектами, сроками и людьми

Репозиторий: https://github.com/elistratovalexey/PROJECT · Релизы: https://github.com/elistratovalexey/PROJECT/releases

Мультиплатформенно: **Ubuntu/Windows** (браузер + Electron) и **Android** (Expo/React Native).
Один backend (Node.js + SQLite), один REST API, три клиента.

## Возможности
- Дерево проектов и подпроектов, жёсткие сроки (deadline), приоритеты.
- 12 этапов: конструирование, заказ комплектующих (длинный/короткий срок), материалы,
  изготовление, сборка, тестирование, транспортировка, монтаж, ПНР, ПО, акт сдачи.
- Зависимости FS/SS/FF/SF с задержкой (lag), проверка циклов.
- Люди и отделы: конструктор, слесарь, монтажник, закупщик, электронщик, программист, технолог.
- **CPM** (критический путь, резервы) + **выравнивание ресурсов** (serial SGS, суточная ёмкость).
- Пересечения проектов по людям и рекомендации «как успеть»: сверхурочные, доп. специалист,
  сжатие критических задач (crashing), fast-track FS→SS, комбинированный сценарий — с расчётом выигрыша в днях.
- Диаграмма Ганта, фиксация выровненного плана, демо-данные.

## Установка (Ubuntu, самоустанавливающийся файл)
```bash
# вариант 1: из репозитория
git clone https://github.com/elistratovalexey/PROJECT.git && cd PROJECT && ./install.sh
# вариант 2: готовый .run из Releases
chmod +x pm-*-linux.run && ./pm-*-linux.run
```
Управление: `pm start | stop | restart | status | logs | seed | update | version | uninstall`
Интерфейс: http://localhost:3000

## Windows
Готовый `ProjectManager Setup *.exe` из Releases (backend запускается системной Node.js — установите Node 22 LTS).

## Android
`app-release.apk` из Releases; в приложении укажите адрес сервера `http://IP:3000`.
Разработка: `cd mobile && npm install && npx expo start`.

## Разработка
```bash
cd backend  && npm install && npm run seed && npm run dev     # API :3000
cd frontend && npm install && npm run dev                     # UI  :5173 (proxy /api)
bash scripts/make-selfextract.sh                              # собрать .run
```

## Релизы (автоматически)
```bash
git tag v1.0.0 && git push origin v1.0.0
```
GitHub Actions собирает AppImage, NSIS-установщик, .run и APK и публикует их в Releases.
Обновление установленной копии: `pm update`.

## Структура
```
backend/   API + планировщик (CPM, leveling, сценарии) + SQLite
frontend/  React + Vite (Гант, дерево проектов, ресурсы, пересечения)
desktop/   Electron + electron-builder (AppImage / NSIS)
mobile/    Expo / React Native (Android)
scripts/   update.sh, uninstall.sh, make-selfextract.sh
```
Лицензия: MIT.
