# Публикация в Chrome Web Store

Релизы собираются автоматически (`.github/workflows/release.yml`): каждый пуш в `main` с новой версией в `extension/manifest.json` создаёт GitHub Release, а если заданы секреты — загружает и публикует версию в Chrome Web Store.

## Как выпустить новую версию

```bash
npm version patch   # или minor / major — меняет версию в package.json и manifest.json
# допишите раздел ## [X.Y.Z] в CHANGELOG.md
git commit -am "Описание изменений (X.Y.Z)"
git push
```

Теги вручную не ставьте и не пушьте: тег `vX.Y.Z` создаёт CI вместе с релизом, на том коммите, который прошёл тесты. Если тег уже есть, CI считает версию выпущенной и релиз пропускает. Поэтому в `.npmrc` отключено автоматическое создание тега в `npm version`.

## Разовая настройка Web Store

Это нужно сделать один раз руками — магазин не даёт создать карточку через API.

1. **Аккаунт разработчика.** Зарегистрируйтесь в [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole) (разовый взнос $5).
2. **Первая загрузка.** Скачайте zip из последнего [GitHub Release](../../releases), в дашборде нажмите *New item* и загрузите его.
3. **Карточка.** Заполните её текстами из [`store-listing.md`](store-listing.md), скриншоты лежат в [`docs/screenshots`](screenshots) (1280×800). В *Privacy* укажите ссылку на [`PRIVACY.md`](../PRIVACY.md) и обоснования разрешений из `store-listing.md`. Отправьте на ревью.
4. **Ключи для API.** Получите `CLIENT_ID`, `CLIENT_SECRET` и `REFRESH_TOKEN` по [инструкции chrome-webstore-upload-keys](https://github.com/fregante/chrome-webstore-upload-keys) (Google Cloud проект → включить Chrome Web Store API → OAuth client → refresh token).
5. **Секреты репозитория.** В *Settings → Secrets and variables → Actions* добавьте:

   | Секрет | Где взять |
   |---|---|
   | `CWS_EXTENSION_ID` | ID расширения в дашборде (32 буквы) |
   | `CWS_PUBLISHER_ID` | *Account* в дашборде → Publisher ID |
   | `CWS_CLIENT_ID` | шаг 4 |
   | `CWS_CLIENT_SECRET` | шаг 4 |
   | `CWS_REFRESH_TOKEN` | шаг 4 |

После этого каждая новая версия в `main` будет уходить в магазин сама. Публикация в магазине проходит ревью Google — обычно от нескольких часов до пары дней.
