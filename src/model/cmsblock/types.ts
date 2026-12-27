export const blockIds = ['home-banner', 'region', 'florist-banner', 'florist-region', 'demo'] as const;
export type CmsBlockId = typeof blockIds[number];
export type CmsBlockTemplateId = 'editorial' | 'feature' | 'promotion';
export type CmsBlockLayoutId = 'image-above' | 'image-left' | 'image-right';
export type CmsBlockLink = {label: string; href: string; className?: string};
export type CmsBlockSource = {
    format: 'text' | 'html';
    content: string;
    eyebrow?: string;
    title?: string;
    links?: CmsBlockLink[];
};
export type CmsBlockImage = {src: string; alt: string};
export type CmsBlockDraft = {
    source: CmsBlockSource;
    templateId: CmsBlockTemplateId;
    layoutId: CmsBlockLayoutId;
    image?: CmsBlockImage;
};
export type CmsBlockRevision = {
    html: string;
    css: string;
    revision: number;
    status: 'inreview' | 'approved';
    // Optional in records persisted before style/layout metadata existed.
    templateId?: CmsBlockTemplateId;
    layoutId?: CmsBlockLayoutId;
};
export type CmsBlockRecord = {
    id: CmsBlockId;
    source: CmsBlockSource;
    templateId: CmsBlockTemplateId;
    layoutId?: CmsBlockLayoutId; // Legacy persisted records have no layoutId.
    image?: CmsBlockImage;
    revision: number;
    pending: CmsBlockRevision | null;
    published: CmsBlockRevision | null;
};
