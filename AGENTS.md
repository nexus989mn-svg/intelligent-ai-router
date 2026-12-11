<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

Designer creation cascades through unpaid providers from the Providers tab and then local vector composition, never paid Lovable AI; the SVG layer typesets literal client copy and shrinks to fit, because a job must not depend on a paid or exhausted engine.

Catalog and menu composition uses instruction-first editorial grids with contiguous item pagination and an isolated supporting image panel; never route listings through poster overlays, because readable catalogs require a real page hierarchy rather than background photography.
Explicit price-table requests use deterministic art-directed table compositions (reference-derived variants, embedded open fonts, niche icons) before image generation, with contiguous rows and literal amount columns; tables must not become posters, loose service lists or bare spreadsheets.
Designer delivery status is determined by saved assets, never by mandatory human quality approval; inspection notes stay diagnostic and explicit direction interception is preserved, because n8n must receive generated artwork in the calling response. Catalog/menu composition rejects missing listing data rather than producing blank pages or inventing services.

n8n calls to Executor and Designer wait and return the final result in the same HTTP response by default (async/callback optional), because n8n reads the result from the calling node.

Executor matches the requested service to the site's real option names with a deterministic discovery pass, because scheduling must not depend on AI tokens.

Every Executor, Designer and media attempt is written to request_logs with its queue and caller, because the Logs tab must show which queue served each call.

Designer analysis responses must stay compact and bounded so free-tier Nexus providers can return complete JSON without truncation.

Designer reference research runs through the shared external Nexus Chromium Runner; only verified screenshot pixels may guide multimodal analysis and generation, because search-page text is not visual evidence.

Executor: interactive browser tasks use the shared external Nexus Chromium Runner batch API; never launch or bundle a local Chromium binary.

Executor and Designer reuse the same external Nexus Chromium Runner; browser work stays within one atomic batch and only verified evidence is persisted.

Designer image pages: the Nexus main gateway directs the art, the media queue's unpaid Pollinations gpt-image-2 (Providers-tab key) creates the full artwork from verified reference screenshots sent as images, a vision reviewer (Gemini, then Pollinations vision) inspects it and the brain turns defects into edit instructions on the previous version (bounded attempts); the deterministic composer is the fallback; paid models are never used, because the user forbids paid models.

Executor dates are parsed once by src/lib/executor/date.ts (pt-BR, local timezone) before insert and calendar selection, because the database date column would otherwise read DD/MM as MM/DD.
- Executor and Designer answer in the caller's language (pt-BR/en/es) via src/lib/nexus/language.ts — explicit language field wins, else detected from the request text; the trilingual panel must not get mismatched replies.
- Executor service matching maps customer phrasing (synonyms in pt/en/es, generic asks prefer the base variant over combos) to the site's real option names, because callers rarely type the exact label.
- Designer and Executor both auto-register an unknown company identifier on first call, because many companies call through n8n without pre-registration.

- Server-side WebAssembly (resvg SVG to PNG) is imported as `pkg/x.wasm?module` and kept external in the Vite SSR build (vite.config.ts) so Nitro's unwasm bundles it, because Workers cannot compile wasm from fetched bytes.

OpenAI function-tool requests retain the original tools, tool_choice and ordered message objects through both Nexus queues; structured tool responses bypass code-continuation validation, and capability rejection never disables text providers. Gemini tool turns use its OpenAI compatibility surface so function-call signatures survive round trips.
