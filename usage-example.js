// one place for the canonical cookie setup
const defaultCookieOpts = {
  name: 'talent-manager',
  keys: [secrets.api.cookie_key],
  maxAge: 90 * 24 * 60 * 60 * 1000, // 90 days
}

function appFactory({
  dbInstance = defaultDB,
  sessionMW = sessionDecoder,
  cookieOpts = defaultCookieOpts,
  enableLogging = true,
  loggerFormat = 'dev',
} = {}) {
  const app = express()
  app.use(express.json())
  app.use(scannerLimiter)

  // CORS setup - allow all origins for now, can be restricted in production
  app.use(
    cors({
      origin: true,
      credentials: true,
    }),
  )

  if (enableLogging) {
    // Use custom logger that logs to both console and file
    const loggers = createLogger()
    loggers.forEach((logger) => app.use(logger))
  }

  app.use(cookieSession(cookieOpts))
  app.use(sessionMW)

  app.set('db', dbInstance)

  return app
}
