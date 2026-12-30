import { spawnSync } from 'node:child_process'
import { lookup } from 'node:dns/promises'
import { readFileSync, mkdirSync, writeFileSync, mkdtempSync, existsSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createInterface } from 'node:readline/promises'
import { setTimeout as sleep } from 'node:timers/promises'
import { catalogQuery, migrationPlan, recordCheck, checkProjection } from './release-schema.mjs'

const root = fileURLToPath(new URL('../..', import.meta.url))
const database = 're-workspace-db'
const workspace = 'https://workspace.primeamericany.com'
const tenant = 'tenant_primeamerica'
const targets = [
  { name: 're-crm', config: 'workers/crm/wrangler.toml' },
  { name: 're-workspace', config: 'wrangler.toml' },
]
const read = (path) => readFileSync(resolve(root, path), 'utf8')
export function targetDatabase() {
  const ids = targets.map(({ name, config }) => {
    const text = read(config).split('[env.staging]')[0]
    const field = (key) => text.match(new RegExp('^' + key + '\\s*=\\s*"([^"]+)"', 'm'))?.[1]
    if (field('name') !== name || field('database_name') !== database || !field('database_id'))
      throw Error('Unexpected Worker or D1 target in ' + config)
    if (
      name === 're-workspace' &&
      (field('APP_ENV') !== 'production' ||
        field('DIRECTORY_TENANT_ID') !== tenant ||
        field('APP_BASE_URL') !== workspace)
    )
      throw Error('Production tenant or hostname does not match the release.')
    return field('database_id')
  })
  if (ids[0] !== ids[1]) throw Error('The Workers do not reference the same database.')
  return ids[0]
}

// All commands use this checkout's dependencies. OAuth is interactive and never recorded.
export function command(program, args, capture = false) {
  const result = spawnSync(program, args, {
    cwd: root,
    encoding: 'utf8',
    stdio: capture ? ['ignore', 'pipe', 'pipe'] : 'inherit',
    maxBuffer: 8 * 1024 * 1024,
  })
  if (result.error || result.status !== 0) {
    const detail = capture ? [result.stderr, result.stdout].join('\n') : ''
    const message = /ENOTFOUND|EAI_AGAIN|resolve Cloudflare|fetch failed/i.test(detail)
      ? 'Cloudflare is unreachable. Check network access.'
      : /unauthenticated|expired|not logged in|loggedIn":\s*false/i.test(detail)
        ? 'Cloudflare sign-in is required.'
        : /permission denied|unauthorized|forbidden|Authentication error|10000/i.test(detail)
          ? 'Check the Cloudflare account and permissions.'
          : 'Review the command output and the Wrangler log on this Mac.'
    throw Error(program + ' ' + args.slice(0, 3).join(' ') + ' failed. ' + message)
  }
  return result.stdout
}
export function localChecks(run = command) {
  run('npm', ['test'])
  run('npm', ['run', 'typecheck'])
  run('node_modules/.bin/tsc', [
    '--strict',
    '--skipLibCheck',
    '--noEmit',
    '--lib',
    'ES2022,DOM,DOM.Iterable',
    '--types',
    '@cloudflare/workers-types',
    '--target',
    'ES2022',
    '--module',
    'ESNext',
    '--moduleResolution',
    'bundler',
    'workers/crm/index.ts',
  ])
  run('npm', ['run', 'build'])
}
const wrangler = (args, capture = false) => command('npx', ['wrangler', ...args], capture)
function json(args) {
  const raw = wrangler([...args, '--json'], true)
  try {
    return JSON.parse(raw)
  } catch {
    throw Error('Unexpected Cloudflare response for ' + args.slice(0, 2).join(' '))
  }
}
async function authenticate() {
  try {
    await lookup('api.cloudflare.com')
  } catch {
    throw Error(
      'Cloudflare DNS is unavailable here. Run the launcher on the Mac with network access. No sign-in code was generated.',
    )
  }
  let identity
  try {
    identity = json(['whoami'])
  } catch (error) {
    if (
      process.env.CLOUDFLARE_API_TOKEN ||
      process.env.CLOUDFLARE_API_KEY ||
      /unreachable/.test(error.message)
    )
      throw error
  }
  if (!identity?.loggedIn) {
    if (!process.stdin.isTTY) throw Error('Open this launcher in Terminal for Cloudflare sign-in.')
    console.log(
      'Approve the Cloudflare device login in your browser. Keep the code in this terminal.',
    )
    wrangler(['login', '--device'])
    identity = json(['whoami'])
  }
  if (!identity?.loggedIn) throw Error('Cloudflare did not confirm the login.')
  const accounts = identity.accounts || []
  let account = process.env.CLOUDFLARE_ACCOUNT_ID
  if (!account && accounts.length === 1) account = accounts[0].id
  if (!account && accounts.length > 1 && process.stdin.isTTY) {
    const rl = createInterface({ input: process.stdin, output: process.stdout })
    try {
      accounts.forEach((a, i) => console.log(i + 1, a.name))
      const n = Number(
        await rl.question('Which account owns the Prime America Workers? Enter its number. '),
      )
      account = accounts[n - 1]?.id
    } finally {
      rl.close()
    }
  }
  if (!account || !accounts.some((a) => a.id === account))
    throw Error('Select an authorized account with CLOUDFLARE_ACCOUNT_ID.')
  process.env.CLOUDFLARE_ACCOUNT_ID = account
  console.log('Authenticated account', accounts.find((a) => a.id === account).name)
}

