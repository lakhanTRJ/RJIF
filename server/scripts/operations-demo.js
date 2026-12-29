import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import sharp from 'sharp';
import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from '../src/config.js';
import { pool, query } from '../src/db.js';
import { operationsPool, operationsQuery as sql } from '../src/operations/db.js';
import { issueIndividualPass } from '../src/operations/passes.js';
import { privateAssetRoot } from '../src/operations/assets.js';
if (
  config.env !== 'test' ||
  config.db.database !== 'rjif_operations_test' ||
  Number(config.db.port) !== 3313 ||
  !process.argv.includes('--seed')
)
  throw new Error('This fixture is restricted to the isolated local operations test database on port 3313.');
const password = 'Local-Demo-Only-2027!',
  accounts = {};
try {
  for (const [name, role] of [
    ['admin', 'administrator'],
    ['manager', 'relationship_manager'],
    ['gate', 'event_staff'],
  ]) {
    const email = `ops-demo-${name}@example.invalid`;
    let [u] = await query('SELECT id FROM admin_users WHERE email=?', [email]);
    if (!u) {
      const result = await query(
        'INSERT INTO admin_users(email,password_hash,role,is_active) VALUES (?,?,?,1)',
        [email, await bcrypt.hash(password, 10), role],
      );
      u = { id: result.insertId };
    }
    accounts[name] = { id: u.id, email, password };
  }
  let [edition] = await sql(
    "SELECT id FROM ops_event_editions WHERE forum='india' AND edition_key='local-rehearsal'",
  );
  if (!edition) {
    const made = await sql(
      "INSERT INTO ops_event_editions(public_id,forum,edition_key,name,starts_at,ends_at,timezone,venue,status,ops_enabled,created_by,branding) VALUES (?,'india','local-rehearsal','DEMO · India Forum event operations',UTC_TIMESTAMP()-INTERVAL 1 DAY,UTC_TIMESTAMP()+INTERVAL 3 DAY,'Asia/Kolkata','Synthetic rehearsal venue','open',1,?,?)",
      [
        crypto.randomUUID(),
        accounts.admin.id,
        JSON.stringify({ logo_url: '/reference/2027/india-forum-pass-logo.png' }),
      ],
    );
    edition = { id: made.insertId };
    await sql(
      'INSERT INTO ops_event_days(event_id,local_date,opens_at,closes_at) VALUES (?,UTC_DATE(),UTC_TIMESTAMP()-INTERVAL 1 DAY,UTC_TIMESTAMP()+INTERVAL 3 DAY)',
      [edition.id],
    );
    const gate = await sql("INSERT INTO ops_gates(event_id,name) VALUES (?,'Main entrance')", [edition.id]);
    await sql('INSERT INTO ops_staff_memberships(event_id,admin_user_id,gate_id) VALUES (?,?,?)', [
      edition.id,
      accounts.gate.id,
      gate.insertId,
    ]);
    await sql(
      'INSERT INTO ops_staff_memberships(event_id,admin_user_id,can_edit_delegates,profile) VALUES (?,?,1,?)',
      [
        edition.id,
        accounts.manager.id,
        JSON.stringify({ full_name: 'DEMO Relationship Manager', mobile: '+919000000001' }),
      ],
    );
  }
  const organisations = [];
  for (let n = 1; n <= 2; n++) {
    const company = `DEMO Provider ${n}`,
      email = `ops-demo-provider-${n}@example.invalid`;
    let [account] = await query('SELECT id FROM provider_accounts WHERE email=?', [email]);
    if (!account) {
      const a = await query(
        "INSERT INTO provider_accounts(email,password_hash,company_name,company_key,booth_code,event_year,is_active) VALUES (?,?,?,?,'BR-1',2027,1)",
        [
          email,
          await bcrypt.hash(password, 10),
          company,
          crypto.createHash('sha256').update(company).digest('hex'),
        ],
      );
      account = { id: a.insertId };
    }
    accounts[`provider${n}`] = { id: account.id, email, password };
    let [profile] = await sql(
      `SELECT organisation_id FROM ops_provider_profiles WHERE event_id=? AND JSON_UNQUOTE(JSON_EXTRACT(details,'$.company_name'))=?`,
      [edition.id, company],
    );
    if (!profile) {
      const org = await sql('INSERT INTO ops_provider_organisations(public_id,name) VALUES (?,?)', [
        crypto.randomUUID(),
        company,
      ]);
      const details = JSON.stringify({
        company_name: company,
        description: 'Synthetic service provider for the local rehearsal.',
        service_categories: n === 1 ? 'Retail software' : 'Store design',
        products_services:
          n === 1 ? 'Inventory and customer relationship software' : 'Retail design and displays',
        contact_person: 'DEMO Operator',
        email,
        mobile: '+919000000002',
      });
      await sql(
        "INSERT INTO ops_provider_profiles(event_id,organisation_id,details,approved_details,approval_status) VALUES (?,?,?,?,'approved')",
        [edition.id, org.insertId, details, details],
      );
      const b = await sql(
        'INSERT INTO ops_booth_allocations(event_id,organisation_id,booth_code,capacity) VALUES (?,?,?,?)',
        [edition.id, org.insertId, `DEMO-${n}`, n === 1 ? 2 : 1],
      );
      await sql(
        'INSERT INTO ops_operator_memberships(event_id,organisation_id,allocation_id,account_id,capacity) VALUES (?,?,?,?,1)',
        [edition.id, org.insertId, b.insertId, account.id],
      );
      profile = { organisation_id: org.insertId };
    }
    organisations.push(profile.organisation_id);
  }
  let participants = await sql('SELECT id,full_name FROM ops_participants WHERE event_id=? ORDER BY id', [
    edition.id,
  ]);
  if (!participants.length) {
    const photo = await sharp({ create: { width: 180, height: 220, channels: 3, background: '#e9d6d7' } })
      .jpeg()
      .toBuffer();
    await fs.mkdir(privateAssetRoot, { recursive: true, mode: 0o750 });
    for (const [name, company, category] of [
      ['DEMO Asha Mehta', 'DEMO Jewellers', 'delegate'],
      ['DEMO Bharat Shah', 'DEMO Gold House', 'delegate'],
      ['DEMO Charu Rao', 'DEMO Diamonds', 'delegate'],
      ['DEMO Provider Representative', 'DEMO Provider 1', 'provider_representative'],
    ]) {
      const p = await sql(
        "INSERT INTO ops_participants(public_id,event_id,category,full_name,company,designation,email,mobile,whatsapp,city,state,country,business_category,service_interests,product_interests,approval_status) VALUES (?,?,?,?,?,'Director','demo-retailer@example.invalid','+919000000003','+919000000003','Mumbai','Maharashtra','India','Jewellery retailer',?,?,'approved')",
        [
          crypto.randomUUID(),
          edition.id,
          category,
          name,
          company,
          JSON.stringify(['Retail software', 'Store design']),
          JSON.stringify(['Customer engagement']),
        ],
      );
      const key = `${crypto.randomUUID()}.jpg`;
      await fs.writeFile(path.join(privateAssetRoot, key), photo, { mode: 0o640 });
      const asset = await sql(
        "INSERT INTO ops_assets(participant_id,uploaded_by,storage_key,mime_type,byte_size,content_hash) VALUES (?,?,?,'image/jpeg',?,?)",
        [
          p.insertId,
          accounts.admin.id,
          key,
          photo.length,
          crypto.createHash('sha256').update(photo).digest('hex'),
        ],
      );
      await sql('UPDATE ops_participants SET photo_asset_id=? WHERE id=?', [asset.insertId, p.insertId]);
      if (category === 'delegate')
        await sql(
          'INSERT INTO ops_rm_assignments(participant_id,event_id,manager_user_id,assigned_by) VALUES (?,?,?,?)',
          [p.insertId, edition.id, accounts.manager.id, accounts.admin.id],
        );
      else
        await sql('INSERT INTO ops_representatives(participant_id,organisation_id) VALUES (?,?)', [
          p.insertId,
          organisations[0],
        ]);
    }
    participants = await sql('SELECT id,full_name FROM ops_participants WHERE event_id=? ORDER BY id', [
      edition.id,
    ]);
  }
  const passes = [];
  for (const p of participants) {
    const issued = await issueIndividualPass(edition.id, p.id, {
      id: accounts.admin.id,
      role: 'administrator',
      is_active: 1,
    });
    passes.push({
      ...p,
      pass_number: issued.pass_number,
      url: `${config.clientOrigin}/event-pass/#token=${encodeURIComponent(issued.token)}`,
    });
  }
  console.log(
    JSON.stringify(
      {
        warning: 'Synthetic local test accounts only. Never seed these on production.',
        edition_id: edition.id,
        accounts,
        passes,
      },
      null,
      2,
    ),
  );
} finally {
  await operationsPool.end();
  await pool.end();
}
