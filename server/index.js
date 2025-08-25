// server/index.js
import 'dotenv/config'
import fs from 'fs'
import express from 'express'
import cookieParser from 'cookie-parser'
import cors from 'cors'
import morgan from 'morgan'
import jwt from 'jsonwebtoken'
import Stripe from 'stripe'
import path from 'path'
import { fileURLToPath } from 'url'
import { db, ensureSchema } from './db.js'
import { PACKS } from './packs.js'
// import { mountAdmin } from './admin.js' // отключено из-за Node 22 + JSON assert

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const app = express()

// ---- ENV ----
const PORT = process.env.PORT || 4000
const CLIENT_URL = process.env.CLIENT_URL || 'http://localhost:5173'
const JWT_SECRET = process.env.JWT_SECRET || 'dev_secret_change_me'
const DISABLE_ADMIN = !!process.env.DISABLE_ADMIN

// Платежи: если нет ключа или стоит DISABLE_PAYMENTS=1 — мок-режим
const PAY_ENABLED = !!process.env.STRIPE_SECRET_KEY && !process.env.DISABLE_PAYMENTS
const stripe = PAY_ENABLED ? new Stripe(process.env.STRIPE_SECRET_KEY) : null
console.log(`[payments] mode = ${PAY_ENABLED ? 'STRIPE' : 'MOCK'}`)
console.log(`[admin]    ${DISABLE_ADMIN ? 'DISABLED' : 'ENABLED'}`)

// ---- CORS / LOG / COOKIES ----
app.use(cors({ origin: CLIENT_URL, credentials: true }))
app.use(morgan('dev'))
app.use(cookieParser())

// ---- STRIPE WEBHOOK (ставим ДО json-парсера!) ----
if (PAY_ENABLED) {
  app.post('/api/pay/webhook', express.raw({ type: 'application/json' }), async (req, res) => {
    const sig = req.headers['stripe-signature']
    let event
    try {
      event = stripe.webhooks.constructEvent(req.body, sig, process.env.STRIPE_WEBHOOK_SECRET)
    } catch (err) {
      console.error('Webhook signature verification failed:', err.message)
      return res.status(400).send(`Webhook Error: ${err.message}`)
    }

    if (event.type === 'checkout.session.completed') {
      const session = event.data.object
      const { userId, packId } = session.metadata || {}
      const stripeSessionId = session.id
      try {
        const existing = await db('orders').where({ stripe_session_id: stripeSessionId }).first()
        if (existing && existing.status === 'paid') return res.json({ received: true })

        const pack = PACKS[packId]
        if (!pack || !userId) return res.json({ received: true })

        if (!existing) {
          await db('orders').insert({
            user_id: userId,
            pack_id: pack.id,
            gems: pack.gems,
            amount_cents: pack.amount_cents,
            currency: 'usd',
            stripe_session_id: stripeSessionId,
            status: 'paid'
          })
        } else {
          await db('orders').where({ id: existing.id }).update({ status: 'paid' })
        }

        const prof = await db('profiles').where({ user_id: userId }).first()
        await db('profiles').where({ user_id: userId }).update({
          gems: (prof?.gems ?? 0) + pack.gems,
          updated_at: db.fn.now()
        })

        await db('transactions').insert({
          user_id: userId,
          type: 'credit',
          gems: pack.gems,
          coins: 0,
          meta: JSON.stringify({ source: 'stripe', sessionId: stripeSessionId, packId: pack.id })
        })
      } catch (e) {
        console.error('Webhook handler error:', e)
      }
    }
    res.json({ received: true })
  })
}

// ---- JSON-PARSER ДЛЯ ОСТАЛЬНЫХ РОУТОВ ----
app.use(express.json())

// ---- JWT ----
function sign(userId) {
  return jwt.sign({ sub: userId }, JWT_SECRET, { expiresIn: '30d' })
}
function auth(req, res, next) {
  const token = req.cookies?.sid
  if (!token) return res.status(401).json({ ok: false, error: 'unauthorized' })
  try {
    const payload = jwt.verify(token, JWT_SECRET)
    req.userId = payload.sub
    next()
  } catch {
    return res.status(401).json({ ok: false, error: 'invalid_token' })
  }
}

// ---- AUTH ----
app.post('/api/auth/login', async (req, res) => {
  const { userId, displayName } = req.body || {}
  if (!userId) return res.status(400).json({ ok: false, error: 'userId_required' })

  const existed = await db('users').where({ id: userId }).first()
  if (!existed) {
    await db('users').insert({ id: userId, display_name: displayName || userId })
    await db('profiles').insert({ user_id: userId, coins: 1000, gems: 100, free_spins: 0, bet_per_line: 2 })
  } else if (displayName && existed.display_name !== displayName) {
    await db('users').where({ id: userId }).update({ display_name: displayName })
  }

  const token = sign(userId)
  res.cookie('sid', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: false, // прод: true + https
    maxAge: 1000 * 60 * 60 * 24 * 30
  })
  res.json({ ok: true, user: { userId, displayName: displayName || existed?.display_name || userId } })
})

app.post('/api/auth/logout', (req, res) => {
  res.clearCookie('sid')
  res.json({ ok: true })
})

