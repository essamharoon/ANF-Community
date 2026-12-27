# Try ANF with ChatGPT and an interactive room finder

**[Connect your published API privately to ChatGPT](MCP.md)** · In **AI agents → Connect to ChatGPT**, copy the console’s `/mcp` URL. Add it as a private OAuth connection, approve the reads on ANF and compare a real call with Playground. No extra environment variables are required.

A customer wants a meeting room for six in Riyadh. The application owns availability and price. ANF authorizes one read, `rooms.find`. ChatGPT can compare the results, and a person can select a card without making a booking.

**What ran on 19 December 2026** · A real ChatGPT web conversation used a manual JSON relay. A separate automatic test used the official MCP TypeScript client over Streamable HTTP and a local browser host. The screenshots below identify each surface. Native widget rendering inside a signed-in ChatGPT workspace is still a separate acceptance check.

## 1. Prepare a disposable local example

Use Node.js 24 and a local checkout. Run these commands from the repository root after cloning. Leave `NODE_ENV` unset. The example needs no console setup, payment account, business credentials or API key.

```sh
npm ci --ignore-scripts
npm run test:chatgpt
```

Expect the HTTP client and relay comparison test to pass. The server binds to loopback only. It uses sample rooms, a synthetic principal, an in-memory quota database and terminal audit events. Never connect these providers to real records.

## 2. Ask ChatGPT

Open a fresh conversation and send the following prompt. Use only synthetic input.

> Find a meeting room in Riyadh for six people after 2 pm on 12 January 2027. This is an ANF demo with a manual tool relay. The only tool is find_rooms(city, date, minimumSeats, after), using ISO date and 24-hour local time. Reply with only the JSON tool call using name and arguments. Wait for the result before recommending a room.

![ChatGPT converts six people and 2 pm into a structured room request](images/chatgpt/call.jpg)

The [saved request](../examples/chatgpt/call.json) reproduces this run. A later answer can vary. Check the tool name and the four arguments before running it. Treat all model output as untrusted data.

## 3. Authorize and execute

Run the captured call. For a fresh model response, save just the JSON object in a temporary file outside the checkout, then pipe that file into the relay. Never paste model output as a shell command.

```sh
node examples/chatgpt/relay.mjs
# Alternative for a fresh reply in a POSIX shell
node examples/chatgpt/relay.mjs - < /path/to/response.json
```

The [server binding](../examples/chatgpt/rooms.mjs) checks the envelope, converts seat count to the SDK string format, discovers the scoped read and resolves the single approved alias. ANF verifies the principal again, enforces quota and city policy, then filters the catalog. You should see `authorized allow` and `outcome success` on stderr. Only the JSON on stdout goes back to ChatGPT. If the command fails, stop and inspect the inputs.

## 4. Check the answer against the data

Send “ANF returned ” followed by the successful JSON line and then “Recommend the cheapest fit, compare the other option, and state what was booked. This is a read-only demo. Answer in three short sentences.”

![ChatGPT recommends Sidr and explicitly confirms that nothing was booked](images/chatgpt/answer.jpg)

Sidr seats six at 14:30 for SAR 120. Oasis seats ten at 15:00 for SAR 180. The price difference is SAR 60. No reservation tool exists. A different price, invented room or booking claim fails this check.

## 5. Test the same search over MCP

```sh
npm run demo:chatgpt
```

