import {CmsBlockValidationError} from './errors';
import type {CmsBlockId} from './types';

export function assertBlockId(id: unknown): asserts id is CmsBlockId {
    if (typeof id !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(id))
        throw new CmsBlockValidationError('Invalid CMS block identifier.');
}

export function blockSelector(id: CmsBlockId): string {
    assertBlockId(id);
    return `[data-cmsblock="${id}"]`;
}
