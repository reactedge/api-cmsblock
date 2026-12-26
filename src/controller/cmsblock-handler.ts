import type {Request, Response} from 'express';
import {CmsBlockValidationError, CmsBlockWorkflowError} from '../model/cmsblock/errors';
import type {CmsBlockStore} from '../model/cmsblock/cmsblock-store';
import type {Operation} from '../observability/operation';

export class CmsBlockHandler {
    private store(req: Request, res: Response): CmsBlockStore {
        return (res.app.locals.cmsblocks as CmsBlockStore).forBlock(req.params.blockId);
    }

    private async handle(res: Response, run: () => Promise<unknown>): Promise<void> {
        const operation = res.locals.routeOperation as Operation;
        try {
            const result = await run();
            if (result === null) {
                operation.complete(404);
                res.status(404).json({error: 'Block not created yet.'});
                return;
            }
            operation.succeed();
            res.json(result);
        } catch (error) {
            operation.fail(error);
            const invalid = error instanceof CmsBlockValidationError ||
                error instanceof CmsBlockWorkflowError;
            res.status(invalid ? 400 : 500).json({
                error: error instanceof Error ? error.message : 'CMSBlock operation failed.',
            });
        }
    }

    get = (req: Request, res: Response): Promise<void> =>
        this.handle(res, () => this.store(req, res).get());

    save = (req: Request, res: Response): Promise<void> =>
        this.handle(res, () => this.store(req, res).save(req.body));

    generate = (req: Request, res: Response): Promise<void> =>
        this.handle(res, () => this.store(req, res).generate());

    updatePending = (req: Request, res: Response): Promise<void> =>
        this.handle(res, () => this.store(req, res).updatePending(req.body));

    approve = (req: Request, res: Response): Promise<void> =>
        this.handle(res, () => this.store(req, res).approve());

    reject = (req: Request, res: Response): Promise<void> =>
        this.handle(res, () => this.store(req, res).reject());

    published = (req: Request, res: Response): Promise<void> =>
        this.handle(res, () => this.store(req, res).published());
}
