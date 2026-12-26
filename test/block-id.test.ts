import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtemp, readdir, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {CmsBlockPersistence} from '../src/model/cmsblock/store/persistence';
import type {CmsBlockRecord} from '../src/model/cmsblock/types';

test('named blocks persist independently and reject unsafe identifiers', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'cmsblock-ids-'));
    try {
        const ids = ['demo', 'florist-banner', 'florist-region'];
        const stores = ids.map(id => new CmsBlockPersistence(directory, id));
        await Promise.all(stores.map((store, index) => {
            const id = ids[index]!;
            const record: CmsBlockRecord = {
                id, source: {format: 'text', content: id}, templateId: 'editorial',
                revision: 0, pending: null, published: null,
            };
            return store.mutate(() => record);
        }));
        assert.deepEqual((await readdir(directory)).sort(), ids.map(id => id + '.json').sort());
        for (const id of ids) {
            assert.equal((await new CmsBlockPersistence(directory, id).get())?.source.content, id);
        }
        assert.equal((await new CmsBlockPersistence(directory).get())?.id, 'demo');
        for (const id of ['../other', 'bad/name', '', 'A B']) {
            assert.throws(() => new CmsBlockPersistence(directory, id));
        }
    } finally { await rm(directory, {recursive: true, force: true}); }
});
