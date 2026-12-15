import './environment.js';
import pg from 'pg';
import { runMigrations } from './persistence/migrations.js';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is required');
const pool = new pg.Pool({ connectionString: url, max: 1 });
try {
  const applied = await runMigrations(pool);
  console.log(applied.length ? `applied migrations: ${applied.join(', ')}` : 'database is up to date');
} finally {
  await pool.end();
}
