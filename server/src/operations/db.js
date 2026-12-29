import mysql from 'mysql2/promise';
import { config } from '../config.js';
export const operationsPool = mysql.createPool({ ...config.db, timezone: 'Z', connectionLimit: 5 });
export async function withOperationsConnection(callback) {
  const db = await operationsPool.getConnection();
  try {
    await db.query("SET time_zone='+00:00'");
    return await callback(db);
  } finally {
    db.release();
  }
}
export async function operationsQuery(sql, values = []) {
  return withOperationsConnection(async (db) => (await db.execute(sql, values))[0]);
}
