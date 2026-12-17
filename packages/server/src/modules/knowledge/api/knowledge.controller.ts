import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedActor } from '../../../shared/auth/auth.types.js';
import { CurrentAccount, Roles } from '../../../shared/auth/decorators.js';
import { KnowledgeService } from '../application/knowledge.service.js';
import { KnowledgeChunkService } from '../application/knowledge-chunk.service.js';
import { PestDiseaseService } from '../application/pest-disease.service.js';
import { ReferenceCatalogService } from '../application/reference-catalog.service.js';
import { UnansweredQuestionService } from '../application/unanswered-question.service.js';
import {
  CreateKnowledgeItemDto,
  CreatePestDiseaseProfileDto,
  CreateReferenceEntryDto,
  IngestKnowledgeChunksDto,
  ListKnowledgeQueryDto,
  ListUnansweredQueryDto,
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
    private readonly unanswered: UnansweredQuestionService,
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

  @Get('reference/species/resolve')
  resolveSpecies(@Query('text') text: string) {
    return this.catalog.resolveSpeciesText(text ?? '');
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
