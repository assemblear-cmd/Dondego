# Выкат: IDOR-фикс + верификация email (`User.emailVerifiedAt`)

Рансбук на один разовый переход. Все факты проверены против прода 2026-08-15:
Vercel-проект `afisha-website` (`dondego.cl`), БД — Neon
`ep-noisy-credit-acbotoja.sa-east-1.aws.neon.tech`, в базе 6 аккаунтов и 8 билетов.

Что везём: `emailVerifiedAt` гейтит **только** правила, которые отдают объект
потому что адрес совпал с адресом аккаунта — гостевые билеты
(`src/lib/tickets/my-tickets.ts`), гранты сканера (`src/lib/authz.ts`), страница
результата оплаты (`src/lib/payments/order-access.ts`). Вход, регистрация и
покупка на письмо не завязаны.

---

## Шаг 0. Код ещё не в `main`

На 2026-08-15 изменения **не закоммичены** — они лежат рабочими файлами в
`/Users/skif/Documents/GitHub/Afisha-Website/.claude/worktrees/idor-vulnerabilities-testing-3ce3f0`
(17 изменённых файлов + 10 новых), а сам воркtree стоит на `456fbc5`, что позади
`main` (`7885d83`). Пока это не влито и не запушено — деплоить нечего.

```bash
cd /Users/skif/Documents/GitHub/Afisha-Website/.claude/worktrees/idor-vulnerabilities-testing-3ce3f0
```

Клиент Prisma в воркtree общий с основным репо и мог быть перегенерирован другой
веткой, поэтому перед проверками — всегда `db:generate`:

```bash
npm run db:generate && npx tsc --noEmit && npm run test:unit
```

Дальше — коммит, подтянуть `main`, перепроверить, влить в `main` и запушить.
Vercel собирает каждый реальный пуш в `main` за 1–3 минуты; если «ничего не
поменялось», первым делом смотреть `git log origin/main..main`.

---

## Шаг 1. Колонка в прод-БД — точечным ALTER, не через `db push`

**Не запускать `npm run db:push` / `npx prisma db push` против прода.** Прод
собран из нескольких веток сразу, и в схеме `main` нет таблиц, которые в проде
есть. Проверка 2026-08-15 показала, что push выполнил бы `DROP TABLE
"TelegramPost"` вместе с данными.

Забрать прод-URL (файл попадает под `.env*` в `.gitignore`, но удалить его после
работы всё равно надо):

```bash
cd /Users/skif/Documents/GitHub/Afisha-Website && npx vercel env pull .env.prod.pull --environment=production --yes
```

```bash
export PROD_URL=$(grep '^DATABASE_URL_UNPOOLED=' .env.prod.pull | cut -d= -f2- | tr -d '"')
```

Сначала read-only диф — он ничего не меняет и показывает, что именно разошлось:

```bash
npx prisma migrate diff --from-url "$PROD_URL" --to-schema-datamodel prisma/schema.prisma --script
```

Ожидаемый вывод ровно такой (`ADD COLUMN` — то, что нужно; `DROP TABLE
"TelegramPost"` — то, что нельзя выполнять):

```
-- AlterTable
ALTER TABLE "User" ADD COLUMN     "emailVerifiedAt" TIMESTAMP(3);

-- DropTable
DROP TABLE "TelegramPost";
```

Если в выводе появилось что-то ещё — остановиться и разобраться, прод мог уехать
вперёд с другой ветки.

Накатить только нужную строку (идемпотентно, повторный запуск безвреден):

```bash
echo 'ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "emailVerifiedAt" TIMESTAMP(3);' | npx prisma db execute --stdin --url "$PROD_URL"
```

Лишняя колонка старому коду не мешает: Prisma перечисляет только то, что
объявлено в схеме. Поэтому этот шаг безопасен до деплоя — и обязателен до него,
иначе `P2022` роняет каждый запрос, читающий `User` целиком.

---

## Шаг 2. Backfill — **до** деплоя, а не после

Порядок `ALTER → backfill → деплой` строго лучше, чем `ALTER → деплой →
backfill`: во втором варианте между деплоем и backfill'ом есть окно в несколько
минут, когда у всех существующих аккаунтов `emailVerifiedAt IS NULL`, а новый
код читает это как «нельзя присвоить гостевую покупку» — то есть реальные
покупатели в это окно не видят свои билеты. Если прогнать backfill раньше
деплоя, окна не существует вовсе.

