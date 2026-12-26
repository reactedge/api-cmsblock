import {CmsBlockValidationError} from './errors';

export const DEFAULT_BLOCK_ID = 'demo';

export function validateBlockId(value: unknown): string {
    if (typeof value !== 'string' || !/^[a-z0-9][a-z0-9_-]{0,79}$/.test(value)) {
        throw new CmsBlockValidationError('Invalid CMSBlock identifier.');
    }
    return value;
}