Open [the local preview](http://127.0.0.1:4177/). The host reads the saved arguments, discovers `find_rooms`, calls it at `/mcp`, fetches `ui://anf/rooms-v1.html` and supplies the structured result to a sandboxed iframe. This route makes no model calls. The UI uses the returned room list and computes the difference locally.

![Desktop Chrome rendering of the ANF local MCP host](images/chatgpt/desktop.png)

| Try this | Expected outcome |
| --- | --- |
| Select Oasis | SAR 60 more than Sidr. No booking made. |
| Set the minimum to 11, then select Find rooms | No matching rooms. Old cards disappear. |
| Choose Jeddah and search | The city policy denies the request. No results are displayed. |
| Return to Riyadh with six seats after 14:30 | Only Oasis remains. |

[Inspect the mobile capture](images/chatgpt/mobile.png) · [Browser assertions](../integration/console-chatgpt.py) · [HTTP and denial tests](../examples/chatgpt/test.mjs)

Stop with Ctrl+C. If the port is busy, stop only your own previous example. A 403 can mean the wrong origin or hostname. Use the numeric loopback address. Restart a busy sample to reset its in-memory quotas.

## 6. Native ChatGPT acceptance check

Use an authorized workspace with developer access and a separate isolated environment. Follow the [OpenAI connection guide](https://developers.openai.com/plugins/deploy/connect-chatgpt) and [widget contract](https://developers.openai.com/plugins/build/chatgpt-ui). Use an approved private MCP tunnel or an authenticated HTTPS gateway that forwards only `/mcp` to the loopback service. Preserve the expected upstream Host and enforce origin and access restrictions at the gateway. Do not expose the preview server or console directly.

1. Connect the isolated MCP endpoint and refresh its tool list. Expect only `find_rooms` with the read-only hint.
2. Ask for the same room using ordinary language, without the manual relay instructions. Inspect the actual call and the rendered comparison. Select Oasis and check the SAR 60 difference.
3. Confirm an unsupported city returns no data. Ask to book and verify no write occurs. Save a redacted screenshot, client version, revision and result before recording a native pass. Disconnect and remove the temporary route.

For your own application, replace the sample with an authenticated, scoped backend integration. Re-review the policy digest, tenant boundaries, data handling and operational controls in [Operations](OPERATIONS.md).

## Publishing cards from the ANF Console

Open **Tools → Card Studio** at `/#cards`. Choose a provider, then a card.
Each published API read and shared read workflow has a default version 1.
Proposals, unshared workflows and directory-only listings do not have a result card.
The owner publishes cards. Optional team roles allow preview or draft editing within the workspace.

- Change the heading, accent or spacing. For ordinary reads, customize labels,
  hide fields and move fields up in the approved result projection.
- Revel’s ticket selector also has a confirmation and receipt. My Tickets has
  separate View Ticket, Resell and Transfer screens. Configure available
  buttons and optional fields without changing permissions or booking rules.
- In **My Tickets**, **Show event search** and **Show demo actions** are off
  by default, including for older cards without those settings. Turn on demo
  actions to show the simulation section. Under **Service settings → Actions**,
  hide Resell or Transfer individually. Hiding both removes the whole section.
  Event search starts enabled on Event search cards and requires a granted search tool.
- Preview phone or wide layouts using sample values. The sample QR is inert.
  Resale and transfer remain local simulations in ChatGPT.
- **Save draft** stores a workspace-only edit. **Publish** makes the current
  design available to new MCP results. Existing chat messages retain the
  previous result. Refresh cached tool definitions once when upgrading from
  the previous widget to `journeys-v13`.
- **Version history → Load as draft** restores a design for review. Publish it
  to roll back. The console retains the latest 20 published versions per card.

Hiding fields affects presentation only. Change the approved API projection to
restrict the data returned to an assistant. Card designs cannot add API fields,
scripts, network destinations, tool permissions or actions. Remapping a route
to a new provider or column schema starts a fresh design history.

### Build a card without code

1. Select **New card**, enter a name, choose a data source and select **Create card**.
   A separate named design appears immediately in the card selector. To start
   before an API is available, choose **Unbound designs · Blank canvas** and
   save static content. Later choose **New card**, a connected source and
   **Start from** to bind a copy. The selected source supplies one
   row per card. Ticket, confirmation and demo screens retain a required
   service block containing the controls for that step.
2. Drag blocks onto the canvas or click to add them. Select a block to bind an
   approved field or type fixed text. Use half width for adjacent blocks,
   arrow controls to reorder, and Undo or Redo to revise the layout. Date
   blocks format a UTC calendar date. Use a normal field for exact timestamps.
3. For example, on Revel Event search add **Heading** → **name**, **Date** →
   **start**, **API field** → **city**, then add **Action** and select the
   ticket options read. Bind the event search argument to **name**. Choose
   **Ask the viewer** for an argument that needs user input.
4. Choose **Preview** and try **Test mapping**. This uses sample values and
   never calls the provider. In ChatGPT, a read can display another result.
   A proposal requires the viewer to review and send it, followed by owner
   review in Workflows. A button cannot initiate an arbitrary HTTP request.
5. Save a draft or use **Saved cards → Save a copy** to keep up to 20 named
   designs per source. Loading a copy replaces the working draft. Publishing
   replaces the one live layout for this result. Each layout supports up to
   24 blocks. The library and published history are independent.

The picker lists shared reads and approved proposals on the same API origin.
Personal and protected screens keep their built-in actions. Only tools in
the viewer's grant appear in a live card. If an action changes, reselect
its mapping. Event artwork uses the approved Revel media source.


### Language and visibility

Leave **Card language** blank to follow the ANF deployment default (`ANF_CARD_LANGUAGE`). When both are blank, new cards use ChatGPT’s `openai/locale`, then the host or browser language, then English. The language of a typed message may differ. Set a BCP 47 language tag such as `ar-SA`, `en` or `zh-Hant-TW` to pin one card. Save and publish to apply changes. **Preview language → Other** simulates a host preference without saving it. A pinned language takes priority even when translations are unavailable.

Dates, numeric blocks, quantities and reading direction use the resolved locale. For automatic translation across devices configure a trusted [LibreTranslate-compatible endpoint](https://docs.libretranslate.com/api/operations/translate/) in `ANF_CARD_TRANSLATE_URL`, optionally with `ANF_CARD_TRANSLATE_KEY`. Use the full public HTTPS endpoint on port 443. It must support batches of English labels and the target language. ANF inserts ticket counts and limits after translation. When server translation is enabled, ANF uses a shared glossary for ambiguous booking and event controls in Arabic and Spanish. Other labels use the translation service. Verify labels for important actions in Preview. Use English source copy for automatic translation.

When enabled, ANF sends interface text including headings, field labels, static text, buttons and action prompts, including drafts during preview. Do not put secrets or personal information in display copy. ANF caches translations in memory for up to one hour. Runtime records, form values, references, QR data and confirmation tokens are excluded. The widget never calls an external translator directly. It can use an already available [on-device translator](https://developer.chrome.com/docs/ai/translator-api) when the host permits it. Without translation support, Japanese built-in labels remain available and other labels retain their source text. Locale does not change permissions, tool inputs or payment values.

For community reads, enable **Search displayed results** to filter rendered rows locally. It never queries additional records. **Show custom action buttons** controls configured action blocks. Providers keep their own native controls. The preview uses sample data. To remove a saved design, select it and choose **Delete saved design**. The live layout and earlier published versions remain available.
