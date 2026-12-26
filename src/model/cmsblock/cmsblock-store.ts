import {DEFAULT_BLOCK_ID, validateBlockId} from './block-id';
import {generateBlock, validateDraft} from './generator';
import {CmsBlockWorkflowError} from './errors';
import type {CmsBlockRecord, CmsBlockDraft, CmsBlockRevision} from './types';
import type {BlockGenerator} from './ai-generator';
import {CmsBlockPersistence} from './store/persistence';
import {CmsBlockRevisionStore} from './store/revisions';

export class CmsBlockStore {
    private readonly persistence: CmsBlockPersistence;
    private readonly revisions: CmsBlockRevisionStore;
    private readonly blocks = new Map<string, CmsBlockStore>();

    constructor(private readonly directory: string, private readonly generator: BlockGenerator = async draft => generateBlock(draft),
        private readonly blockId = DEFAULT_BLOCK_ID) {
        this.persistence = new CmsBlockPersistence(directory, blockId);
        this.revisions = new CmsBlockRevisionStore(this.persistence);
    }

    forBlock(value: unknown): CmsBlockStore {
        const id = validateBlockId(value);
        if (id === this.blockId) return this;
        let store = this.blocks.get(id);
        if (!store) {
            store = new CmsBlockStore(this.directory, this.generator, id);
            this.blocks.set(id, store);
        }
        return store;
    }

    get(): Promise<CmsBlockRecord | null> {
        return this.persistence.get();
    }

    save(input: unknown): Promise<CmsBlockRecord> {
        const draft: CmsBlockDraft = validateDraft(input);
        return this.persistence.mutate(current => ({
            id: this.blockId,
            ...draft,
            revision: current?.revision ?? 0,
            pending: null,
            published: current?.published ?? null,
        }));
    }

    async generate(): Promise<CmsBlockRecord> {
        const current = await this.get();
        if (!current) throw new CmsBlockWorkflowError('Save the source content before generating.');
        const draft = validateDraft(current);
        const expected = JSON.stringify({source: current.source, templateId: current.templateId, layoutId: draft.layoutId});
        const generated = await this.generator(draft);
        return this.persistence.mutate(latest => {
            if (!latest || JSON.stringify({
                source: latest.source, templateId: latest.templateId,
                layoutId: validateDraft(latest).layoutId,
            }) !== expected) {
                throw new CmsBlockWorkflowError('Source changed while generating. Save and generate again.');
            }
            const revision = latest.revision + 1;
            return {
                ...latest, revision,
                pending: {...generated, templateId: draft.templateId, layoutId: draft.layoutId, revision, status: 'inreview'},
            };
        });
    }

    updatePending(input: unknown): Promise<CmsBlockRecord> {
        return this.revisions.updatePending(input);
    }

    approve(): Promise<CmsBlockRecord> {
        return this.revisions.approve();
    }

    async published(): Promise<CmsBlockRevision | null> {
        const record = await this.persistence.get();
        const revision = record?.published ?? null;

        return revision?.status === 'approved' ? revision : null;
    }

    reject(): Promise<CmsBlockRecord> {
        return this.revisions.reject();
    }
}
