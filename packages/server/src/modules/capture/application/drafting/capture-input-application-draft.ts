import type {
  CaptureDraftInput,
  FieldProvenance,
} from '../../../../shared/context/capture-draft.js';
import { inferOutputTypeFromText } from '../../../../shared/text/output-type.util.js';
import { matchCareUnitByText } from '../../../../shared/text/unit-match.js';
import type { ProductCatalogService } from '../../../knowledge/application/product-catalog.service.js';
import { refreshMissingRequired } from '../../domain/capture-flow.js';
import { fertilizerFromText } from '../../domain/fertilizer.js';
import type { BuildContext } from './capture-build-context.js';
import {
  detectInputEventType,
  inferOutputTypeFromDomain,
  inferProductOutputType,
  parseAppliedAtFromText,
  parseQuantityFromText,
} from './capture-support.js';

export async function buildInputApplicationDraft(
  ctx: BuildContext,
  products: ProductCatalogService,
): Promise<CaptureDraftInput[]> {
  const eventText = ctx.item.rawQuote?.trim() || ctx.text;
  const eventType = detectInputEventType(eventText);
  const explicitUnitId =
    typeof ctx.item.unitId === 'string' && ctx.item.unitId.trim()
      ? ctx.item.unitId.trim()
      : undefined;
  let unitId =
    explicitUnitId ??
    (typeof ctx.sessionContext.unitId === 'string'
      ? ctx.sessionContext.unitId
      : undefined);
  let siteId =
    typeof ctx.sessionContext.siteId === 'string'
      ? ctx.sessionContext.siteId
      : undefined;
  let targetSource: FieldProvenance['source'] = 'context';
  let matchedUnit = unitId
    ? (ctx.units.find((unit) => unit.id === unitId) ?? null)
    : null;
  if (explicitUnitId && matchedUnit) {
    unitId = matchedUnit.id;
    siteId = matchedUnit.siteId;
    targetSource = ctx.source;
  } else if (!unitId && !siteId) {
    const basis = ctx.item.rawQuote?.trim() || ctx.text;
    matchedUnit =
      matchCareUnitByText(ctx.units, basis) ??
      matchCareUnitByText(ctx.units, ctx.text);
    if (matchedUnit) {
      unitId = matchedUnit.id;
      siteId = matchedUnit.siteId;
      targetSource = ctx.source;
    }
  } else if (matchedUnit && !siteId) {
    siteId = matchedUnit.siteId;
  }
  const product = await products.findApprovedProductByText(ctx.text);
  const productText =
    product?.name ??
    (eventType === 'fertilizing' ? fertilizerFromText(ctx.text) : null) ??
    ctx.text;
  const applied = parseAppliedAtFromText(eventText, new Date());
  const domainOutputType = inferOutputTypeFromDomain(matchedUnit?.domain);
  const productOutputType = inferProductOutputType(product);
  const textOutputType = inferOutputTypeFromText(ctx.text, matchedUnit?.domain);
  const outputType = domainOutputType ?? productOutputType ?? textOutputType;
  const quantity = parseQuantityFromText(eventText);
  const careTaskId =
    typeof ctx.sessionContext.careTaskId === 'string' &&
    ctx.sessionContext.careTaskId.trim()
      ? ctx.sessionContext.careTaskId.trim()
      : undefined;
  const provenance: FieldProvenance[] = [
    {
      path: 'eventType',
      value: eventType,
      source: ctx.source,
      status: 'confirmed',
      confidence: ctx.confidence,
    },
  ];
  if (unitId) {
    provenance.push({
      path: 'unitId',
      value: unitId,
      source: targetSource,
      status: targetSource === 'context' ? 'auto' : 'confirmed',
    });
  }
  if (siteId) {
    provenance.push({
      path: 'siteId',
      value: siteId,
      source: targetSource,
      status: targetSource === 'context' ? 'auto' : 'confirmed',
    });
  }
  if (product) {
    provenance.push(
      {
        path: 'productKey',
        value: product.productKey,
        source: ctx.source,
        status: 'confirmed',
        confidence: ctx.confidence,
      },
      {
        path: 'productVersion',
        value: product.version,
        source: ctx.source,
        status: 'confirmed',
      },
      {
        path: 'productText',
        value: product.name,
        source: ctx.source,
        status: 'confirmed',
      },
    );
  }
  if (applied) {
    provenance.push(
      {
        path: 'appliedAt',
        value: applied.value,
        source: ctx.source,
        status: 'confirmed',
      },
      {
        path: 'timePrecision',
        value: applied.timePrecision,
        source: ctx.source,
        status: 'confirmed',
      },
    );
  }
  if (outputType) {
    provenance.push({
      path: 'outputType',
      value: outputType,
      source:
        textOutputType && !domainOutputType && !productOutputType
          ? ctx.source
          : matchedUnit || product
            ? 'context'
            : 'default',
      status: 'auto',
    });
  }
  if (quantity) {
    provenance.push({
      path: 'quantity',
      value: quantity,
      source: ctx.source,
      status: 'approx',
    });
  }
  const body: Record<string, unknown> = {
    ...(product
      ? {
          productKey: product.productKey,
          productVersion: product.version,
          productText,
        }
      : { productText }),
    ...(outputType ? { outputType } : {}),
    ...(applied
      ? {
          appliedAt: applied.value,
          timePrecision: applied.timePrecision,
        }
      : {}),
    ...(quantity ? { quantity } : {}),
    note: ctx.text,
  };
  const draft: CaptureDraftInput = {
    operation: 'CREATE',
    entityType: 'EVENT_LOG',
    payload: {
      intent: 'record_input_application',
      eventType,
      ...(unitId ? { unitId } : {}),
      ...(siteId ? { siteId } : {}),
      ...(product
        ? {
            productKey: product.productKey,
            productVersion: product.version,
            productText,
          }
        : { productText }),
      ...(applied
        ? {
            appliedAt: applied.value,
            timePrecision: applied.timePrecision,
            occurredAt: applied.at.toISOString(),
          }
        : {}),
      ...(outputType ? { outputType } : {}),
      ...(quantity ? { quantity } : {}),
      ...(careTaskId ? { careTaskId } : {}),
      note: ctx.text,
      body,
    },
    fieldProvenance: provenance,
    missingRequired: [],
    missingRecommended: quantity ? [] : ['quantity'],
    warnings: [],
    status: 'DRAFT',
  };
  refreshMissingRequired([draft]);
  return [draft];
}
