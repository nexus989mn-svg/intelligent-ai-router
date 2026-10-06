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

Designer: use Nexus routing for creative analysis and image generation; the SVG layer only typesets literal client copy over the returned image and rejects overflow, because deterministic artwork must not replace art direction or silently crop requested content.

Designer analysis responses must stay compact and bounded so free-tier Nexus providers can return complete JSON without truncation.

Designer reference research runs through the shared external Nexus Chromium Runner; only verified screenshot pixels may guide multimodal analysis and generation, because search-page text is not visual evidence.

Executor: interactive browser tasks use the shared external Nexus Chromium Runner batch API; never launch or bundle a local Chromium binary.

Executor and Designer reuse the same external Nexus Chromium Runner; browser work stays within one atomic batch and only verified evidence is persisted.
