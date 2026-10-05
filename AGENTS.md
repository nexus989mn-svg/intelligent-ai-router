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

Designer reference research runs in the existing Nexus Runner with Playwright; only verified visual pixels may guide multimodal analysis and generation, because search-page text is not visual evidence.

Executor: interactive browser tasks run only in the existing Nexus Runner container whose Playwright package exactly matches its Chromium image; the web runtime never launches a native browser.

Executor connectivity: the existing Nexus Runner pulls scheduling and Designer research work through LOVABLE_CALLBACK_URL and emits a heartbeat; direct NEXUS_RUNNER_URL dispatch is optional and must never fail a queued browser task.
