import type {
  KnowledgeItem,
  KnowledgeKind,
  KnowledgeStatus,
  PestDiseaseProfile,
  Product,
  ProductTargetUse,
  ReferenceEntry,
  ReferenceKind,
  StandardsCriteria,
  UnansweredQuestion,
  UnansweredStatus,
} from '@prisma/client';

export type ProductWithUses = Product & { targetUses: ProductTargetUse[] };

export const KNOWLEDGE_REPOSITORY = Symbol('KNOWLEDGE_REPOSITORY');

export interface CreateKnowledgeItemInput {
  externalId?: string | null;
  kind: KnowledgeKind;
  title: string;
  summary: string;
  content: unknown;
  scope: unknown;
  sources: unknown;
  authorId: string;
  version?: number;
  validFrom?: Date | null;
  validTo?: Date | null;
  supersedesId?: string | null;
}

export interface UpdateKnowledgeItemInput {
  kind?: KnowledgeKind;
  title?: string;
  summary?: string;
  content?: unknown;
  scope?: unknown;
  sources?: unknown;
  validFrom?: Date | null;
  validTo?: Date | null;
}

export interface CreateProfileInput {
  knowledgeItemId?: string | null;
  knowledgeVersion?: number | null;
  domain?: 'CROP' | 'LIVESTOCK' | 'AQUA';
  speciesIds: string[];
  commonName: string;
  scientificName?: string;
  symptomTags: string[];
  severity: string;
  spreadRisk: string;
  ipmSteps: unknown;
  sources: unknown;
  scope: unknown;
  authorId: string;
}

export interface KnowledgeRepository {
  createItem(input: CreateKnowledgeItemInput): Promise<KnowledgeItem>;
  findItemById(id: string): Promise<KnowledgeItem | null>;
  findItemByExternalId(externalId: string): Promise<KnowledgeItem | null>;
  updateItem(
    id: string,
    input: UpdateKnowledgeItemInput,
  ): Promise<KnowledgeItem>;
  setItemStatus(id: string, status: KnowledgeStatus): Promise<KnowledgeItem>;
  approveItem(
    id: string,
    reviewerId: string,
  ): Promise<{
    item: KnowledgeItem;
    retiredId?: string;
    ingestionQueued?: boolean;
  }>;
  listItems(status?: KnowledgeStatus): Promise<KnowledgeItem[]>;
  findApprovedItems(): Promise<KnowledgeItem[]>;
  findApprovedItemsByIds(ids: string[]): Promise<KnowledgeItem[]>;

  createProfile(input: CreateProfileInput): Promise<PestDiseaseProfile>;
  findProfileById(id: string): Promise<PestDiseaseProfile | null>;
  approveProfile(id: string, reviewerId: string): Promise<PestDiseaseProfile>;
  listProfiles(status?: KnowledgeStatus): Promise<PestDiseaseProfile[]>;
  findApprovedProfiles(): Promise<PestDiseaseProfile[]>;

  listReferenceEntries(
    kind?: ReferenceKind,
    activeOnly?: boolean,
  ): Promise<ReferenceEntry[]>;
  upsertReferenceEntry(input: {
    kind: ReferenceKind;
    code?: string | null;
    name: string;
    normalizedName: string;
    parentCode?: string | null;
    aliases: string[];
    isGeneric: boolean;
    metadata?: unknown;
  }): Promise<ReferenceEntry>;
  deleteReferenceEntriesByCodes(codes: string[]): Promise<number>;
  countReferenceEntries(): Promise<number>;

  findUnansweredByNormalized(
    normalizedQuestion: string,
  ): Promise<UnansweredQuestion | null>;
  createUnanswered(input: {
    question: string;
    normalizedQuestion: string;
    context: unknown;
  }): Promise<UnansweredQuestion>;
  incrementUnanswered(id: string): Promise<UnansweredQuestion>;
  listUnanswered(status?: UnansweredStatus): Promise<UnansweredQuestion[]>;
  updateUnanswered(
    id: string,
    input: { status?: UnansweredStatus; assignedTo?: string | null },
  ): Promise<UnansweredQuestion>;
  findUnansweredById(id: string): Promise<UnansweredQuestion | null>;

  findProductByKey(
    productKey: string,
    version?: number,
  ): Promise<ProductWithUses | null>;
  listApprovedProducts(): Promise<ProductWithUses[]>;
  findProductById(id: string): Promise<ProductWithUses | null>;
  findStandardsCriteria(
    key: string,
    version?: number,
  ): Promise<StandardsCriteria | null>;
}
