import sanitizeHtml from 'sanitize-html';
import type {CmsBlockId} from './types';
import {CmsBlockValidationError} from './errors';

const tags = [
    'p', 'br', 'strong', 'em', 'b', 'i', 'u', 's', 'h2', 'h3', 'h4', 'h5', 'h6',
    'ul', 'ol', 'li', 'blockquote', 'a', 'img', 'article', 'section', 'figure',
    'figcaption', 'span', 'code', 'pre', 'hr',
];

export function validReference(value: unknown, allowFragment = false): value is string {
    if (typeof value !== 'string' || value.length > 2000) return false;
    // eslint-disable-next-line no-control-regex -- URL parsers can silently drop control characters.
    if (/[\\\u0000-\u0020\u007f]/.test(value)) return false;
    if (allowFragment && value.startsWith('#')) return true;
    if (value.startsWith('/')) return !value.startsWith('//');
    return /^https:\/\/[^/]/i.test(value) && URL.canParse(value);
}

function filterLink(tagName: string, attribs: Record<string, string>) {
    if (!validReference(attribs.href, true) && !/^mailto:/i.test(attribs.href)) delete attribs.href;
    return {tagName, attribs};
}

/** Only an assembled revision needs layout classes and a block scope. */
export function cleanHtml(input: string, id?: CmsBlockId): string {
    const html = sanitizeHtml(input, {
        allowedTags: id ? [...tags, 'div'] : tags,
        allowedAttributes: {
            a: ['href', 'title'],
            img: id ? ['src', 'alt', 'loading'] : ['src', 'alt'],
            ...(id ? {'*': ['class'], section: ['data-cmsblock']} : {}),
        },
        allowedSchemes: ['https', 'mailto'],
        allowedSchemesByTag: {img: ['https']},
        allowProtocolRelative: false,
        transformTags: {
            a: filterLink,
            section(tagName, attribs) {
                if (id && attribs['data-cmsblock']) attribs['data-cmsblock'] = id;
                return {tagName, attribs};
            },
        },
        exclusiveFilter: frame => frame.tag === 'img' && !validReference(frame.attribs.src),
    });
    if (!html.trim()) throw new CmsBlockValidationError('Provide supported HTML content.');
    return html;
}
