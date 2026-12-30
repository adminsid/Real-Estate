// Node 22+. In-memory synthetic data only. Includes Worker response serialization.
import { build } from 'esbuild'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
const code = (
  await build({
    stdin: {
      contents: `export {sqliteD1} from './workers/transactions/__tests__/helpers/sqlite'
 export {directory} from './workers/crm/directory'`,
      resolveDir: process.cwd(),
    },
    platform: 'node',
    format: 'cjs',
    bundle: true,
    write: false,
  })
).outputFiles[0].text
const module = { exports: {} }
new Function('module', 'require', code)(module, createRequire(import.meta.url))
const { sqliteD1, directory } = module.exports
const { sqlite, db } = sqliteD1()
const amount = Number(process.argv[2] || 100000)
if (!Number.isInteger(amount) || amount < 100 || amount > 1000000)
  throw Error('Use 100 to 1000000 synthetic records')
const migration = (file) => readFileSync('worker/db/migrations/' + file + '.sql', 'utf8')
const ctx = {
  role: 'broker',
  userId: 'a',
  tenantId: 't',
  isAssistant: false,
  principalId: null,
  assignmentId: null,
}
sqlite.exec(`CREATE TABLE tenants(id TEXT PRIMARY KEY);
INSERT INTO tenants VALUES('t');
CREATE TABLE users(id TEXT PRIMARY KEY,tenant_id TEXT,name TEXT,is_active INTEGER);
INSERT INTO users VALUES('a','t','Demo',1);
${migration('002_contacts')}
ALTER TABLE contacts ADD COLUMN next_action TEXT;
ALTER TABLE contacts ADD COLUMN next_follow_up_date TEXT;
${migration('043_crm_lifecycle_and_listing_inquiries')}
${migration('078_workspace_directory')}
${migration('080_directory_bulk_actions')}
${migration('081_directory_source')}`)
const start = performance.now()
sqlite.exec(`WITH RECURSIVE numbers(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM numbers WHERE n<${amount})
INSERT INTO directory_cards(id,name,phone,email,address,book,tenant_id,assigned_to,tags,source)
 SELECT 'c'||n,printf('Test %07d',n),'202'||printf('%07d',n),'demo'||n||'@example.test',n||' Sample Street','business','t','a','["Example"]',
 CASE WHEN n%5=0 THEN 'Google CSV' WHEN n%3=0 THEN 'Address book' ELSE NULL END FROM numbers;`)
console.log(
  amount,
  'synthetic cards, setup',
  Math.round(performance.now() - start),
  'ms, SQLite pages',
  sqlite.prepare('PRAGMA page_count').get().page_count,
)
for (const path of [
  '',
  '?after=Test+0000070&key=c70',
  '?q=202000005',
  '?q=demo123',
  '?q=Example',
  '?view=missing',
  '/sources',
  '?source=Google+CSV',
  '?source=Google+CSV&agent=a',
  '/check',
]) {
  const samples = []
  for (let i = 0; i < 31; i++) {
    const begin = performance.now()
    const req = new Request(
      'https://crm.internal/api/contacts/directory' + path,
      path === '/check'
        ? {
            method: 'POST',
            body: JSON.stringify({
              rows: Array.from({ length: 15 }, (_, n) => ({
                name: 'New ' + n,
                email: 'new' + n + '@example.test',
              })),
            }),
          }
        : undefined,
    )
    const res = await directory(req, db, ctx)
    const { data } = await res.json()
    if (!res.ok || !(data?.cards?.length || data?.length)) throw Error('Invalid result for ' + path)
    if (i) samples.push(performance.now() - begin)
  }
  console.log(path || 'first page', 'p95', samples.sort((a, b) => a - b)[28].toFixed(2), 'ms')
}
sqlite.close()
