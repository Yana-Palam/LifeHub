// Виконується в кожному процесі integration-тестів до імпорту тестів: `db` із shared/db
// створюється ліниво, тож після підміни DATABASE_URL він підключиться до гілки `test`.
import { getTestDatabaseUrl } from "./test-database-url";

process.env.DATABASE_URL = getTestDatabaseUrl();
