import {blockIds} from '../model/cmsblock/types';
import {CmsBlockStore} from '../model/cmsblock/cmsblock-store';
import type {BlockGenerator} from '../model/cmsblock/ai-generator';
import express from 'express';
import type {Application} from 'express';
import {config} from '../config';
import {CmsBlockHandler} from '../controller/cmsblock-handler';
import {corsOptions} from '../lib/cors-setup';
import {createRouteOperationMiddleware} from '../observability/request-operation-middleware';

export function setupCmsBlockRoutes(app: Application, generator?: BlockGenerator, directory = config.dataDirectory): void {
    const router = express.Router();
    router.use(corsOptions());
    router.use((_req, res, next) => {
        res.setHeader('Cache-Control', 'no-store');
        next();
    });
    for (const id of blockIds) {
        const base = `/blocks/${id}`;
        const handler = new CmsBlockHandler(new CmsBlockStore(directory, generator, id));
        router.get(`${base}`, createRouteOperationMiddleware('cmsblock.get'), handler.get);
        router.put(`${base}`, createRouteOperationMiddleware('cmsblock.save'), handler.save);
        router.get(`${base}/published`, createRouteOperationMiddleware('cmsblock.published'), handler.published);
        router.post(`${base}/manual`, createRouteOperationMiddleware('cmsblock.manual'), handler.manual);
        router.post(`${base}/generate`, createRouteOperationMiddleware('cmsblock.generate'), handler.generate);
        router.put(`${base}/pending`, createRouteOperationMiddleware('cmsblock.update_pending'), handler.updatePending);
        router.post(`${base}/approve`, createRouteOperationMiddleware('cmsblock.approve'), handler.approve);
        router.post(`${base}/reject`, createRouteOperationMiddleware('cmsblock.reject'), handler.reject);
    }
    app.use(config.route.servicePrefix, router);
}
