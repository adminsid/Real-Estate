#!/usr/bin/env node
/**
 * Sync NY Open Data Active Real Estate Licenses (yg7h-zjbf) into the dedicated
 * Cloudflare D1 database `re-ny-dos-db` (DOS_DB binding).
 *
 * Usage:
 *   node scripts/sync-ny-dos-mirror.mjs [--db re-ny-dos-db] [--remote] [--counties Queens,Kings,New York,...] [--max-rows 200000]
 */
import { writeFileSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'

const args = process.argv.slice(2)
const flag = (name, fallback = '') => {
  const index = args.indexOf(name)
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback
}
const hasFlag = (name) => args.includes(name)

const dbName = flag('--db', 're-ny-dos-db')
const remote = hasFlag('--remote')
const countiesArg = flag('--counties', '')
const maxRows = Math.max(1000, Number(flag('--max-rows', '200000')) || 200000)
const fetchPageSize = 5000
const valuesPerInsert = 50
const runId = `dos_sync_${Date.now()}`
const nowIso = new Date().toISOString()

const individualTypes = [
  'REAL ESTATE SALESPERSON',
  'ASSOCIATE BROKER',
  'INDIVIDUAL BROKER',
]

const sqlStr = (value) => {
  if (value === null || value === undefined || value === '') return 'NULL'
  return `'${String(value).replace(/'/g, "''")}'`
}

const isoDate = (value) => {
  if (!value || typeof value !== 'string') return null
  const date = value.slice(0, 10)
  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null
}

function execSql(sql) {
  const file = join(tmpdir(), `${runId}_${Math.random().toString(36).slice(2)}.sql`)
  writeFileSync(file, sql, 'utf8')
  try {
    const cmdArgs = ['wrangler', 'd1', 'execute', dbName, remote ? '--remote' : '--local']
    if (remote) cmdArgs.push('-y')
    cmdArgs.push('--file', file)
    execFileSync('npx', cmdArgs, { stdio: 'pipe' })
  } finally {
    try { unlinkSync(file) } catch {}
  }
}

async function fetchBatch(offset) {
  const upstream = new URL('https://data.ny.gov/resource/yg7h-zjbf.json')
  upstream.searchParams.set(
    '$select',
    'license_number,license_holder_name,license_type,business_name,business_address_1,business_address_2,business_city,business_state,business_zip,county,license_expiration_date'
  )
  const clauses = [`license_type in (${individualTypes.map((t) => `'${t}'`).join(',')})`]
  if (countiesArg) {
    const counties = countiesArg.split(',').map((c) => c.trim().toUpperCase()).filter(Boolean)
    if (counties.length) {
      clauses.push(`upper(county) in (${counties.map((c) => `'${c.replace(/'/g, "''")}'`).join(',')})`)
    }
  }
  upstream.searchParams.set('$where', clauses.join(' AND '))
  upstream.searchParams.set('$order', 'license_number ASC')
  upstream.searchParams.set('$limit', String(fetchPageSize))
  upstream.searchParams.set('$offset', String(offset))

  const res = await fetch(upstream, {
    headers: process.env.NY_OPEN_DATA_APP_TOKEN ? { 'X-App-Token': process.env.NY_OPEN_DATA_APP_TOKEN } : {},
  })
  if (!res.ok) throw new Error(`NY Open Data HTTP ${res.status}: ${await res.text()}`)
  return res.json()
}

