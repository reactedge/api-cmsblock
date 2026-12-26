# CMSBlock — first iteration

This service was scaffolded from Operational Intelligence's `create_server`
MCP template, like ReactEdge's ListingRecord service. It uses Express,
TypeScript, request/route OpenTelemetry spans and separate access, controller,
routes, and model layers.

This **development-only** iteration supports independently named blocks (the default example is `demo`),
with a deterministic generator (not an AI model).

## Start locally

```bash
npm ci
npm start
```

Default HTTP address: `http://127.0.0.1:4191`.

For local development, start the CMSBlock widget separately:

```bash
npm --prefix widgets/cmsblock dev
```

The widget uses `http://127.0.0.1:4191/cmsblock/blocks/demo` by default.
Set the widget runtime context blockId to address a different record.
Set `VITE_CMSBLOCK_URL` to override the service origin.

## API

| Method | Path | Action |
| --- | --- | --- |
| GET | `/cmsblock/status` | Scaffold status |
| GET | `/cmsblock/blocks/:blockId` | Read saved block |
| PUT | `/cmsblock/blocks/:blockId` | Save source, style and layout |
| POST | `/cmsblock/blocks/:blockId/generate` | Generate a revision for review |
| POST | `/cmsblock/blocks/:blockId/approve` | Publish the pending revision |
| POST | `/cmsblock/blocks/:blockId/reject` | Discard the pending revision |

Source content remains separate from pending and approved HTML/CSS. New
drafts do not change the approved revision until approval. The JSON store
uses one file per validated block identifier (for example `data/demo.json`,
`data/florist-banner.json` and `data/florist-region.json`). The legacy demo remains compatible.
Identifiers are lowercase letters, digits, underscores and hyphens, 1–80 characters,
starting with a letter or digit. The generated markup/CSS scope remains internal to
the legacy generation workflow. This refactoring does not yet add structured JSON storage.
The generator supports three editorial styles and three image arrangements.

Set `PORT`, `CMSBLOCK_DATA_DIR`, `FRONTEND_URL` (comma-separated CORS
origins), `OTEL_HOST`, and `OTEL_SERVICE_NAME` as needed.

## Checks

```bash
npm run typecheck
npm test
lizard -C 10 -w src
```

Run these checks locally when changing the service. To verify startup, call
`curl --fail http://127.0.0.1:4191/cmsblock/status` after starting it.

## Limitations

**Do not expose this API to the public internet.** It has no authentication,
authorization or rate limiting. It listens on loopback by default; CORS is
not an authentication mechanism. The deterministic generator converts
supplied HTML to escaped text and retains up to three HTTPS image URLs;
it does not preserve arbitrary HTML or interpret style reference images.
Draft and review previews remain sandboxed in an iframe. Approved content is
rendered inline in view mode and SSR. Current HTML/CSS validation is an
initial guard, not a complete sanitizer, so keep this unauthenticated API
private. Telemetry exporter delivery is not covered by the current HTTP
lifecycle test.

## AI-assisted generation (opt in)

By default CMSBLOCK_GENERATOR=deterministic preserves the existing local
demo behavior. To use the server-side OpenAI Responses API, configure:

    CMSBLOCK_GENERATOR=openai
    OPENAI_API_KEY=your-openai-api-key
    CMSBLOCK_AI_MODEL=gpt-4.1-mini
    CMSBLOCK_PROMPT_VERSION=v1

Prompt instructions live in versioned JSON assets at
cdn/cmsblock/prompt.v1.json. Select the version with
CMSBLOCK_PROMPT_VERSION; the service loads that asset once and reuses it.
To serve the JSON from a CDN, set CMSBLOCK_PROMPT_URL to the exact versioned
asset URL. CDN JSON must include the matching version field and an
instructions string array. The service fails generation if the asset
cannot be loaded or its version does not match, so a different prompt is
never selected silently.

The key must never be placed in the widget or bundled frontend assets.

The generation mode is chosen from the source:
- Plain text, incomplete HTML, or unstructured snippets are treated as loose briefs.
  AI is allowed to design semantic HTML and CSS.
- Balanced semantic HTML is treated as a structural guardrail. The server
  retains the submitted HTML verbatim and uses AI only for its scoped styling.

Generated content enters the existing pending review state. Nothing is
published without approval; provider errors leave the published revision intact.
The server rejects scripting markup and unscoped AI CSS. These are initial
guardrails rather than a complete HTML/CSS sanitization or an authorization
layer; keep this unauthenticated development service private.
