import type {BlockGenerator} from '../src/model/cmsblock/ai-generator';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import type {Server} from 'node:http';
import express from 'express';
import {CmsBlockPersistence} from '../src/model/cmsblock/store/persistence';
import {CmsBlockStore} from '../src/model/cmsblock/cmsblock-store';
import {generateBlock, validateDraft} from '../src/model/cmsblock/generator';

type RequestBlock = (suffix: string, method: string, body: unknown, id: string) =>
    Promise<{status: number; data: Awaited<ReturnType<Response['json']>>}>;

async function withService(run: (request: RequestBlock, directory: string) => Promise<void>, generator?: BlockGenerator) {
    const directory = await mkdtemp(join(tmpdir(), 'reactedge-cmsblock-'));
    const app = express();
    app.locals.telemetry = {
        startChildOperation: () => ({succeed() {}, fail() {}, complete() {}}),
    };
    // Route operation is a harmless test double; the production initializer sets up OTEL.
    app.use((req, res, next) => {
        res.locals.routeOperation = {succeed() {}, fail() {}, complete() {}};
        next();
    });
    app.use(express.json());
    // In production the same routes use the scaffolded OTEL middleware.
    const {setupCmsBlockRoutes} = await import('../src/routes/cmsblock-router');
    setupCmsBlockRoutes(app, generator, directory);
    // Tests provide dummy operations so routes can run without a collector.
    const server: Server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    try {
        const addr = server.address();
        assert.ok(addr && typeof addr !== 'string');
        const base = `http://127.0.0.1:${addr.port}/cmsblock/blocks/`;
        const request: RequestBlock = async (suffix, method, body, id) => {
            const response = await fetch(base + id + suffix, {
                method, headers: {'Content-Type': 'application/json'},
                ...(body === undefined ? {} : {body: JSON.stringify(body)}),
            });
            return {status: response.status, data: response.headers.get('content-type')?.includes('json') ? await response.json() : null};
        };
        await run(request, directory);
    } finally {
        await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
        await rm(directory, {recursive: true, force: true});
    }
}

test('legacy CMSBlock routes preserve the author -> review -> publish lifecycle', async () => {
    await withService(async send => {
        const id = 'Life_13';
        const request = (suffix: string, method: string, body?: unknown) => send(suffix, method, body, id);
        assert.equal((await request('', 'GET')).status, 404);
        const draft = {
            source: {format: 'html', content: '<h2>Welcome</h2><p>Our collection</p><img src="https://example.com/art.jpg" alt="Art">'},
            templateId: 'editorial', layoutId: 'image-right',
        };
        const saved = await request('', 'PUT', draft);
        assert.equal(saved.status, 200);
        assert.equal(saved.data.layoutId, 'image-right');

        const review = await request('/generate', 'POST');
        assert.equal(review.status, 200);
        assert.equal(review.data.pending.status, 'inreview');
        assert.match(review.data.pending.html, /cmsblock-layout--image-right/);
        assert.equal(review.data.published, null);

        const revisedHtml = `<section data-cmsblock="${id}"><h2>Manually refined</h2></section>`;
        const revisedCss = `[data-cmsblock="${id}"] h2 { font-size: 1.5rem; }`;
        const manual = await request('/pending', 'PUT', {
            revision: 1, html: revisedHtml, css: revisedCss,
        });
        assert.equal(manual.status, 200);
        assert.equal(manual.data.pending.html, revisedHtml);
        assert.equal(manual.data.pending.css, revisedCss);
        const invalidRevision = await request('/pending', 'PUT', {
            revision: 999, html: revisedHtml, css: revisedCss,
        });
        assert.equal(invalidRevision.status, 400);
        const unscoped = await request('/pending', 'PUT', {
            revision: 1, html: revisedHtml, css: 'body { color: red; }',
        });
        assert.equal(unscoped.status, 400);

        const approved = await request('/approve', 'POST');
        assert.equal(approved.data.published.revision, 1);
        assert.equal(approved.data.pending, null);
        const newer = await request('', 'PUT', {...draft, layoutId: 'image-left'});
        assert.equal(newer.data.published.revision, 1);
        const refreshed = await request('/generate', 'POST');
        assert.equal(refreshed.data.pending.revision, 2);
        assert.match(refreshed.data.pending.html, /cmsblock-layout--image-left/);
        assert.equal(refreshed.data.published.revision, 1);
        const rejected = await request('/reject', 'POST');
        assert.equal(rejected.data.pending, null);
        assert.equal((await request('', 'GET')).data.published.revision, 1);

        assert.equal((await request('', 'PUT', {source: {format: 'text', content: ''}, templateId: 'feature'})).status, 400);
    });
});