Скрипт ходит по `DATABASE_URL` из корневого `.env`, а он смотрит на прод-Neon
(pooler-хост, тот же кластер). Проверить хост, не печатая пароль:

```bash
grep '^DATABASE_URL=' .env | sed 's/.*@//' | cut -d/ -f1
```

Должно быть `ep-noisy-credit-acbotoja-pooler.sa-east-1.aws.neon.tech`. Запуск
делается из чекаута, где уже есть новая схема и `prisma/backfill-email-verified.ts`:

```bash
npm run db:generate && npm run db:backfill-email-verified
```

Ожидаемый вывод при 6 аккаунтах: `Grandfathered 6 existing account(s).`
Повторный запуск печатает `No accounts left to grandfather.`

Эквивалент одним запросом, если не хочется тащить клиент Prisma:

```bash
echo 'UPDATE "User" SET "emailVerifiedAt" = "createdAt" WHERE "emailVerifiedAt" IS NULL;' | npx prisma db execute --stdin --url "$PROD_URL"
```

Почему грандфазерим всех: колонка приезжает `NULL`, а `NULL` теперь значит
«нельзя присвоить гостевую покупку по адресу». На момент перехода отличить в
данных реального покупателя от сквоттера нечем, а сломать живой доступ — вред
гарантированный. Штамп ставится `createdAt`, а не «сейчас», чтобы строка
записывала, когда аккаунту начали доверять, а не когда прогнали скрипт.

---

## Шаг 3. Деплой

Пуш в `main` → Vercel собирает `prisma generate && next build`. Миграций в
проекте нет, схему билд не трогает — колонка уже на месте с шага 1.

```bash
git log origin/main..main --oneline
```

Пусто — значит всё запушено и сборка действительно стартовала.

---

## Шаг 4. Проверки после деплоя

Прод-переменные на месте, доливать ничего не нужно (проверено `vercel env ls`):
`AUTH_SECRET`, `APP_URL=https://dondego.cl`, `RESEND_API_KEY`,
`EMAIL_FROM="DondeGO <info@dondego.cl>"`.

1. Открыть `https://dondego.cl` под существующим аккаунтом — сессия жива, вход
   работает. (`AUTH_SECRET` не меняем: им подписаны и сессии, и ссылки на
   результат оплаты — ротация разлогинит всех.)
2. `/account/tickets` у аккаунта с гостевой покупкой — билеты на месте. Это
   прямая проверка, что backfill сработал.
3. Зарегистрировать тестовый аккаунт → приходит письмо «Confirm your email for
   DondeGO», ссылка ведёт на `https://dondego.cl/verify-email?token=…`, страница
   подтверждает адрес.
4. Кнопка повторной отправки на `/verify-email` — лимит 5 писем в час на
   пользователя (`email_verification_user` в `src/lib/rate-limit.ts`).

Кто успел зарегистрироваться в окне между backfill'ом и деплоем (пара минут),
получит `emailVerifiedAt = NULL` и письма при регистрации не увидит — старый код
его ещё не слал. Такой пользователь чинится сам кнопкой на `/verify-email`,
вмешательства не требуется.

Убрать выкачанный файл с прод-креденшелами:

```bash
rm -f /Users/skif/Documents/GitHub/Afisha-Website/.env.prod.pull
```

---

## Откат

Vercel → Instant Rollback на предыдущий деплой. Колонку `emailVerifiedAt`
удалять не надо и не стоит: старому коду она невидима, а данные backfill'а
переживут откат и пригодятся при повторном выкате.

---

## Про почтовый бюджет

Resend на free-тарифе даёт 100 писем в сутки, и то же число зашито как
`PENDING_TICKET_EMAIL_BATCH` (`src/lib/email/ticket-delivery.ts:99`) — размер
пачки крона `/api/cron/ticket-emails`. Письма регистрации теперь делят эту квоту
с билетными.

При нынешнем объёме (6 аккаунтов, 8 билетов) это чисто теоретическая проблема.
Порог, за которым тариф пора поднимать: суммарно за сутки регистрации + билеты
подбираются к 100 — иначе билетные письма начнут уезжать в retry-sweep, а это
уже видно пользователю.