function buildUpsertStatements(rows) {
  const dedup = new Map()
  for (const row of rows) {
    const licenseNumber = String(row.license_number || '').trim().toUpperCase()
    const holder = String(row.license_holder_name || '').trim()
    if (!licenseNumber || !holder) continue
    dedup.set(licenseNumber, {
      licenseNumber,
      holder,
      licenseType: String(row.license_type || '').trim() || 'REAL ESTATE SALESPERSON',
      biz: String(row.business_name || '').trim() || null,
      address: [row.business_address_1, row.business_address_2].filter(Boolean).join(', ').trim() || null,
      city: String(row.business_city || '').trim() || null,
      state: String(row.business_state || 'NY').trim() || 'NY',
      zip: String(row.business_zip || '').trim() || null,
      county: String(row.county || '').trim() || null,
      expDate: isoDate(row.license_expiration_date),
    })
  }
  const clean = Array.from(dedup.values())
  const stmts = []
  for (let i = 0; i < clean.length; i += valuesPerInsert) {
    const chunk = clean.slice(i, i + valuesPerInsert)
    const tuples = chunk.map(
      (r) =>
        `(${sqlStr(r.licenseNumber)},${sqlStr(r.holder)},${sqlStr(r.licenseType)},${sqlStr(r.biz)},${sqlStr(r.address)},${sqlStr(r.city)},${sqlStr(r.state)},${sqlStr(r.zip)},${sqlStr(r.county)},${sqlStr(r.expDate)},${sqlStr(nowIso)},${sqlStr(nowIso)},1)`
    )
    stmts.push(`INSERT INTO ny_dos_licenses (
      license_number, license_holder_name, license_type, business_name,
      business_address, business_city, business_state, business_zip, county,
      expiration_date, first_seen_at, last_seen_at, is_active
    ) VALUES ${tuples.join(',')}
    ON CONFLICT(license_number) DO UPDATE SET
      license_holder_name = excluded.license_holder_name,
      license_type = excluded.license_type,
      prev_business_name = CASE
        WHEN COALESCE(ny_dos_licenses.business_name, '') != COALESCE(excluded.business_name, '')
          AND COALESCE(ny_dos_licenses.business_name, '') != ''
        THEN ny_dos_licenses.business_name
        ELSE ny_dos_licenses.prev_business_name
      END,
      moved_brokerage_at = CASE
        WHEN COALESCE(ny_dos_licenses.business_name, '') != COALESCE(excluded.business_name, '')
          AND COALESCE(ny_dos_licenses.business_name, '') != ''
        THEN ${sqlStr(nowIso)}
        ELSE ny_dos_licenses.moved_brokerage_at
      END,
      business_name = excluded.business_name,
      business_address = excluded.business_address,
      business_city = excluded.business_city,
      business_state = excluded.business_state,
      business_zip = excluded.business_zip,
      county = excluded.county,
      expiration_date = excluded.expiration_date,
      last_seen_at = ${sqlStr(nowIso)},
      is_active = 1;`)
  }
  return { stmts, count: clean.length }
}

async function main() {
  console.log(`Starting NY DOS mirror sync (${runId}) → ${dbName} (${remote ? 'remote' : 'local'})`)
  execSql(`INSERT INTO ny_dos_sync_runs(id, started_at, status) VALUES (${sqlStr(runId)}, ${sqlStr(nowIso)}, 'running');`)

  let offset = 0
  let totalProcessed = 0
  try {
    while (offset < maxRows) {
      const rows = await fetchBatch(offset)
      if (!Array.isArray(rows) || rows.length === 0) break

      const { stmts, count } = buildUpsertStatements(rows)
      if (stmts.length) {
        execSql(stmts.join('\n'))
        totalProcessed += count
        console.log(`Synced ${totalProcessed} licenses (offset ${offset})...`)
      }

      if (rows.length < fetchPageSize) break
      offset += fetchPageSize
    }

    if (!countiesArg && offset < maxRows) {
      execSql(`UPDATE ny_dos_licenses SET is_active = 0 WHERE last_seen_at < ${sqlStr(nowIso)} AND is_active = 1;`)
    }

    execSql(`UPDATE ny_dos_sync_runs
      SET finished_at = ${sqlStr(new Date().toISOString())},
          status = 'succeeded',
          rows_processed = ${totalProcessed},
          new_licenses = (SELECT COUNT(*) FROM ny_dos_licenses WHERE first_seen_at = ${sqlStr(nowIso)}),
          brokerage_moves = (SELECT COUNT(*) FROM ny_dos_licenses WHERE moved_brokerage_at = ${sqlStr(nowIso)})
      WHERE id = ${sqlStr(runId)};`)
    console.log(`Done! Processed ${totalProcessed} NY DOS licenses.`)
  } catch (error) {
    try {
      execSql(`UPDATE ny_dos_sync_runs
        SET finished_at = ${sqlStr(new Date().toISOString())},
            status = 'failed',
            rows_processed = ${totalProcessed},
            error_message = ${sqlStr(error instanceof Error ? error.message : String(error))}
        WHERE id = ${sqlStr(runId)};`)
    } catch {}
    console.error(error)
    process.exit(1)
  }
}

main()