test('legacy validation, HTML escaping and style-layout combinations', () => {
    const source = {format: 'html' as const,
        content: '<h2>Hello</h2><p>Text</p><script>alert(1)</script><img src="https://example.com/photo.jpg" alt="Art">'};
    const left = generateBlock({source, templateId: 'promotion', layoutId: 'image-left'}, 'Unit_8');
    assert.match(left.html, /cmsblock-layout--image-left/);
    assert.match(left.html, /https:\/\/example.com\/photo.jpg/);
    assert.doesNotMatch(left.html, /<script/i);
    assert.equal(validateDraft({source, templateId: 'feature'}).layoutId, 'image-left');
    assert.throws(() => validateDraft({source, templateId: 'feature', layoutId: 'wrong'}));
});

test('independent manual revisions persist all fields without calling the configured generator', async () => {
    let calls = 0;
    await withService(async (request, directory) => {
        for (const id of ['A_1', 'B_2'] as const) {
            const layoutId = id === 'A_1' ? 'image-left' : 'image-right';
            const draft = {
                source: {
                    format: 'html', eyebrow: '<b>New</b>', title: id + ' & more',
                    content: '<p>See <strong>more</strong></p>',
                },
                templateId: 'feature', layoutId,
                image: {src: 'https://example.com/' + id + '.jpg', alt: id + ' view'},
            };
            const saved = await request('', 'PUT', draft, id);
            assert.equal(saved.status, 200);
            assert.equal(saved.data.id, id);
            const review = await request('/manual', 'POST', undefined, id);
            assert.equal(review.status, 200);
            const {html, css} = review.data.pending;
            assert.ok(html.includes('data-cmsblock="' + id + '"'));
            assert.ok(html.includes('cmsblock-layout--' + layoutId));
            assert.ok(html.includes('&lt;b&gt;New&lt;/b&gt;'));
            assert.ok(html.includes('<h2>' + id + ' &amp; more</h2>'));
            assert.ok(html.includes(draft.source.content));
            assert.ok(html.includes('src="' + draft.image.src + '" alt="' + draft.image.alt + '"'));
            assert.ok(css.includes('[data-cmsblock="' + id + '"]'));
            assert.deepEqual(new Set([...css.matchAll(/data-cmsblock="([^"]+)"/g)].map(match => match[1])), new Set([id]));
            const edited = await request('/pending', 'PUT', {
                html: html + '<script>bad()</script>', css, revision: 1,
            }, id);
            assert.equal(edited.status, 200);
            assert.equal(edited.data.pending.html, html);
            const approved = await request('/approve', 'POST', undefined, id);
            assert.equal(approved.status, 200);
            const reloaded = await new CmsBlockStore(directory, undefined, id).get();
            assert.deepEqual(reloaded, {...draft, id, revision: 1, pending: null, published: approved.data.published});
            assert.equal((await request('/published', 'GET', undefined, id)).data.html, html);
        }
        const region = await request('', 'GET', undefined, 'B_2');
        const update = await request('', 'PUT', {
            source: {format: 'text', content: 'Changed'}, templateId: 'promotion',
        }, 'A_1');
        assert.equal(update.data.source.content, 'Changed');
        assert.deepEqual(await request('', 'GET', undefined, 'B_2'), region);
        assert.equal(calls, 0);
        await request('/generate', 'POST', undefined, 'A_1');
        assert.equal(calls, 1);
    }, async (draft, id) => {
        calls++;
        return generateBlock(draft, id);
    });
});

test('the source allowlist removes unsupported elements, handlers, attributes and unsafe URLs', () => {
    const validate = (content: string) => validateDraft({source: {format: 'html', content}, templateId: 'editorial'});
    const draft = validate('<script>run()</script><p style="color:red" onclick="run()">Hello</p>' +
        '<a href="jav&#x61;script:run()">bad</a><a href="/news" title="News">safe</a>' +
        '<img src="data:image/svg+xml,bad"><iframe src="https://example.com"></iframe><custom>plain</custom>');
    assert.equal(draft.source.content, '<p>Hello</p><a>bad</a><a href="/news" title="News">safe</a>plain');
    assert.throws(() => validate('<script>bad()</script>'), /supported HTML/);
    assert.throws(() => validateDraft({...draft, source: {...draft.source, title: {}}}), /title/);
    assert.throws(() => validateDraft({...draft, image: {src: 'javascript:bad()', alt: 'x'}}), /HTTPS/);
});

test('florist blocks publish their own copy, root-relative images and escaped links', async () => {
    await withService(async request => {
        const banner = {
            templateId: 'editorial', layoutId: 'image-left',
            image: {src: '/5409710.webp', alt: 'Florist'},
            source: {
                format: 'html', content: '<p>Our story</p>',
                links: [{label: 'Talk to <a> florist', href: '/contact?from=story&lang=en', className: 'cmsblock-cta-contact'}],
            },
        };
        const region = {
            templateId: 'feature', layoutId: 'image-right',
            source: {
                format: 'html', content: '<p>Delivery</p>',
                links: [{label: 'Postcode', href: '#areas'}, {label: 'Order', href: 'https://example.com/shop'}],
            },
        };
        for (const [id, draft] of Object.entries({'T-42': banner, 'T-43': region})) {
            assert.equal((await request('', 'PUT', draft, id)).status, 200);
            assert.equal((await request('/manual', 'POST', undefined, id)).status, 200);
            assert.equal((await request('/approve', 'POST', undefined, id)).status, 200);
            assert.deepEqual((await request('', 'GET', undefined, id)).data.source, draft.source);
        }
        const story = (await request('/published', 'GET', undefined, 'T-42')).data.html;
        assert.match(story, /src="\/5409710.webp" alt="Florist"/);
        assert.ok(story.includes('<p>Our story</p><p class="cmsblock-links">' +
            '<a href="/contact?from=story&amp;lang=en" class="cmsblock-cta-contact">Talk to &lt;a&gt; florist</a></p>'));
        const delivery = (await request('/published', 'GET', undefined, 'T-43')).data.html;
        assert.ok(delivery.includes('<a href="#areas" class="cmsblock-cta-1">Postcode</a> ' +
            '<a href="https://example.com/shop" class="cmsblock-cta-2">Order</a>'));
        assert.doesNotMatch(delivery, /<img|Our story/);
    });
});

test('rejects invalid link collections and unsafe image or link references', () => {
    const source = {format: 'html', content: '<p>Hello</p>'};
    const draft = {source, templateId: 'feature'};
    const validate = (links: unknown) => validateDraft({...draft, source: {...source, links}});
    const link = {label: 'Order', href: '/order'};
    assert.equal(validate(Array(100).fill(link)).source.links?.length, 100);
    for (const links of [link, Array(101).fill(link), [null], [{...link, label: ' '}], [{...link, href: 0}]]) {
        assert.throws(() => validate(links), /link/);
    }
    for (const href of ['//example.com', '/\\example.com', '/\t/example.com', 'https://', 'javascript:bad()', 'http://example.com']) {
        assert.throws(() => validate([{...link, href}]), /link/);
        assert.throws(() => validateDraft({...draft, image: {src: href, alt: ''}}), /image/);
    }
    const content = '<img src="/flower.webp"><img src="//other.test"><a href="/&#92;example.com">link</a>';
    assert.equal(validateDraft({...draft, source: {...source, content}}).source.content, '<img src="/flower.webp" /><a>link</a>');
});

test('CTA classes are optional, single scoped names with at most 50 suffix characters', () => {
    const link = {label: 'Order', href: '/order'};
    const validate = (className: unknown) => validateDraft({
        templateId: 'feature', source: {format: 'text', content: 'Flowers', links: [{...link, className}]},
    });
    for (const blank of [undefined, '', '  ']) {
        const draft = validate(blank);
        assert.deepEqual(draft.source.links, [link]);
        assert.match(generateBlock(draft, 'C_3').html, /class="cmsblock-cta-1"/);
    }
    const longest = 'cmsblock-cta-1_' + 'a'.repeat(48);
    assert.equal(validate(longest).source.links?.[0].className, longest);
    for (const invalid of [null, 3, 'button', 'cmsblock-cta-', 'cmsblock-cta-_bad', 'cmsblock-cta-A',
        'cmsblock-cta-a b', 'cmsblock-cta-a" onclick="bad()', longest + 'b']) {
        assert.throws(() => validate(invalid), /link class/);
    }
});

test('new block IDs publish independently and serialize concurrent revisions', async () => {
    await withService(async request => {
        const id = '7Shop_sale-42';
        const second = 'a'.repeat(80);
        const draft = {source: {format: 'html', content: '<p>Sale</p>'}, templateId: 'promotion'};
        assert.equal((await request('', 'GET', undefined, id)).status, 404);
        assert.equal((await request('', 'PUT', {...draft, id: second}, id)).data.id, id);
        const other = await request('', 'PUT', draft, second);
        assert.equal(other.data.id, second);
        const reviews = await Promise.all(Array.from({length: 6}, () => request('/manual', 'POST', undefined, id)));
        assert.deepEqual(reviews.map(review => review.data.revision).sort(), [1, 2, 3, 4, 5, 6]);
        const pending = (await request('', 'GET', undefined, id)).data.pending;
        assert.ok(pending.html.includes(`data-cmsblock="${id}"`));
        assert.ok(pending.css.includes(`[data-cmsblock="${id}"]`));
        const html = pending.html.replace('Sale', 'Weekend sale');
        assert.equal((await request('/pending', 'PUT', {...pending, html}, id)).status, 200);
        assert.equal((await request('/approve', 'POST', undefined, id)).status, 200);
        const published = await request('/published', 'GET', undefined, id);
        assert.equal(published.data.html, html);
        assert.equal(published.data.revision, 6);
        assert.deepEqual(await request('', 'GET', undefined, second), other);
        assert.equal((await request('/published', 'GET', undefined, second)).status, 404);
    });
});

test('rejects invalid IDs before accessing storage from HTTP or direct callers', async () => {
    await withService(async (request, directory) => {
        const draft = {source: {format: 'text', content: 'Sale'}, templateId: 'feature'};
        for (const id of ['../Test_9', 'a/b', 'a\\b', '-start', '_start', 'x.y', 'a b', 'a'.repeat(81)]) {
            assert.throws(() => new CmsBlockPersistence(directory, id), /identifier/);
            assert.throws(() => new CmsBlockStore(directory, undefined, id), /identifier/);
            const result = await request('', 'PUT', draft, encodeURIComponent(id));
            assert.equal(result.status, 400);
            assert.match(result.data.error, /identifier/);
        }
        assert.throws(() => new CmsBlockPersistence(directory, ''), /identifier/);
        assert.equal((await request('', 'GET', undefined, 'Test_9')).status, 404);
    });
});
