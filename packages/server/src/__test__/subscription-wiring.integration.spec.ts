import {
  GUARDS_METADATA,
  MODULE_METADATA,
  PATH_METADATA,
} from '@nestjs/common/constants';
import { describe, expect, it } from 'vitest';
import { AppModule } from '../app.module.js';
import { AdminAccessModule } from '../modules/admin-access/admin-access.module.js';
import { AdminAuthController } from '../modules/admin-access/api/admin-auth.controller.js';
import { AdvisoryModule } from '../modules/advisory/advisory.module.js';
import { AssistantModule } from '../modules/assistant/assistant.module.js';
import { AdminBillingController } from '../modules/billing/api/admin-billing.controller.js';
import { QuotaService } from '../modules/billing/application/quota.service.js';
import { BillingModule } from '../modules/billing/billing.module.js';
import { DiagnosisModule } from '../modules/diagnosis/diagnosis.module.js';
import { KnowledgeController } from '../modules/knowledge/api/knowledge.controller.js';
import { NewsAdminController } from '../modules/news/api/news-admin.controller.js';
import { WeatherController } from '../modules/weather/api/weather.controller.js';
import { AdminAuthGuard } from '../shared/auth/admin-auth.guard.js';
import { IS_PUBLIC_KEY } from '../shared/auth/decorators.js';

type Controller = new (...args: never[]) => unknown;

interface RouteInfo {
  controller: Controller;
  method: string;
  path: string;
  guards: unknown[];
  isPublic: boolean;
}

function moduleMetadata<T>(key: string, target: unknown): T[] {
  return (Reflect.getMetadata(key, target as object) as T[] | undefined) ?? [];
}

function collectControllers(
  target: unknown,
  seen = new Set<unknown>(),
): Controller[] {
  if (!target || seen.has(target)) return [];
  seen.add(target);
  const controllers = new Set<Controller>(
    moduleMetadata<Controller>(MODULE_METADATA.CONTROLLERS, target),
  );
  for (const imported of moduleMetadata<unknown>(
    MODULE_METADATA.IMPORTS,
    target,
  )) {
    const moduleTarget =
      typeof imported === 'function'
        ? imported
        : imported && typeof imported === 'object' && 'module' in imported
          ? (imported as { module?: unknown }).module
          : undefined;
    if (!moduleTarget) continue;
    for (const controller of collectControllers(moduleTarget, seen)) {
      controllers.add(controller);
    }
  }
  return [...controllers];
}

function routesOf(controller: Controller): RouteInfo[] {
  const controllerPath = String(
    Reflect.getMetadata(PATH_METADATA, controller) ?? '',
  ).replace(/^\/+|\/+$/g, '');
  const classGuards =
    (Reflect.getMetadata(GUARDS_METADATA, controller) as
      | unknown[]
      | undefined) ?? [];
  const classPublic =
    (Reflect.getMetadata(IS_PUBLIC_KEY, controller) as boolean | undefined) ??
    false;
  const routes: RouteInfo[] = [];
  for (const name of Object.getOwnPropertyNames(controller.prototype)) {
    if (name === 'constructor') continue;
    const handler = (controller.prototype as Record<string, unknown>)[name];
    if (typeof handler !== 'function') continue;
    const methodPath = Reflect.getMetadata(PATH_METADATA, handler) as
      | string
      | undefined;
    if (methodPath === undefined) continue;
    const methodName = String(Reflect.getMetadata('method', handler) ?? '');
    const methodGuards =
      (Reflect.getMetadata(GUARDS_METADATA, handler) as
        | unknown[]
        | undefined) ?? [];
    const methodPublic = Reflect.getMetadata(IS_PUBLIC_KEY, handler) as
      | boolean
      | undefined;
    const path = `/${[
      'api/v1',
      controllerPath,
      String(methodPath).replace(/^\/+|\/+$/g, ''),
    ]
      .filter(Boolean)
      .join('/')}`;
    routes.push({
      controller,
      method: methodName,
      path,
      guards: [...classGuards, ...methodGuards],
      isPublic: methodPublic ?? classPublic,
    });
  }
  return routes;
}

describe('subscription feature wiring', () => {
  it('registers billing and admin-access and shares QuotaService with the callers', () => {
    const appImports = moduleMetadata<unknown>(
      MODULE_METADATA.IMPORTS,
      AppModule,
    );
    expect(appImports).toContain(BillingModule);
    expect(appImports).toContain(AdminAccessModule);

    const billingProviders = moduleMetadata<unknown>(
      MODULE_METADATA.PROVIDERS,
      BillingModule,
    );
    const billingExports = moduleMetadata<unknown>(
      MODULE_METADATA.EXPORTS,
      BillingModule,
    );
    expect(billingProviders).toContain(QuotaService);
    expect(billingExports).toContain(QuotaService);

    for (const moduleClass of [
      AdvisoryModule,
      AssistantModule,
      DiagnosisModule,
    ]) {
      expect(
        moduleMetadata<unknown>(MODULE_METADATA.IMPORTS, moduleClass),
      ).toContain(BillingModule);
    }
  });

  it('gives every /admin route an AdminAuthGuard except the four public auth routes', () => {
    const controllers = new Set(collectControllers(AppModule));
    for (const controller of [
      AdminAuthController,
      AdminBillingController,
      KnowledgeController,
      NewsAdminController,
      WeatherController,
    ]) {
      expect(controllers.has(controller)).toBe(true);
    }

    const adminRoutes = [...controllers]
      .flatMap((controller) => routesOf(controller))
      .filter((route) => route.path.startsWith('/api/v1/admin'));
    expect(adminRoutes.length).toBeGreaterThanOrEqual(15);

    const publicPaths = new Set([
      '/api/v1/admin/auth/login',
      '/api/v1/admin/auth/refresh',
      '/api/v1/admin/auth/csrf',
      '/api/v1/admin/auth/logout',
    ]);
    for (const route of adminRoutes) {
      if (publicPaths.has(route.path)) {
        expect(route.isPublic, route.path).toBe(true);
        expect(route.guards, route.path).not.toContain(AdminAuthGuard);
        continue;
      }
      expect(route.guards, route.path).toContain(AdminAuthGuard);
      expect(route.isPublic, route.path).toBe(true);
    }
  });

  it('guards all 30 content-editing routes with AdminAuthGuard', () => {
    const countGuarded = (controller: Controller) =>
      routesOf(controller).filter((route) =>
        route.guards.includes(AdminAuthGuard),
      ).length;
    expect(countGuarded(KnowledgeController)).toBe(22);
    expect(countGuarded(NewsAdminController)).toBe(7);
    expect(countGuarded(WeatherController)).toBe(1);
    expect(
      countGuarded(KnowledgeController) +
        countGuarded(NewsAdminController) +
        countGuarded(WeatherController),
    ).toBe(30);
  });
});
