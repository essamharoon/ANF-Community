# ANF UI • provider guide
Run `npm run demo:ui` and open ANF-UI.html in a browser to try three simulated services. Switch providers at the top. Select a seat or offer, review the quote and confirm a local simulation. Reload to reset. No external account or payment.
## Adapt an app
1. Install Node 24.24 or later. Run npm ci and npm run check.
2. Copy examples/ui/drive.json to provider.json. Set your service slug, domain, same-host HTTPS fallback, title, language (ar or en), currency, brand color, countries, keywords, news, action and choices. Use list or grid. Optional quick selects the first available entry below a threshold in provider order. See docs/presentation.schema.json.
3. Run npm run demo:ui -- provider.json to rebuild ANF-UI.html. Multiple JSON paths produce a switcher. npm run demo:ui restores the bundled examples.
4. For a local MCP fixture, import host from examples/ui/host.ts and pass an array of parsed configurations. Use (await host([config])).server('fan') with a local MCP transport. See test/ui.test.ts. The fan credential is synthetic. Never deploy it. Media IDs point to bundled JPEG and MP4 files registered by the trusted host. Replace or add media in the host asset map.
## Integration boundary
The directory declares a view resource and a same-host fallback. The MCP adapter exposes HTML only to principals who can discover its tool. Clients without rendering support can use the fallback field. The example domains are placeholders. A host must implement navigation.
The interactive preview uses a local snapshot. Confirming only changes local preview state. The separate reserve tool exercises simulated delegation, price checks and approval through the ANF core. To go live, connect real inventory, authenticated host callbacks, user approvals, audit and a provider handler. Replace demo identities and DNS. Verify media permissions, host sandbox, layout and real client behavior. This is not an automatic import of existing native apps.
## Verification
45 local tests passed, including a minimal DOM double for selection logic and an in-memory MCP resource exchange. Browser layout, media playback and live ChatGPT rendering were not verified. The stadium illustration is AI-generated and the tactical animation is fictional.
