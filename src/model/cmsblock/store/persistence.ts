import {readFile, mkdir, rename, writeFile, rm} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
import {CmsBlockValidationError} from '../errors';
import type {CmsBlockId, CmsBlockRecord} from '../types';

export class CmsBlockPersistence {
    private readonly file: string;
    // Request-scoped stores share only active writes to the same file.
    private static readonly writes = new Map<string, Promise<void>>();

    constructor(private readonly directory: string, readonly id: CmsBlockId) {
        if (typeof id !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(id))
            throw new CmsBlockValidationError('Invalid CMS block identifier.');
        this.file = resolve(directory, `${id}.json`);
    }

    async get(): Promise<CmsBlockRecord | null> {
        await CmsBlockPersistence.writes.get(this.file);
        return this.read();
    }

    private async read(): Promise<CmsBlockRecord | null> {
        try {
            return JSON.parse(await readFile(this.file, 'utf8')) as CmsBlockRecord;
        } catch (error) {
            if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
            throw error;
        }
    }

    async mutate(change: (current: CmsBlockRecord | null) => CmsBlockRecord): Promise<CmsBlockRecord> {
        const {writes} = CmsBlockPersistence;
        const previous = writes.get(this.file) ?? Promise.resolve();
        const task = previous.then(async () => {
            const next = change(await this.read());
            await mkdir(this.directory, {recursive: true});
            const tmp = join(this.directory, `.${this.id}-${randomUUID()}.tmp`);
            try {
                await writeFile(tmp, JSON.stringify(next, null, 2) + '\n', {flag: 'wx', mode: 0o600});
                await rename(tmp, this.file);
            } finally {
                await rm(tmp, {force: true});
            }
            return next;
        });
        const settled = task.then(() => undefined, () => undefined);
        writes.set(this.file, settled);
        try {
            return await task;
        } finally {
            if (writes.get(this.file) === settled) writes.delete(this.file);
        }
    }
}
