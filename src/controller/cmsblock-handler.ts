import type {Request, Response} from 'express';
import {CmsBlockValidationError, CmsBlockWorkflowError} from '../model/cmsblock/errors';
import type {CmsBlockStore} from '../model/cmsblock/cmsblock-store';
import type {Operation} from '../observability/operation';

type BlockRequest = Request<{id: string}>;

export class CmsBlockHandler {
    constructor(private readonly storeFor: (id: string) => CmsBlockStore) {}

    private async handle(req: BlockRequest, res: Response, run: (store: CmsBlockStore) => Promise<unknown>): Promise<void> {
        const operation = res.locals.routeOperation as Operation;
        try {
            const result = await run(this.storeFor(req.params.id));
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

    get = (req: BlockRequest, res: Response): Promise<void> =>
        this.handle(req, res, store => store.get());

    save = (req: BlockRequest, res: Response): Promise<void> =>
        this.handle(req, res, store => store.save(req.body));

    manual = (req: BlockRequest, res: Response): Promise<void> =>
        this.handle(req, res, store => store.manual());

    generate = (req: BlockRequest, res: Response): Promise<void> =>
        this.handle(req, res, store => store.generate());

    updatePending = (req: BlockRequest, res: Response): Promise<void> =>
        this.handle(req, res, store => store.updatePending(req.body));

    approve = (req: BlockRequest, res: Response): Promise<void> =>
        this.handle(req, res, store => store.approve());

    reject = (req: BlockRequest, res: Response): Promise<void> =>
        this.handle(req, res, store => store.reject());

    published = (req: BlockRequest, res: Response): Promise<void> =>
        this.handle(req, res, store => store.published());
}
