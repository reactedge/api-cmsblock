import {cleanHtml, validReference} from './html';
import {CmsBlockMarkupRenderer} from './ai-generator/markup';
import type {CmsBlockDraft, CmsBlockLayoutId, CmsBlockLink, CmsBlockSource, CmsBlockTemplateId} from './types';
import {CmsBlockValidationError} from './errors';

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);
const isTemplateId = (value: unknown): value is CmsBlockTemplateId =>
    typeof value === 'string' && ['editorial', 'feature', 'promotion'].includes(value);
const isLayoutId = (value: unknown): value is CmsBlockLayoutId =>
    typeof value === 'string' && ['image-above', 'image-left', 'image-right'].includes(value);

const renderer = new CmsBlockMarkupRenderer();
const templates: Record<CmsBlockTemplateId, {background: string; foreground: string; accent: string}> = {
    editorial: {background: '#F7F4EF', foreground: '#243F3A', accent: '#456A63'},
    feature: {background: '#F1F8F8', foreground: '#234453', accent: '#24717E'},
    promotion: {background: '#1D2C39', foreground: '#FFFFFF', accent: '#F2B65C'},
};

const validImage = (value: unknown): value is {src: string; alt: string} => {
    return isRecord(value) && validReference(value.src) && typeof value.alt === 'string' && value.alt.length <= 500;
};

function readLinkClass(value: unknown): string | undefined {
    if (value === undefined || (typeof value === 'string' && !value.trim())) return undefined;
    if (typeof value !== 'string' || !/^cmsblock-cta-[a-z0-9][a-z0-9_-]{0,49}$/.test(value))
        throw new CmsBlockValidationError('Provide a link class beginning with cmsblock-cta- and a valid suffix.');
    return value;
}

function readLink(link: unknown): CmsBlockLink {
    if (!isRecord(link) || typeof link.label !== 'string' || !link.label.trim() ||
        link.label.length > 500 || !validReference(link.href, true)) {
        throw new CmsBlockValidationError('Provide a link label and a valid HTTPS URL, site path or fragment.');
    }
    const className = readLinkClass(link.className);
    return {label: link.label, href: link.href, ...(className && {className})};
}

function readLinks(links: unknown): CmsBlockLink[] | undefined {
    if (links === undefined) return undefined;
    if (!Array.isArray(links) || links.length > 100)
        throw new CmsBlockValidationError('Provide a list of up to 100 links.');
    return links.map(readLink);
}

const legacyLayouts: Record<CmsBlockTemplateId, CmsBlockLayoutId> = {editorial: 'image-above', feature: 'image-left', promotion: 'image-right'};

function heading(value: unknown): string | undefined {
    if (value === undefined) return undefined;
    if (typeof value !== 'string' || value.length > 500)
        throw new CmsBlockValidationError('Eyebrow and title must be text up to 500 characters.');
    return value;
}

function readSource(source: unknown): CmsBlockSource {
    if (!isRecord(source) || (source.format !== 'text' && source.format !== 'html') ||
        typeof source.content !== 'string' || !source.content.trim() || source.content.length > 100_000)
        throw new CmsBlockValidationError('Provide content up to 100,000 characters.');
    const content = source.format === 'html' ? cleanHtml(source.content) : source.content;
    if (content.length > 100_000) throw new CmsBlockValidationError('Formatted content is too long.');
    return {
        format: source.format, content,
        eyebrow: heading(source.eyebrow), title: heading(source.title), links: readLinks(source.links),
    };
}

export function validateDraft(value: unknown): CmsBlockDraft {
    if (!isRecord(value) || !isTemplateId(value.templateId) ||
        (value.layoutId !== undefined && !isLayoutId(value.layoutId)) ||
        (value.image !== undefined && !validImage(value.image))) {
        throw new CmsBlockValidationError('Provide a valid template, layout and optional HTTPS or root-relative image.');
    }
    return {
        source: readSource(value.source),
        templateId: value.templateId,
        layoutId: value.layoutId ?? legacyLayouts[value.templateId],
        ...(value.image && {image: {src: value.image.src, alt: value.image.alt}}),
    };
}

export function generateBlock(draft: CmsBlockDraft): {html: string; css: string} {
    const input = validateDraft(draft);
    const palette = templates[input.templateId];
    const html = renderer.render(input, input.source.format === 'html' ? 'html-guardrail' : 'brief');
    const css = `[data-cmsblock="demo"] {
  box-sizing: border-box; display: grid; grid-template-columns: minmax(0, 1fr);
  gap: 1.25rem; padding: clamp(1.25rem, 4vw, 3rem); border-radius: 1rem;
  background: ${palette.background}; color: ${palette.foreground}; font-family: system-ui, sans-serif;
  border: 1px solid ${palette.accent}33;
}
[data-cmsblock="demo"] .cmsblock-literal-text { white-space: pre-wrap; }
[data-cmsblock="demo"] * { box-sizing: border-box; }
[data-cmsblock="demo"] h2 { color: ${palette.accent}; font-size: clamp(1.6rem, 3vw, 2.6rem); margin: 0 0 1rem; line-height: 1.15; }
[data-cmsblock="demo"] p { max-width: 68ch; margin: 0 0 0.85rem; line-height: 1.7; overflow-wrap: anywhere; }
[data-cmsblock="demo"] .cmsblock-media { margin: 0; display: flex; gap: 0.75rem; flex-wrap: wrap; }
[data-cmsblock="demo"] img { display: block; width: 100%; max-width: 100%; height: auto; max-height: 360px; border-radius: 0.75rem; object-fit: cover; }
[data-cmsblock="demo"].cmsblock-layout--image-above .cmsblock-media { grid-row: 1; }
[data-cmsblock="demo"].cmsblock-layout--image-above .cmsblock-copy { grid-row: 2; }
[data-cmsblock="demo"].cmsblock--promotion h2 { font-weight: 800; text-transform: uppercase; }
[data-cmsblock="demo"].cmsblock--promotion p { color: #E2E8F0; }
@media (min-width: 800px) {
  [data-cmsblock="demo"].cmsblock-layout--image-left:has(.cmsblock-media),
  [data-cmsblock="demo"].cmsblock-layout--image-right:has(.cmsblock-media) {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); align-items: center;
  }
  [data-cmsblock="demo"].cmsblock-layout--image-left .cmsblock-media { grid-column: 1; grid-row: 1; }
  [data-cmsblock="demo"].cmsblock-layout--image-left .cmsblock-copy { grid-column: 2; grid-row: 1; }
  [data-cmsblock="demo"].cmsblock-layout--image-right .cmsblock-copy { grid-column: 1; grid-row: 1; }
  [data-cmsblock="demo"].cmsblock-layout--image-right .cmsblock-media { grid-column: 2; grid-row: 1; }
}`;
    return {html, css};
}
