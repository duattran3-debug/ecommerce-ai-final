// Usage (after `npx prisma migrate dev --name init`):  npm run db:add-checks
// Creates prisma/migrations/<UTC timestamp>_checks_and_search/migration.sql from prisma/sql/checks_and_search.sql.
// The timestamp is "now", so it always sorts after the init migration. Safe to run twice (skips if present).
const fs = require('fs');
const path = require('path');

const NAME = 'checks_and_search';
const migrations = path.join(__dirname, 'migrations');
const source = path.join(__dirname, 'sql', `${NAME}.sql`);

if (!fs.existsSync(migrations) || fs.readdirSync(migrations).filter((d) => d.endsWith('_init')).length === 0) {
  console.error('Run `npx prisma migrate dev --name init` first (no init migration found).');
  process.exit(1);
}
if (fs.readdirSync(migrations).some((d) => d.endsWith(`_${NAME}`))) {
  console.log(`Migration *_${NAME} already exists - nothing to do.`);
  process.exit(0);
}
const ts = new Date().toISOString().replace(/\D/g, '').slice(0, 14);
const dir = path.join(migrations, `${ts}_${NAME}`);
fs.mkdirSync(dir);
fs.copyFileSync(source, path.join(dir, 'migration.sql'));
console.log(`Created ${path.relative(process.cwd(), dir)}. Now run: npx prisma migrate dev`);
