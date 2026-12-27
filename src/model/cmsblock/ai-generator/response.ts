import type {CmsBlockId} from '../types';
import {validateGeneratedCss} from '../css-policy';

export class CmsBlockGenerationError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'CmsBlockGenerationError';
    }
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null;
}

function providerCode(payload: unknown): string {
    if (!isRecord(payload) || !isRecord(payload.error)) return '';
    const {code, type} = payload.error;
    const raw = typeof code === 'string' ? code : type;
    return typeof raw === 'string' && /^[a-z][a-z0-9_]{0,99}$/i.test(raw) ? ', ' + raw : '';
}

function extractOutputText(payload: unknown): string {
    if (!isRecord(payload) || !Array.isArray(payload.output)) {
        throw new CmsBlockGenerationError('AI returned an invalid response.');
    }
    for (const item of payload.output) {
        if (item?.type !== 'message' || !Array.isArray(item.content)) continue;
        for (const part of item.content) {
            if (part?.type === 'output_text' && typeof part.text === 'string') return part.text;
        }
    }
    throw new CmsBlockGenerationError('AI did not return a design.');
}

export class OpenAiResponseParser {
    async readCss(response: Response, id: CmsBlockId): Promise<string> {
        if (!response.ok) {
            const detail = providerCode(await response.json().catch(() => undefined));
            throw new CmsBlockGenerationError(
                'AI generation failed (HTTP ' + response.status + detail + ').'
            );
        }

        let parsed: unknown;
        try {
            parsed = JSON.parse(extractOutputText(await response.json()));
        } catch (error) {
            if (error instanceof CmsBlockGenerationError) throw error;
            throw new CmsBlockGenerationError('AI did not return valid JSON.');
        }
        if (typeof parsed !== 'object' || !parsed ||
            !('css' in parsed) || typeof parsed.css !== 'string') {
            throw new CmsBlockGenerationError('AI returned an incomplete design.');
        }
        return validateGeneratedCss(parsed.css, id);
    }
}
