import type { NestExpressApplication } from "@nestjs/platform-express";
import { DocumentBuilder, SwaggerModule, type OpenAPIObject } from "@nestjs/swagger";
import cookieParser from "cookie-parser";
import type { NextFunction, Request, Response } from "express";
import helmet from "helmet";
import { CSRF_HEADER } from "./common/security/csrf.guard";
import { TOKEN_TRANSPORT_HEADER } from "./auth/auth.cookies";
import { type AppConfig } from "./config/env.schema";

export const DOCS_PATH = "docs";

export function buildOpenApiDocument(app: NestExpressApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle("Nexus IQ API")
    .setDescription("Esports intelligence platform API. Errors use RFC 9457 application/problem+json.")
    .setVersion("0.1.0")
    .addBearerAuth()
    .addCookieAuth("nx_access")
    .build();
  return SwaggerModule.createDocument(app, config);
}

/** HTTP hardening and cross-cutting middleware. Shared by main.ts and the e2e test harness. */
export function configureApp(app: NestExpressApplication, config: AppConfig): void {
  app.set("trust proxy", config.TRUST_PROXY_HOPS);
  app.useBodyParser("json", { limit: "1mb" });

  // JSON API: nothing should ever be rendered or framed. Swagger UI needs a slightly looser policy.
  const apiHelmet = helmet({
    contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
    crossOriginResourcePolicy: { policy: "same-site" },
    strictTransportSecurity: config.NODE_ENV === "production" ? { maxAge: 31_536_000, includeSubDomains: true } : false,
  });
  const docsHelmet = helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        imgSrc: ["'self'", "data:"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        scriptSrc: ["'self'"],
        frameAncestors: ["'none'"],
      },
    },
  });
  app.use((req: Request, res: Response, next: NextFunction) =>
    (req.path.startsWith(`/${DOCS_PATH}`) ? docsHelmet : apiHelmet)(req, res, next),
  );
  app.use(cookieParser());

  if (config.CORS_ORIGINS.length > 0) {
    app.enableCors({
      origin: config.CORS_ORIGINS,
      credentials: true,
      methods: ["GET", "POST", "PATCH", "PUT", "DELETE"],
      allowedHeaders: ["content-type", "authorization", CSRF_HEADER, "x-request-id", TOKEN_TRANSPORT_HEADER],
      exposedHeaders: ["x-request-id"],
      maxAge: 600,
    });
  }

  if (config.SWAGGER_ENABLED) {
    SwaggerModule.setup(DOCS_PATH, app, () => buildOpenApiDocument(app), { jsonDocumentUrl: `${DOCS_PATH}/openapi.json` });
  }
  app.enableShutdownHooks();
}
