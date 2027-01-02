import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { GlobalExceptionFilter } from './common/global-exception.filter';
import { reportApiError } from './common/sentry.util';

async function bootstrap() {
  if (process.env.NODE_ENV === 'production') {
    const jwtSecret = (process.env.JWT_ACCESS_SECRET ?? '').trim();
    if (!jwtSecret) {
      throw new Error(
        'FATAL: JWT_ACCESS_SECRET must be set in production before starting roomlelo-api.',
      );
    }
    if (jwtSecret.length < 32) {
      console.warn(
        'WARNING: JWT_ACCESS_SECRET is shorter than 32 characters; rotate to a strong random secret.',
      );
    }
    if (!(process.env.OTP_HMAC_SECRET ?? '').trim()) {
      console.warn(
        'WARNING: OTP_HMAC_SECRET is unset; sharing JWT_ACCESS_SECRET for OTP HMAC hashing.',
      );
    }
  }

  const app = await NestFactory.create(AppModule, { rawBody: true });
  app.useGlobalFilters(new GlobalExceptionFilter());
  app.enableShutdownHooks();

  process.on('unhandledRejection', (reason) => {
    console.error('Unhandled Promise rejection:', reason);
    void reportApiError(reason, { tags: { source: 'unhandledRejection' } });
  });
  process.on('uncaughtException', (err) => {
    console.error('Uncaught exception:', err);
    const forceExit = setTimeout(() => process.exit(1), 3000);
    forceExit.unref();
    void reportApiError(err, { tags: { source: 'uncaughtException' } }).finally(() =>
      void app.close().finally(() => process.exit(1)),
    );
  });

  // Baseline security headers & remove server fingerprint
  const httpAdapter = app.getHttpAdapter();
  const instance = httpAdapter.getInstance() as {
    disable?: (name: string) => void;
    set?: (name: string, val: unknown) => void;
    use?: (fn: (req: unknown, res: { setHeader: (k: string, v: string) => void }, next: () => void) => void) => void;
    get?: (path: string, handler: (req: unknown, res: { json: (body: unknown) => void }) => void) => void;
  };
  instance.disable?.('x-powered-by');
  // Trust Render's reverse proxy hop so req.ip & IP rate limits see the real client IP
  instance.set?.('trust proxy', 1);
  instance.use?.((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-XSS-Protection', '0');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(self)');
    if (process.env.NODE_ENV === 'production') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

  const swaggerEnabled =
    process.env.NODE_ENV !== 'production' || process.env.ENABLE_SWAGGER === 'true';

  // Friendly root landing response so visiting the API URL directly returns 200 OK
  instance.get?.('/', (_req, res) => {
    res.json({
      service: 'roomlelo-api',
      status: 'ok',
      city: 'Indore',
      scope: 'rooms_and_flats_v1',
      health: '/api/v1/health',
      ...(swaggerEnabled ? { docs: '/api/docs' } : {}),
    });
  });

  const envOrigins = (process.env.APP_BASE_URL ?? 'http://localhost:3000')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  // Explicit production frontend origins so trailing slashes or stale APP_BASE_URL
  // never block login/API calls from the live KamraLelo Vercel deployment.
  const knownProdOrigins =
    process.env.NODE_ENV === 'production'
      ? ['https://kamralelo.vercel.app']
      : ['http://localhost:3000'];
  const allowedOrigins = Array.from(new Set([...envOrigins, ...knownProdOrigins]));

  app.enableCors({
    origin: (
      origin: string | undefined,
      callback: (err: Error | null, allow?: boolean) => void,
    ) => {
      // Allow server-to-server / curl requests with no Origin header
      if (!origin) return callback(null, true);
      const clean = origin.replace(/\/+$/, '');
      if (allowedOrigins.includes(clean)) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    credentials: true,
  });

  app.setGlobalPrefix('api/v1');

  if (swaggerEnabled) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('KamraLelo API')
      .setDescription('Verified Rooms & Flats Marketplace API (v1.1 Scope)')
      .setVersion('0.1.0')
      .addBearerAuth()
      .build();
    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/docs', app, document);
  }

  const port = Number(process.env.PORT ?? 4000);
  await app.listen(port, '0.0.0.0');
  console.log(`KamraLelo API running on http://0.0.0.0:${port}/api/v1`);
  if (swaggerEnabled) {
    console.log(`Swagger docs available at http://0.0.0.0:${port}/api/docs`);
  }
}

bootstrap().catch((err) => {
  console.error('Fatal API startup error:', err);
  process.exit(1);
});
