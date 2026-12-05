export const CHATBOX_PRODUCT_SOURCES = `## Source of truth

- Use local settings, cached account details and bundled instructions by default. Merely loading this skill, asking about local app operation, or configuring another provider does not authorize contacting Chatbox.
- Retrieve these online sources only when the user explicitly asks for online documentation or up-to-date product/pricing information. Explain that this contacts Chatbox before making such a request if the user's intent is unclear.
- Start from https://chatboxai.app/llms.txt for current machine-readable discovery links.
- For pricing, subscriptions, paid plans, usage limits, or billing, follow the "Machine-readable pricing" link from llms.txt, currently https://chatboxai.app/pricing.md.
- For product guides, follow the guide link from llms.txt.
- For developer, authentication, API, MCP, or integration questions, follow the relevant docs links from llms.txt.`

export const CHATBOX_PRODUCT_ANSWERING_RULES = `## Answering rules

- When the user requests current online information, fetch the relevant source before answering.
- Do not rely on memory for prices, plan names, model availability, quotas, or billing policies.
- If the source cannot be fetched, say that the current source could not be accessed and avoid inventing details.
- Include the source URL used in the answer when giving product or billing facts.
- Answer in the user's language unless they ask otherwise.`
