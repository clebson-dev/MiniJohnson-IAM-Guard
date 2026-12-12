import path from 'node:path';
import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import { config } from './config.js';
import { closePool } from './db.js';
import { assertSameOrigin } from './auth.js';
import { startJobs, stopJobs } from './jobs.js';
import authRoutes from './routes/auth.js';
import coreRoutes from './routes/core.js';
import adminRoutes from './routes/admin.js';

const app = Fastify({
  logger: {
    level: config.logLevel,
    transport:
      config.nodeEnv === 'development'
        ? { target: 'pino-pretty', options: { translateTime: 'SYS:standard', ignore: 'pid,hostname' } }
        : undefined,
  },
  trustProxy: config.trustProxy,
  bodyLimit: 1_048_576,
  disableRequestLogging: config.nodeEnv === 'production',
});

await app.register(cookie);

await app.register(helmet, {
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", 'data:'],
      fontSrc: ["'self'"],
      connectSrc: ["'self'"],
      frameAncestors: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
      objectSrc: ["'none'"],
      ...(config.nodeEnv === 'production' ? { upgradeInsecureRequests: [] } : {}),
    },
  },
  crossOriginEmbedderPolicy: false,
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
});

await app.register(rateLimit, {
  global: true,
  max: 300,
  timeWindow: '1 minute',
  allowList: [],
});

app.addHook('onRequest', async (request, reply) => {
  const pathname = request.url.split('?')[0];
  if (!config.setupEnabled && pathname === '/setup.html') {
    return reply.callNotFound();
  }
  if (request.url.startsWith('/api/')) {
    assertSameOrigin(request);
  }
});

app.addHook('onSend', async (request, reply, payload) => {
  reply.header('X-Content-Type-Options', 'nosniff');
  if (
    request.url.startsWith('/api/auth') ||
    request.url.startsWith('/api/setup') ||
    request.url.startsWith('/api/enrollment')
  ) {
    reply.header('Cache-Control', 'no-store');
  } else if (!request.url.startsWith('/api/')) {
    reply.header('Cache-Control', 'no-cache');
  }
  return payload;
});

app.setErrorHandler((error, request, reply) => {
  const statusCode = error.statusCode && error.statusCode >= 400 ? error.statusCode : 500;
  if (statusCode >= 500) {
    request.log.error({ err: error }, 'erro não tratado');
  }
  return reply.status(statusCode).send({
    error: statusCode >= 500 && config.nodeEnv === 'production' ? 'Erro interno do servidor.' : error.message,
    code: error.code || 'ERROR',
    ...(error.validation ? { details: error.validation } : {}),
  });
});

await app.register(authRoutes);
await app.register(coreRoutes);
await app.register(adminRoutes);

await app.register(fastifyStatic, {
  root: path.join(config.root, 'public'),
  prefix: '/',
  index: ['index.html'],
  cacheControl: false,
});

app.setNotFoundHandler((request, reply) => {
  if (request.url.startsWith('/api/')) {
    return reply.code(404).send({ error: 'Recurso não encontrado.', code: 'NOT_FOUND' });
  }
  return reply.code(404).sendFile('404.html');
});

// Pequeno endpoint de prontidão para o healthcheck do Docker/Cloudflare.
app.get('/healthz', async () => ({ ok: true, mode: config.appMode }));

try {
  await app.listen({ port: config.port, host: config.host });
  if (config.jobsEnabled) startJobs(app);
  app.log.info(
    `MiniJohnson IAM Guard em execução — modo ${config.appMode}, porta ${config.port}`,
  );
} catch (error) {
  app.log.error(error);
  process.exit(1);
}

let shuttingDown = false;
async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  app.log.info(`recebido ${signal}; encerrando...`);
  stopJobs();
  await app.close();
  await closePool();
  process.exit(0);
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
