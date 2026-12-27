# CMSBlock

This service was scaffolded from Operational Intelligence's `create_server`
MCP template, like ReactEdge's ListingRecord service. It uses Express,
TypeScript, request/route OpenTelemetry spans and separate access, controller,
routes, and model layers.

Each block ID has its own saved source, pending review and publication.
IDs are case-sensitive and accept 1–80 ASCII letters, digits, underscores
or hyphens, beginning with a letter or digit. Save a draft to create a block.
Manual editing works without a provider or key.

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

The widget selects the block by ID. Its runtime integration supplies the service origin.

## API

| Method | Path | Action |
| --- | --- | --- |
| GET | `/cmsblock/status` | Scaffold status |
| GET | `/cmsblock/blocks/:id` | Read saved block |
| PUT | `/cmsblock/blocks/:id` | Save source, style and layout |
| POST | `/cmsblock/blocks/:id/manual` | Prepare a revision locally for review |
| POST | `/cmsblock/blocks/:id/generate` | Explicitly request the configured generator |
| PUT | `/cmsblock/blocks/:id/pending` | Edit pending HTML and scoped CSS |
| GET | `/cmsblock/blocks/:id/published` | Read the approved revision |
| POST | `/cmsblock/blocks/:id/approve` | Publish the pending revision |
| POST | `/cmsblock/blocks/:id/reject` | Discard the pending revision |

Source content remains separate from pending and approved HTML/CSS. New
drafts do not change the approved revision until approval. The JSON store
uses `data/<id>.json` by default.
The generator supports three editorial styles and three image arrangements.

Example request body for `PUT /cmsblock/blocks/home-banner`

```json
{
  "source": {
    "eyebrow": "New",
    "title": "Explore our coastline",
    "format": "html",
    "content": "<p>Discover <strong>local beaches</strong>.</p>",
    "links": [{"label": "Explore", "href": "/beaches"}]
  },
  "image": {"src": "https://example.com/beach.jpg", "alt": "A sandy beach"},
  "layoutId": "image-left",
  "templateId": "editorial"
}
```

Eyebrow and title are optional plain text up to 500 characters each.
Use `image-left` or `image-right` to place an HTTPS or root-relative image.
Optional `source.links` accepts up to 100 links with a plain label and
an HTTPS URL, root-relative path or fragment.
The server filters HTML on save and review using the tag, attribute and
URL allowlists in `src/model/cmsblock/html.ts`.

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
not an authentication mechanism. Keep this development service private.
Telemetry exporter delivery is not covered by the HTTP lifecycle test.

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

Only the explicit `/generate` action can call the provider. The service owns
the markup and accepts scoped styling from the provider. The local `/manual`
action always uses the built-in styles.

Generated content enters the existing pending review state. Nothing is
published without approval; provider errors leave the published revision intact.
The server rejects scripting markup and unscoped AI CSS. These are initial
guardrails rather than a complete HTML/CSS sanitization or an authorization
layer; keep this unauthenticated development service private.