function readRows(sql) {
  const result = json(['d1', 'execute', database, '--env=', '--remote', '--command', sql])
  if (result.length !== 1 || result[0].success !== true || !Array.isArray(result[0].results))
    throw Error('D1 did not confirm the read.')
  return result[0].results
}
function inspectSchema() {
  const rows = readRows(catalogQuery).map((r) => r.part)
  const ledger = rows.includes('table:d1_migrations')
    ? readRows('SELECT name FROM d1_migrations').map((r) => r.name)
    : []
  return migrationPlan(rows, ledger)
}
function deployments() {
  return Object.fromEntries(
    targets.map(({ name, config }) => {
      const list = json(['deployments', 'list', '--config', config, '--env=', '--name', name])
      const current = list.at(-1)
      if (!current?.id || current.versions?.length !== 1 || current.versions[0].percentage !== 100)
        throw Error('Inspect the current rollout for ' + name + ' before replacing it.')
      return [name, { id: current.id, version: current.versions[0].version_id }]
    }),
  )
}
function deployArgs(t) {
  return ['deploy', '--config', t.config, '--env=', '--keep-vars']
}
export async function verifyRelease(expected, get = fetch, wait = sleep) {
  for (let attempt = 0; attempt < 12; attempt++) {
    try {
      const [health, release] = await Promise.all(
        ['/api/health', '/api/app-release'].map(async (path) => {
          const r = await get(workspace + path, {
            cache: 'no-store',
            redirect: 'error',
            signal: AbortSignal.timeout(8000),
          })
          if (!r.ok) throw Error('Release endpoints unavailable')
          return r.json()
        }),
      )
      if (
        health.success &&
        health.data?.status === 'ok' &&
        health.data.env === 'production' &&
        release.id === expected
      )
        return
    } catch {
      /* Allow the two Workers and static assets to propagate. */
    }
    if (attempt < 11) await wait(5000)
  }
  throw Error(
    'Cloudflare accepted uploads but the new production release could not be verified. Inspect deployment history before retrying.',
  )
}

