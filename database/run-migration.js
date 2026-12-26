const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');
require('dotenv').config({ path: path.join(__dirname, '../backend/.env') });

async function run() {
  // Target MUST be development branch
  const devUrl = process.env.DATABASE_URL_DEV || process.env.DATABASE_URL ||
    'postgresql://neondb_owner:npg_5WhxvaLoJcN4@ep-bitter-firefly-ao708l5z.c-2.ap-southeast-1.aws.neon.tech/neondb?sslmode=require';

  // Safeguard: Ensure target is NOT production
  if (devUrl.includes('ep-weathered-boat-ao1dtgb3')) {
    console.error('FATAL SAFEGUARD: Refusing to run migrations on production host ep-weathered-boat-ao1dtgb3!');
    process.exit(1);
  }

  console.log('Connecting to isolated development branch...');
  const pool = new Pool({ connectionString: devUrl, ssl: { rejectUnauthorized: false } });

  try {
    const client = await pool.connect();
    console.log('Connected successfully.');

    const checkHost = await client.query('SELECT inet_server_addr(), current_database(), current_user');
    console.log('Database verification:', checkHost.rows[0]);

    const migrationsDir = path.join(__dirname, 'migrations');
    const migrationFiles = fs.readdirSync(migrationsDir)
      .filter(f => f.endsWith('.sql') && !f.endsWith('_down.sql'))
      .sort();

    for (const file of migrationFiles) {
      const sqlPath = path.join(migrationsDir, file);
      const sql = fs.readFileSync(sqlPath, 'utf8');
      console.log(`Applying migration ${file}...`);
      await client.query('BEGIN');
      await client.query(sql);
      await client.query('COMMIT');
      console.log(`Migration ${file} applied successfully to rag-dev branch!`);
    }

    // Verify created tables
    const tables = await client.query(`
      SELECT table_name FROM information_schema.tables 
      WHERE table_schema = 'public' AND table_name IN ('active_exam_sessions', 'rag_documents', 'rag_chunks', 'user_learning_plans')
      ORDER BY table_name
    `);
    console.log('Verified tables in rag-dev:', tables.rows.map(r => r.table_name));

    client.release();
  } catch (err) {
    console.error('Migration failed:', err);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

run();
