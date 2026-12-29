import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { sqliteD1 } from '../../../workers/transactions/__tests__/helpers/sqlite'
import { navigationCounts } from '../navigation-counts'
let store: ReturnType<typeof sqliteD1>
beforeEach(() => {
  store = sqliteD1()
  store.sqlite.exec(`
    CREATE TABLE contacts(id TEXT,tenant_id TEXT,assigned_to TEXT,is_active INTEGER,is_archived INTEGER,lifecycle_stage TEXT,qualification_status TEXT);
    CREATE TABLE listing_inquiries(id TEXT,tenant_id TEXT,contact_id TEXT,is_archived INTEGER);
    INSERT INTO contacts VALUES('new','t','agent',1,0,'inquiry','unqualified'),('other','t','other',1,0,'inquiry','unqualified'),('engaged','t','agent',1,0,'inquiry','engaged'),('archived','t','agent',1,1,'inquiry','unqualified'),('cross','other','agent',1,0,'inquiry','unqualified');
    INSERT INTO listing_inquiries VALUES('i1','t','new',0),('i2','t','other',0),('i3','t','engaged',0),('i4','t','archived',0),('i5','other','cross',0),('i6','t','new',1);
    CREATE TABLE users(id TEXT,tenant_id TEXT,is_active INTEGER);
    INSERT INTO users VALUES('agent','t',1),('assistant','t',1);
    CREATE TABLE operations_project_members(project_id TEXT,tenant_id TEXT,user_id TEXT,state TEXT);
    CREATE TABLE operations_projects(id TEXT,tenant_id TEXT,owner_user_id TEXT,status TEXT);
    INSERT INTO operations_projects VALUES('mine','t','agent','Active'),('shared','t','other','Active'),('hidden','t','other','Active'),('paused','t','agent','Paused'),('cross','other','agent','Active');
    INSERT INTO operations_project_members VALUES('shared','t','agent','accepted'),('hidden','t','agent','pending');
    CREATE TABLE operations_project_tasks(id TEXT,tenant_id TEXT,project_id TEXT,status TEXT,details_json TEXT);
    INSERT INTO operations_project_tasks VALUES('a','t','mine','in_review','{"approverId":"agent"}'),('b','t','mine','in_review','{"approverId":"other"}'),('c','t','shared','in_review','{"approverId":"agent"}'),('d','t','hidden','in_review','{"approverId":"agent"}'),('e','t','paused','in_review','{"approverId":"agent"}'),('f','other','cross','in_review','{"approverId":"agent"}'),('g','t','mine','done','{"approverId":"agent"}');
  `)
})
afterEach(() => store.sqlite.close())
describe('actionable sidebar counts', () => {
  it('limits inquiries to the CRM principal and review work to accessible assigned approvals', async () => {
    expect(await navigationCounts(store.db,{tenantId:'t',userId:'agent',role:'salesperson'},'agent')).toEqual({inquiries:1,approvals:2})
  })
  it('allows management to oversee tenant work and excludes other tenants and paused work', async () => {
    expect(await navigationCounts(store.db,{tenantId:'t',userId:'broker',role:'broker'},'broker')).toEqual({inquiries:2,approvals:4})
  })
  it('honors disabled CRM access and gives assistants no approval badge', async () => {
    expect(await navigationCounts(store.db,{tenantId:'t',userId:'assistant',role:'assistant'},null)).toEqual({inquiries:0,approvals:0})
    expect(await navigationCounts(store.db,{tenantId:'t',userId:'assistant',role:'assistant'},'agent')).toEqual({inquiries:1,approvals:0})
  })
})
