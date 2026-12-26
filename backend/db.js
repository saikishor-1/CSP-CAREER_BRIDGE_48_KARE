const { Pool } = require('pg');
const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const connectionString = process.env.DATABASE_URL;

let pool = null;
let isConnected = false;

if (connectionString) {
  pool = new Pool({
    connectionString,
    ssl: { rejectUnauthorized: false },
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 5000,
  });

  pool.on('error', (err) => {
    console.error('Unexpected error on idle Neon PostgreSQL client', err);
  });
}

/**
 * Execute a query with connection check and safe fallback support
 */
async function query(text, params) {
  if (!pool) {
    throw new Error('Neon PostgreSQL pool is not initialized');
  }
  const start = Date.now();
  const res = await pool.query(text, params);
  const duration = Date.now() - start;
  // debug log query timing if slow
  if (duration > 500) {
    console.log('Executed query', { text: text.slice(0, 100), duration, rows: res.rowCount });
  }
  return res;
}

/**
 * Check Neon Database Connectivity
 */
async function checkNeonHealth() {
  try {
    if (!pool) return { status: 'disabled', message: 'No connection string provided' };
    const res = await pool.query('SELECT version(), current_database(), current_user, NOW() as now;');
    isConnected = true;
    return {
      status: 'connected',
      database: res.rows[0].current_database,
      user: res.rows[0].current_user,
      now: res.rows[0].now,
      version: res.rows[0].version
    };
  } catch (err) {
    isConnected = false;
    return { status: 'error', error: err.message };
  }
}

/**
 * Neon Service Integration: Neon Functions
 * Invokes a deployed Neon serverless function
 */
async function invokeNeonFunction(slug = 'hello') {
  const url = process.env.NEON_FUNCTION_HELLO_URL || 'https://br-still-darkness-aoxltxe4-hello.compute.c-2.ap-southeast-1.aws.neon.tech/';
  try {
    const response = await fetch(url);
    const text = await response.text();
    return { success: true, status: response.status, data: text };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

module.exports = {
  pool,
  query,
  checkNeonHealth,
  invokeNeonFunction
};
