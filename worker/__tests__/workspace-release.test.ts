import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  catalogQuery,
  migrationPlan,
  recordCheck,
  checkProjection,
} from '../../scripts/contact-pilot/release-schema.mjs'
import {
  targetDatabase,
  publish,
  localChecks,
  verifyRelease,
} from '../../scripts/contact-pilot/release.mjs'

const file = (name: string) => readFileSync('worker/db/migrations/' + name + '.sql', 'utf8')
let db: DatabaseSync
function plan() {
  return migrationPlan(
    db
      .prepare(catalogQuery)
      .all()
      .map((r) => r.part),
    db
      .prepare('SELECT name FROM d1_migrations')
      .all()
      .map((r) => r.name),
  )
}
beforeEach(() => {
  db = new DatabaseSync(':memory:')
  db.exec(`PRAGMA foreign_keys=ON;
 CREATE TABLE tenants(id TEXT PRIMARY KEY);
 INSERT INTO tenants VALUES('t');
 CREATE TABLE users(id TEXT PRIMARY KEY,tenant_id TEXT);
 INSERT INTO users VALUES('a','t');
 CREATE TABLE user_permissions(user_id TEXT);
 CREATE TABLE assistant_assignments(id TEXT);
 CREATE TABLE listing_inquiries(id TEXT);
 CREATE TABLE d1_migrations(id INTEGER PRIMARY KEY, name TEXT UNIQUE);
 ${file('002_contacts')}
 ALTER TABLE contacts ADD COLUMN next_follow_up_date TEXT;
 ALTER TABLE contacts ADD COLUMN next_action TEXT;
 ALTER TABLE contacts ADD COLUMN qualification_status TEXT;
 ${file('043_crm_lifecycle_and_listing_inquiries')}
 ${file('054_normalized_contact_phone')}
 INSERT INTO contacts(id,tenant_id,assigned_to,first_name,last_name,tags)
 VALUES('crm','t','a','Sample','Person','["Queens"]');`)
})
afterEach(() => {
  db.close()
  vi.restoreAllMocks()
})
describe('Workspace release schema', () => {
  it('uses a single production database with an explicit brokerage scope', () => {
    expect(targetDatabase()).toMatch(/^[a-f0-9-]{36}$/)
  })
  it('applies only expected changes, verifies the CRM projection and safely retries', () => {
    const first = plan()
    expect(first.names.map((name: string) => name.slice(0, 3))).toEqual([
      '069',
      '077',
      '078',
      '079',
      '080',
      '081',
    ])
    db.exec(first.sql)
    expect(plan().names).toEqual([])
    expect(db.prepare('SELECT count(*) AS n FROM d1_migrations').get()?.n).toBe(6)
    expect(db.prepare('SELECT name,assigned_to FROM directory_cards').get()).toMatchObject({
      name: 'Sample Person',
      assigned_to: 'a',
    })
    expect(db.prepare('SELECT count(*) AS n FROM crm_contact_tags').get()?.n).toBe(1)
    checkProjection(db.prepare(recordCheck).all())
    db.exec('UPDATE directory_cards SET assigned_to=NULL')
    expect(() => checkProjection(db.prepare(recordCheck).all())).toThrow(/projection/)
  })
  it('detects an existing schema without rerunning a previous backfill', () => {
    db.exec(file('069_crm_tags_and_saved_views') + file('077_contact_legal_name'))
    expect(plan().names.map((name: string) => name.slice(0, 3))).toEqual([
      '078',
      '079',
      '080',
      '081',
    ])
  })
  it('upgrades the live address book once, keeping earlier CRM deletions separate from Archive', () => {
    db.exec(
      file('069_crm_tags_and_saved_views') +
        file('077_contact_legal_name') +
        file('078_workspace_directory') +
        file('079_network_companies'),
    )
    db.exec("UPDATE contacts SET is_active=0 WHERE id='crm'")
    expect(plan().names).toEqual(['080_directory_bulk_actions.sql', '081_directory_source.sql'])
    db.exec(plan().sql)
    expect(
      db.prepare("SELECT deleted_at FROM directory_cards WHERE id='crm'").get()?.deleted_at,
    ).toBeTruthy()
    checkProjection(db.prepare(recordCheck).all())
    expect(plan().names).toEqual([])
  })
  it('adds only the source indexes to the deployed bulk version and preserves contact data', () => {
    for (const name of [
      '069_crm_tags_and_saved_views',
      '077_contact_legal_name',
      '078_workspace_directory',
      '079_network_companies',
      '080_directory_bulk_actions',
    ])
      db.exec(file(name))
    const rows = () => db.prepare('SELECT * FROM directory_cards ORDER BY id').all()
    const before = rows()
    expect(plan().names).toEqual(['081_directory_source.sql'])
    db.exec(plan().sql)
    expect(rows()).toEqual(before)
    expect(plan().names).toEqual([])
    db.exec('DROP INDEX directory_source')
    expect(plan).toThrow(/Partial.*081/)
  })
  it('rejects a partial schema, a stale ledger and an unrelated database', () => {
    db.exec('ALTER TABLE contacts ADD COLUMN directory_blocked TEXT')
    expect(plan).toThrow(/Partial.*078/)
    db.exec("INSERT INTO d1_migrations(name) VALUES('077_contact_legal_name.sql')")
    expect(plan).toThrow(/inconsistent migration 077/)
    expect(() => migrationPlan([])).toThrow(/prerequisites/)
  })
})
function fixture() {
  const actions: string[] = []
  const ids = { 're-crm': { id: 'old' }, 're-workspace': { id: 'old' } }
  const driver = {
    deployments: () => structuredClone(ids),
    checkOnly: false,
    inspectSchema: plan,
    dryRun: () => actions.push('dry'),
    bookmark: () => {
      actions.push('bookmark')
      return 'point'
    },
    migrate: (sql: string) => {
      actions.push('schema')
      db.exec(sql)
    },
    validateProjection: () => {
      actions.push('projected')
      checkProjection(db.prepare(recordCheck).all())
    },
    deploy: ({ name }: { name: keyof typeof ids }) => {
      actions.push(name)
      ids[name].id = 'new'
    },
    verify: () => actions.push('live'),
    record: vi.fn(),
  }
  return { driver, actions }
}
describe('Workspace release ordering', () => {
  it('stops on failed tests before attempting any build or publication', () => {
    const execute = vi.fn(() => {
      throw Error('tests failed')
    })
    expect(() => localChecks(execute)).toThrow('tests failed')
    expect(execute).toHaveBeenCalledTimes(1)
    expect(execute).toHaveBeenCalledWith('npm', ['test'])
  })
  it('dry-run mode never writes remote state', async () => {
    const { driver, actions } = fixture()
    await publish({ ...driver, checkOnly: true })
    expect(actions).toEqual(['dry'])
    expect(plan().names.length).toBe(6)
  })
  it('takes a bookmark and validates both schema and data before updating the private worker and gateway', async () => {
    const { driver, actions } = fixture()
    await publish(driver)
    expect(actions).toEqual([
      'dry',
      'bookmark',
      'schema',
      'projected',
      're-crm',
      're-workspace',
      'live',
    ])
    expect(driver.record).toHaveBeenLastCalledWith({ stage: 'verified' })
  })
  it('stops for a missing recovery point or a concurrent deployment', async () => {
    const { driver, actions } = fixture()
    await expect(publish({ ...driver, bookmark: () => '' })).rejects.toThrow(/bookmark/)
    await expect(
      publish({
        ...driver,
        deployments: vi.fn().mockReturnValueOnce({ id: 'one' }).mockReturnValueOnce({ id: 'two' }),
      }),
    ).rejects.toThrow(/changed/)
    expect(actions).not.toContain('schema')
  })
  it('never uploads the gateway after a CRM failure and never reports an incomplete release as verified', async () => {
    const { driver } = fixture()
    const deploy = vi.fn(() => {
      throw Error('failed CRM upload')
    })
    await expect(publish({ ...driver, deploy })).rejects.toThrow(/failed CRM/)
    expect(deploy).toHaveBeenCalledTimes(1)
    expect(driver.record).not.toHaveBeenCalledWith({ stage: 'verified' })
    await expect(
      publish({
        ...driver,
        verify: () => {
          throw Error('live check failed')
        },
      }),
    ).rejects.toThrow(/live check/)
    expect(driver.record).not.toHaveBeenCalledWith({ stage: 'verified' })
  })
  it('requires the live build ID and production health response to match', async () => {
    const get = (id: string) => async (url: string) =>
      Response.json(
        url.endsWith('/health')
          ? { success: true, data: { status: 'ok', env: 'production' } }
          : { id },
      )
    await expect(verifyRelease('new', get('old'), async () => {})).rejects.toThrow(
      /could not be verified/,
    )
    await expect(verifyRelease('new', get('new'), async () => {})).resolves.toBeUndefined()
  })
})
