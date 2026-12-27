import {cleanHtml} from './html';
import {generateBlock, validateDraft} from './generator';
import {CmsBlockWorkflowError} from './errors';
import type {CmsBlockId, CmsBlockRecord, CmsBlockDraft, CmsBlockRevision} from './types';
import type {BlockGenerator} from './ai-generator';
import {CmsBlockPersistence} from './store/persistence';
import {CmsBlockRevisionStore} from './store/revisions';

export class CmsBlockStore {
    private readonly persistence: CmsBlockPersistence;
    private readonly revisions: CmsBlockRevisionStore;

    constructor(
        directory: string,
        private readonly generator: BlockGenerator = async draft => generateBlock(draft),
        private readonly id: CmsBlockId = 'demo',
    ) {
        this.persistence = new CmsBlockPersistence(directory, id);
        this.revisions = new CmsBlockRevisionStore(this.persistence);
    }

    get(): Promise<CmsBlockRecord | null> {
        return this.persistence.get();
    }

    save(input: unknown): Promise<CmsBlockRecord> {
        const draft: CmsBlockDraft = validateDraft(input);
        return this.persistence.mutate(current => ({
            id: this.id,
            ...draft,
            revision: current?.revision ?? 0,
            pending: null,
            published: current?.published ?? null,
        }));
    }

    manual(): Promise<CmsBlockRecord> {
        return this.prepare(async draft => generateBlock(draft));
    }

    generate(): Promise<CmsBlockRecord> {
        return this.prepare(this.generator);
    }

    private async prepare(generator: BlockGenerator): Promise<CmsBlockRecord> {
        const current = await this.get();
        if (!current) throw new CmsBlockWorkflowError('Save the source content before generating.');
        const draft = validateDraft(current);
        const generated = await generator(draft);
        // The existing styling prompt uses a fixed selector. Bind it to this block before review.
        const html = cleanHtml(generated.html, this.id);
        const css = generated.css.replaceAll('[data-cmsblock="demo"]', `[data-cmsblock="${this.id}"]`);
        return this.persistence.mutate(latest => {
            if (!latest || JSON.stringify(validateDraft(latest)) !== JSON.stringify(draft)) {
                throw new CmsBlockWorkflowError('Source changed while generating. Save and generate again.');
            }
            const revision = latest.revision + 1;
            return {
                ...latest, revision,
                pending: {html, css, templateId: draft.templateId, layoutId: draft.layoutId, revision, status: 'inreview'},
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
