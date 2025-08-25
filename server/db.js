import knex from 'knex'
import path from 'path'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

// SQLite файл хранится в папке server/
export const db = knex({
  client: 'sqlite3',
  connection: { filename: path.join(__dirname, 'data.sqlite') },
  useNullAsDefault: true
})

export async function ensureSchema() {
  const hasUsers = await db.schema.hasTable('users')
  if (!hasUsers) {
    await db.schema.createTable('users', t => {
      t.string('id').primary()            // userId из твоего клиента
      t.string('display_name')
      t.timestamp('created_at').defaultTo(db.fn.now())
    })
  }

  const hasProfiles = await db.schema.hasTable('profiles')
  if (!hasProfiles) {
    await db.schema.createTable('profiles', t => {
      t.string('user_id').primary().references('users.id')
      t.integer('coins').notNullable().defaultTo(1000)
      t.integer('gems').notNullable().defaultTo(100)
      t.integer('free_spins').notNullable().defaultTo(0)
      t.integer('bet_per_line').notNullable().defaultTo(2)
      t.timestamp('updated_at').defaultTo(db.fn.now())
    })
  }

  const hasOrders = await db.schema.hasTable('orders')
  if (!hasOrders) {
    await db.schema.createTable('orders', t => {
      t.increments('id').primary()
      t.string('user_id').notNullable().references('users.id')
      t.string('pack_id').notNullable()
      t.integer('gems').notNullable()
      t.integer('amount_cents').notNullable()
      t.string('currency').notNullable().defaultTo('usd')
      t.string('stripe_session_id').unique()
      t.string('status').notNullable().defaultTo('pending') // pending|paid|failed
      t.timestamp('created_at').defaultTo(db.fn.now())
    })
  }

  const hasTx = await db.schema.hasTable('transactions')
  if (!hasTx) {
    await db.schema.createTable('transactions', t => {
      t.increments('id').primary()
      t.string('user_id').notNullable().references('users.id')
      t.string('type').notNullable() // credit/debit
      t.integer('gems').notNullable().defaultTo(0)
      t.integer('coins').notNullable().defaultTo(0)
      t.json('meta')
      t.timestamp('created_at').defaultTo(db.fn.now())
    })
  }
}