app.get('/api/auth/me', auth, async (req, res) => {
  const u = await db('users').where({ id: req.userId }).first()
  res.json({ ok: true, user: { userId: u.id, displayName: u.display_name } })
})

// ---- PROFILE ----
app.get('/api/profile', auth, async (req, res) => {
  const p = await db('profiles').where({ user_id: req.userId }).first()
  if (!p) return res.json({ ok: true, data: null })
  res.json({
    ok: true,
    data: { coins: p.coins, gems: p.gems, freeSpins: p.free_spins, betPerLine: p.bet_per_line }
  })
})

app.post('/api/profile', auth, async (req, res) => {
  const { coins, gems, freeSpins, betPerLine } = req.body || {}
  const p = await db('profiles').where({ user_id: req.userId }).first()
  if (!p) return res.status(404).json({ ok: false, error: 'profile_not_found' })

  const safe = {
    coins: Number.isFinite(coins) ? Math.max(0, Math.floor(coins)) : p.coins,
    gems: Number.isFinite(gems) ? Math.max(0, Math.floor(gems)) : p.gems,
    free_spins: Number.isFinite(freeSpins) ? Math.max(0, Math.floor(freeSpins)) : p.free_spins,
    bet_per_line: Number.isFinite(betPerLine) ? Math.max(1, Math.floor(betPerLine)) : p.bet_per_line
  }
  await db('profiles').where({ user_id: req.userId }).update({ ...safe, updated_at: db.fn.now() })
  res.json({ ok: true })
})

// ---- PAYMENTS ----
app.post('/api/pay/checkout', auth, async (req, res) => {
  const { packId } = req.body || {}
  const pack = PACKS[packId]
  if (!pack) return res.status(400).json({ ok: false, error: 'unknown_pack' })

  if (!PAY_ENABLED) {
    // MOCK: сразу начисляем 💎
    const p = await db('profiles').where({ user_id: req.userId }).first()
    await db('profiles').where({ user_id: req.userId }).update({
      gems: (p?.gems ?? 0) + pack.gems, updated_at: db.fn.now()
    })
    await db('transactions').insert({
      user_id: req.userId, type: 'credit', gems: pack.gems, coins: 0,
      meta: JSON.stringify({ source: 'mock', packId: pack.id })
    })
    await db('orders').insert({
      user_id: req.userId, pack_id: pack.id, gems: pack.gems,
      amount_cents: pack.amount_cents, currency: 'usd', status: 'paid'
    })
    return res.json({ ok: true, mocked: true, gemsAdded: pack.gems })
  }

  // STRIPE: создаём сессию
  await db('orders').insert({
    user_id: req.userId, pack_id: pack.id, gems: pack.gems,
    amount_cents: pack.amount_cents, currency: 'usd', status: 'pending'
  })

  const session = await stripe.checkout.sessions.create({
    mode: 'payment',
    line_items: [{
      quantity: 1,
      price_data: {
        currency: 'usd',
        product_data: { name: pack.title },
        unit_amount: pack.amount_cents
      }
    }],
    success_url: `${CLIENT_URL}/?purchase=success`,
    cancel_url: `${CLIENT_URL}/?purchase=cancel`,
    metadata: { userId: req.userId, packId: pack.id }
  })

  res.json({ ok: true, url: session.url })
})

// ---- DB + ADMIN (динамический импорт, чтобы не падать на Node 22)
await ensureSchema()

if (!DISABLE_ADMIN) {
  try {
    const { mountAdmin } = await import('./admin.js')
    await mountAdmin(app)
  } catch (e) {
    console.error('Admin mount failed. Set DISABLE_ADMIN=1 to skip. Error:', e?.message || e)
  }
}

// ---- PROD: раздача сборки фронта ----
const dist = path.join(__dirname, '..', 'dist')
app.use(express.static(dist))

// app.get('/:path*', (req, res, next) => {
//   if (req.path.startsWith('/api') || req.path.startsWith('/admin')) return next()
//   res.sendFile(path.join(dist, 'index.html'), err => { if (err) next() })
// })

// ✅ надёжный фоллбек без шаблонов (не трогает path-to-regexp)
app.use((req, res, next) => {
  if (req.method !== 'GET') return next()
  if (req.path.startsWith('/api') || req.path.startsWith('/admin')) return next()
  // если index.html отсутствует — просто отдаём 404 дальше
  res.sendFile(path.join(dist, 'index.html'), (err) => {
    if (err) next()
  })
})

// ---- HEALTH / ROOT (dev-friendly) ----

// health-check (для пинга/проверки)
app.get('/health', (req, res) => {
  res.json({ ok: true, service: 'emrilox-api', mode: PAY_ENABLED ? 'STRIPE' : 'MOCK' })
})

// если нет собранного фронта (dist/index.html отсутствует) — показываем подсказку на корне
const hasBuiltIndex = (() => {
  try { return fs.existsSync(path.join(dist, 'index.html')) } catch { return false }
})()

if (!hasBuiltIndex) {
  app.get('/', (req, res) => {
    res.type('text').send('API is running.\nOpen the frontend on http://localhost:5173')
  })
}


// ---- START ----
app.listen(PORT, () => {
  console.log(`Server on http://localhost:${PORT}`)
})
