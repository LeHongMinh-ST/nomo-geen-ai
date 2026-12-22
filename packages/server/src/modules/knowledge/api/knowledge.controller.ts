import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedActor } from '../../../shared/auth/auth.types.js';
import { CurrentAccount, Roles } from '../../../shared/auth/decorators.js';
import { uuidv7 } from '../../../shared/id/uuid-v7.js';
import { KnowledgeService } from '../application/knowledge.service.js';
import { KnowledgeAuditService } from '../application/knowledge-audit.service.js';
import { KnowledgeChunkService } from '../application/knowledge-chunk.service.js';
import { KnowledgeEmbeddingStatusService } from '../application/knowledge-embedding-status.service.js';
import { KnowledgeImportService } from '../application/knowledge-import.service.js';
import { KnowledgeReindexService } from '../application/knowledge-reindex.service.js';
import { PestDiseaseService } from '../application/pest-disease.service.js';
import { ProductCatalogService } from '../application/product-catalog.service.js';
import { ReferenceCatalogService } from '../application/reference-catalog.service.js';
import { UnansweredQuestionService } from '../application/unanswered-question.service.js';
import {
  KNOWLEDGE_SEARCH_PORT,
  type KnowledgeSearchPort,
} from '../domain/knowledge-search.port.js';
import {
  CreateKnowledgeItemDto,
  CreatePestDiseaseProfileDto,
  CreateReferenceEntryDto,
  ImportKnowledgeDto,
  IngestKnowledgeChunksDto,
  KnowledgeSearchDebugDto,
  ListEmbeddingItemsQueryDto,
  ListKnowledgeQueryDto,
  ListSpeciesQueryDto,
  ListUnansweredQueryDto,
  ReindexKnowledgeEmbeddingsDto,
  TriageUnansweredDto,
  UpdateKnowledgeItemDto,
} from './knowledge.dto.js';

@ApiBearerAuth()
@ApiTags('knowledge')
@Controller('knowledge')
export class KnowledgeController {
  constructor(
    private readonly knowledge: KnowledgeService,
    private readonly chunks: KnowledgeChunkService,
    private readonly profiles: PestDiseaseService,
    private readonly catalog: ReferenceCatalogService,
    private readonly products: ProductCatalogService,
    private readonly unanswered: UnansweredQuestionService,
    private readonly imports: KnowledgeImportService,
    private readonly embeddingStatus: KnowledgeEmbeddingStatusService,
    private readonly reindex: KnowledgeReindexService,
    private readonly audit: KnowledgeAuditService,
    @Inject(KNOWLEDGE_SEARCH_PORT)
    private readonly search: KnowledgeSearchPort,
  ) {}

  @Get('items')
  listItems(@Query() query: ListKnowledgeQueryDto) {
    return this.knowledge.listItems(query.status);
  }

  @Get('items/:id')
  getItem(@Param('id', ParseUUIDPipe) id: string) {
    return this.knowledge.getItem(id);
  }

  @Roles('EDITOR', 'ADMIN')
  @Post('items')
  createItem(
    @CurrentAccount() actor: AuthenticatedActor,
    @Body() body: CreateKnowledgeItemDto,
  ) {
    return this.knowledge.createItem(actor.accountId, body);
  }

  @Roles('EDITOR', 'ADMIN')
  @Patch('items/:id')
  updateItem(
    @CurrentAccount() actor: AuthenticatedActor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateKnowledgeItemDto,
  ) {
    return this.knowledge.updateItem(actor.accountId, id, body);
  }

  @Roles('EDITOR', 'ADMIN')
  @Post('items/:id/submit')
  submit(@Param('id', ParseUUIDPipe) id: string) {
    return this.knowledge.submitForReview(id);
  }

  @Roles('EDITOR', 'ADMIN')
  @Post('items/:id/approve')
  approve(
    @CurrentAccount() actor: AuthenticatedActor,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.knowledge.approveItem(actor.accountId, id);
  }

  @Roles('EDITOR', 'ADMIN')
  @Post('items/:id/retire')
  retire(@Param('id', ParseUUIDPipe) id: string) {
    return this.knowledge.retireItem(id);
  }

  @Roles('EDITOR', 'ADMIN')
  @Post('items/:id/embeddings')
  ingestEmbeddings(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: IngestKnowledgeChunksDto,
  ) {
    return this.chunks.ingestChunks(id, body);
  }

  @Roles('EDITOR', 'ADMIN')
  @Post('import/preview')
  previewImport(@Body() body: ImportKnowledgeDto) {
    return this.imports.preview(body);
  }

  @Roles('EDITOR', 'ADMIN')
  @Post('import')
  importItems(
    @CurrentAccount() actor: AuthenticatedActor,
    @Body() body: ImportKnowledgeDto,
  ) {
    return this.imports.commit(body, actor.accountId);
  }

  @Roles('EDITOR', 'ADMIN')
  @Get('embeddings/status')
  embeddingsStatus() {
    return this.embeddingStatus.getStatus();
  }

