import type {BlockGenerator} from '../model/cmsblock/ai-generator';
import type {Application} from 'express';
import {setupStatusRoutes} from './status-router';
import {setupCmsBlockRoutes} from './cmsblock-router';

export default function setupRoutes(app: Application, generator?: BlockGenerator): void {
    setupStatusRoutes(app);
    setupCmsBlockRoutes(app, generator);
}