// Separate operational effects from ordering so failure paths can be tested without cloud credentials.
export async function publish(run) {
  const before = run.deployments()
  const plan = run.inspectSchema()
  console.log('Planned schema changes', plan.names.join(', ') || 'none')
  run.dryRun()
  run.record({ stage: 'preflight', before, migrations: plan.names })
  if (run.checkOnly) return
  const bookmark = run.bookmark()
  if (!bookmark) throw Error('No recovery bookmark. Stopping before remote writes.')
  run.record({ stage: 'recovery point', bookmark })
  if (JSON.stringify(run.deployments()) !== JSON.stringify(before))
    throw Error('A Worker changed during preparation. Review the newer deployment.')
  if (plan.sql) {
    run.migrate(plan.sql)
    run.record({ stage: 'migration applied' })
  }
  if (run.inspectSchema().names.length) throw Error('The target schema is incomplete.')
  run.validateProjection()
  for (const t of targets) {
    run.record({ stage: 'deploying ' + t.name })
    run.deploy(t)
    run.record({ stage: 'uploaded ' + t.name })
  }
  const after = run.deployments()
  if (targets.some((t) => after[t.name].id === before[t.name].id))
    throw Error('Could not verify both new Worker deployments. Check Cloudflare before retrying.')
  run.record({ stage: 'checking live Workspace', after })
  await run.verify()
  run.record({ stage: 'verified' })
}

async function main() {
  const mode = process.argv[2]
  if (process.argv.length !== 3 || !['--check', '--deploy'].includes(mode))
    throw Error('Use npm run release:check or npm run deploy:workspace.')
  if (!existsSync(resolve(root, 'node_modules/.bin/wrangler')))
    throw Error('Install the project dependencies from its lockfile first.')
  const dbId = targetDatabase()
  const parent = resolve(root, '.scratch/contact-pilot/releases')
  mkdirSync(parent, { recursive: true, mode: 0o700 })
  const folder = mkdtempSync(join(parent, 'release-'))
  const receipt = join(folder, 'status.json')
  let status = { mode, started: new Date().toISOString() }
  function record(update) {
    status = { ...status, ...update, updated: new Date().toISOString() }
    writeFileSync(receipt, JSON.stringify(status, null, 2) + '\n', { mode: 0o600 })
  }
  console.log('Release status', receipt)
  record({ stage: 'sign-in' })
  try {
    await authenticate()
    const dbs = json(['d1', 'list', '--env='])
    if (!dbs.some((db) => db.uuid === dbId && db.name === database))
      throw Error('The configured Workspace database is not in this Cloudflare account.')
    const tenantRows = readRows("SELECT id FROM tenants WHERE id='tenant_primeamerica'")
    if (tenantRows.length !== 1 || tenantRows[0].id !== tenant)
      throw Error('Unable to verify the Prime America tenant.')
    console.log('Verified production target', workspace, database)
    record({ stage: 'local tests and build' })
    localChecks()
    const release = JSON.parse(read('dist/app-release.json'))
    if (!release.id) throw Error('Missing Workspace build identifier.')
    record({ release: release.id, stage: 'preflight' })
    await publish({
      checkOnly: mode === '--check',
      deployments,
      inspectSchema,
      record,
      dryRun: () =>
        targets.forEach((t) =>
          wrangler([...deployArgs(t), '--dry-run', '--outdir', join(folder, t.name)]),
        ),
      bookmark: () => json(['d1', 'time-travel', 'info', database, '--env=']).bookmark,
      migrate: (sql) => {
        const file = join(folder, 'schema.sql')
        writeFileSync(file, sql, { mode: 0o600 })
        wrangler(['d1', 'execute', database, '--env=', '--remote', '--yes', '--file', file])
      },
      validateProjection: () => checkProjection(readRows(recordCheck)),
      deploy: (t) => wrangler([...deployArgs(t), '--message', 'Workspace release ' + release.id]),
      verify: () => verifyRelease(release.id),
    })
    if (mode === '--check') console.log('Checks passed. No production writes.')
    else
      console.log(
        'Verified live Workspace release',
        release.id,
        '\nSign in to ' + workspace + '/contacts',
      )
  } catch (error) {
    record({ failedAt: status.stage, error: error.message })
    throw error
  }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error.message)
    process.exitCode = 1
  })
}