  @Roles('EDITOR', 'ADMIN')
  @Get('embeddings/health')
  embeddingsHealth() {
    return this.embeddingStatus.getHealth();
  }

  @Roles('EDITOR', 'ADMIN')
  @Get('embeddings/items')
  embeddingItemsStatus(@Query() query: ListEmbeddingItemsQueryDto) {
    return this.embeddingStatus.listItemStatuses(query.limit ?? 100);
  }

  @Roles('EDITOR', 'ADMIN')
  @Get('embeddings/items/:id/status')
  embeddingItemStatus(@Param('id', ParseUUIDPipe) id: string) {
    return this.embeddingStatus.getItemStatus(id);
  }

  @Roles('EDITOR', 'ADMIN')
  @Post('embeddings/reindex')
  async reindexEmbeddings(
    @CurrentAccount() actor: AuthenticatedActor,
    @Body() body: ReindexKnowledgeEmbeddingsDto,
  ) {
    const jobId = uuidv7();
    const summary = await this.reindex.run(body);
    await this.audit.record({
      action: 'EMBEDDING_REINDEX',
      actorId: actor.accountId,
      actorRole: actor.role,
      targetId: body.itemIds?.length === 1 ? body.itemIds[0] : null,
      metadata: {
        jobId,
        filters: {
          itemIds: body.itemIds ?? null,
          limit: body.limit ?? null,
          batchSize: body.batchSize ?? null,
          force: body.force ?? false,
          dryRun: body.dryRun ?? false,
        },
        summary: {
          total: summary.total,
          processed: summary.processed,
          embedded: summary.embedded,
          skipped: summary.skipped,
          failed: summary.failed,
          chunks: summary.chunks,
        },
      },
    });
    return { jobId, summary };
  }

  @Roles('EDITOR', 'ADMIN')
  @Post('search/debug')
  @HttpCode(HttpStatus.OK)
  async searchDebug(@Body() body: KnowledgeSearchDebugDto) {
    const result = await this.search.search({
      question: body.question,
      ...(body.speciesId ? { speciesIds: [body.speciesId] } : {}),
      regionCode: body.regionCode,
      limit: body.limit,
    });
    return {
      questionLength: body.question.length,
      retrievalMode: result.retrievalMode,
      fallbackReason: result.fallbackReason ?? null,
      diagnostics: result.diagnostics,
      kbVersion: result.kbVersion,
      chunks: result.chunks.map((chunk) => ({
        knowledgeItemId: chunk.knowledgeItemId,
        version: chunk.version,
        title: chunk.title,
        kind: chunk.kind,
        scope: chunk.scope,
        updatedAt: chunk.updatedAt,
        score: chunk.score,
        vectorScore: chunk.vectorScore,
        lexicalScore: chunk.lexicalScore,
        excerpt: chunk.excerpt.slice(0, 500),
      })),
    };
  }

  @Get('profiles')
  listProfiles() {
    return this.profiles.listProfiles();
  }

  @Roles('EDITOR', 'ADMIN')
  @Post('profiles')
  createProfile(
    @CurrentAccount() actor: AuthenticatedActor,
    @Body() body: CreatePestDiseaseProfileDto,
  ) {
    return this.profiles.createProfile(actor.accountId, body);
  }

  @Roles('EDITOR', 'ADMIN')
  @Post('profiles/:id/approve')
  approveProfile(
    @CurrentAccount() actor: AuthenticatedActor,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.profiles.approveProfile(actor.accountId, id);
  }

  @Get('reference/species')
  async listSpecies(@Query() query: ListSpeciesQueryDto) {
    const nonGeneric = await this.catalog.listSpecies(false, query.domain);
    const generic = await this.catalog.listSpecies(true, query.domain);
    return [...nonGeneric, ...generic];
  }

  @Get('reference/species/resolve')
  resolveSpecies(@Query('text') text: string) {
    return this.catalog.resolveSpeciesText(text ?? '');
  }

  @Get('products')
  async listApprovedProducts() {
    const products = await this.products.listApprovedProducts();
    return products.map((product) => ({
      productKey: product.productKey,
      productVersion: product.version,
      name: product.name,
      activeIngredient: product.activeIngredient,
      productGroup: product.productGroup,
      targetUses: product.targetUses.map((use) => ({
        id: use.id,
        speciesId: use.speciesId,
        targetLabel: use.targetLabel,
        outputType: use.outputType,
        withholdDays: use.withholdDays,
        contraindicated: use.contraindicated,
        note: use.note,
      })),
    }));
  }

  @Roles('EDITOR', 'ADMIN')
  @Post('reference')
  upsertReference(@Body() body: CreateReferenceEntryDto) {
    return this.catalog.upsertReference(body);
  }

  @Roles('EDITOR', 'ADMIN')
  @Get('unanswered')
  listUnanswered(@Query() query: ListUnansweredQueryDto) {
    return this.unanswered.list(query.status);
  }

  @Roles('EDITOR', 'ADMIN')
  @Patch('unanswered/:id')
  triageUnanswered(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: TriageUnansweredDto,
  ) {
    return this.unanswered.triage(id, body);
  }
}
