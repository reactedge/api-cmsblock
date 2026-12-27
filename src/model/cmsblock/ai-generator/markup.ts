import {assertBlockId} from '../scope';
import type {CmsBlockDraft, CmsBlockId, CmsBlockLink} from '../types';
import type {SourceStrategy} from '../source-policy';

function escapeHtml(value: string): string {
    return value.replace(/&/g, '&amp;').replace(/</g, '&lt;')
        .replace(/>/g, '&gt;').replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function renderLinks(links?: CmsBlockLink[]): string {
    if (!links?.length) return '';
    const anchors = links.map(({href, label, className}, index) => {
        const linkClass = className ?? `cmsblock-cta-${index + 1}`;
        return `<a href="${escapeHtml(href)}" class="${escapeHtml(linkClass)}">${escapeHtml(label)}</a>`;
    });
    return `<p class="cmsblock-links">${anchors.join(' ')}</p>`;
}

export class CmsBlockMarkupRenderer {
    render(draft: CmsBlockDraft, strategy: SourceStrategy, id: CmsBlockId): string {
        assertBlockId(id);
        const {eyebrow, title, content} = draft.source;
        const body = strategy === 'html-guardrail' ? content :
            '<p class="cmsblock-literal-text">' + escapeHtml(content) + '</p>';
        const text = '<div class="cmsblock-copy">' +
            (eyebrow ? '<p class="cmsblock-eyebrow">' + escapeHtml(eyebrow) + '</p>' : '') +
            (title ? '<h2>' + escapeHtml(title) + '</h2>' : '') + body + renderLinks(draft.source.links) + '</div>';
        const media = draft.image ? '<figure class="cmsblock-media"><img src="' +
            escapeHtml(draft.image.src) + '" alt="' + escapeHtml(draft.image.alt) + '" loading="lazy"></figure>' : '';
        return '<section data-cmsblock="' + id + '" class="cmsblock-content cmsblock--' +
            draft.templateId + ' cmsblock-layout--' + draft.layoutId + '">' + text + media + '</section>';
    }
}
