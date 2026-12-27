import type {CmsBlockDraft, CmsBlockId} from './types';
import {chooseSourceStrategy} from './source-policy';
import {outputSchema, CmsBlockPromptBuilder} from './ai-generator/prompt';
import {CmsBlockMarkupRenderer} from './ai-generator/markup';
import {CmsBlockLayoutCss} from './ai-generator/layout-css';
import {CmsBlockGenerationError, OpenAiResponseParser} from './ai-generator/response';

export type GeneratedMarkup = {html: string; css: string};
export type BlockGenerator = (draft: CmsBlockDraft, id: CmsBlockId) => GeneratedMarkup | Promise<GeneratedMarkup>;
type Fetcher = typeof fetch;
export {CmsBlockGenerationError};

const markupRenderer = new CmsBlockMarkupRenderer();
const layoutCss = new CmsBlockLayoutCss();
const responseParser = new OpenAiResponseParser();

export function createOpenAiGenerator(options: {
    apiKey: string;
    model: string;
    promptVersion?: string;
    promptUrl?: string;
    promptFetcher?: Fetcher;
    fetcher?: Fetcher;
}): (draft: CmsBlockDraft, id: CmsBlockId) => Promise<GeneratedMarkup> {
    const fetcher = options.fetcher ?? fetch;
    const promptBuilder = new CmsBlockPromptBuilder({
        version: options.promptVersion ?? 'v1',
        url: options.promptUrl,
        fetcher: options.promptFetcher,
    });
    return async (draft, id) => {
        if (!options.apiKey) throw new CmsBlockGenerationError('OPENAI_API_KEY is required for AI generation.');
        const strategy = chooseSourceStrategy(draft.source);
        const html = markupRenderer.render(draft, strategy, id);
        const request = {
            model: options.model,
            store: false,
            input: [
                {role: 'developer', content: await promptBuilder.buildInstructions(strategy, id)},
                {role: 'user', content: JSON.stringify({
                    authoredHtml: html, editorialStyle: draft.templateId,
                    imageLayout: draft.layoutId, strategy,
                })},
            ],
            text: {format: {type: 'json_schema', name: 'cmsblock_markup', strict: true, schema: outputSchema}},
            max_output_tokens: 6000,
        };
        let response: Response;
        try {
            response = await fetcher('https://api.openai.com/v1/responses', {
                method: 'POST',
                headers: {'Authorization': 'Bearer ' + options.apiKey, 'Content-Type': 'application/json'},
                body: JSON.stringify(request),
                signal: AbortSignal.timeout(45_000),
            });
        } catch {
            throw new CmsBlockGenerationError('AI generation request failed or timed out.');
        }
        const css = await responseParser.readCss(response, id);
        return {html, css: css + layoutCss.build(draft.layoutId, strategy, id)};
    };
}
