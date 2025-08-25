import AdminJS from 'adminjs'
import { Database, Resource } from '@adminjs/sql'
import AdminJSExpress from '@adminjs/express'
import { db } from './db.js'

AdminJS.registerAdapter({ Database, Resource })

export async function mountAdmin(app) {
  const dba = new AdminJS({
    databases: [],
    resources: [
      { resource: { model: 'users',    client: db } },
      { resource: { model: 'profiles', client: db } },
      { resource: { model: 'orders',   client: db } },
      { resource: { model: 'transactions', client: db } }
    ],
    rootPath: '/admin',
    branding: {
      companyName: 'Emrilox Admin',
      softwareBrothers: false
    }
  })

  const ADMIN_EMAIL = process.env.ADMIN_EMAIL
  const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD

  const router = AdminJSExpress.buildAuthenticatedRouter(
    dba,
    {
      authenticate: async (email, password) =>
        email === ADMIN_EMAIL && password === ADMIN_PASSWORD ? { email } : null,
      cookiePassword: process.env.JWT_SECRET
    },
    null,
    { resave: false, saveUninitialized: true }
  )

  app.use(dba.options.rootPath, router)
}
