# Offline network address inventory

Scanned 2612 tracked text files; 1359 distinct literal host/IP candidates and 6230 file/line occurrences. Binary files and symlinks are listed in the JSON inventory. Generated artifacts, installed dependencies and user configuration are separate from tracked source.

A domain occurrence is not proof of a request. Entries include links, email addresses, comments, test fixtures, package registries, schema identifiers, filenames and possible version-number false positives. The JSON records each location and match kind. Dynamically constructed or user-configured destinations also require request-sink review. Bare-domain matching is a heuristic; URL authorities and quoted DNS-shaped literals are collected regardless of their top-level domain.

| Host/IP candidate | Occurrences | Source locations (first 6) |
| --- | ---: | --- |
| `::` | 58 | `src/main/sandbox/attachment-seed.test.ts:13`, `src/main/sandbox/exec-script.test.ts:29`, `src/main/sandbox/exec-script.test.ts:31`, `src/main/sandbox/exec-script.test.ts:32`, `src/main/sandbox/exec-script.test.ts:118`, `src/main/sandbox/exec-script.test.ts:119`, … |
| `::1` | 6 | `src/main/built-in-browser/url.ts:7`, `src/renderer/components/settings/proxy-address.test.ts:12`, `src/renderer/routes/settings/-modelSource.test.ts:5`, `src/renderer/routes/settings/-modelSource.ts:9`, `src/shared/utils/network_utils.test.ts:18`, `src/shared/utils/network_utils.ts:9` |
| `::bef` | 3 | `src/renderer/packages/initial_data.ts:520`, `src/renderer/packages/initial_data.ts:584`, `src/renderer/static/globals.css:398` |
| `::C` | 2 | `src/main/sandbox/manager.test.ts:199`, `src/main/windows-powershell.ts:19` |
| `::E` | 7 | `src/main/built-in-browser/controller.test.ts:711`, `src/main/built-in-browser/controller.test.ts:720`, `src/main/built-in-browser/controller.test.ts:834`, `src/main/built-in-browser/controller.test.ts:846`, `src/main/built-in-browser/controller.test.ts:1426`, `src/main/built-in-browser/controller.ts:175`, … |
| `0.0.0.0` | 2 | `scripts/mobile-mcp-fixture.mjs:132`, `vite.config.web.ts:43` |
| `1.2.3.0` | 2 | `scripts/electron-builder-collector.test.mjs:83`, `scripts/electron-builder-collector.test.mjs:92` |
| `1.86.47.234` | 2 | `packages/chatbox-core/src/session/provider-avatars.generated.ts:91`, `src/renderer/components/icons/ProviderIcon.tsx:89` |
| `10.0.0.0` | 1 | `docs/technical/provider-networking.md:20` |
| `10.0.0.1` | 1 | `src/shared/utils/network_utils.test.ts:27` |
| `10.0.2.2` | 6 | `src/shared/services/native-license.test.ts:22`, `src/shared/services/native-license.test.ts:27`, `src/shared/services/native-web-search.test.ts:125`, `src/shared/services/native-web-search.test.ts:131`, `src/shared/services/native-web-search.test.ts:174`, `src/shared/services/native-web-search.test.ts:183` |
| `10.255.255.255` | 1 | `src/shared/utils/network_utils.test.ts:28` |
| `124.0.0.0` | 1 | `src/shared/services/native-web-search.ts:432` |
| `125.0.0.0` | 2 | `src/renderer/packages/web-search/base.ts:10`, `src/renderer/packages/web-search/base.ts:12` |
| `127.0.0.0` | 1 | `src/main/readability.ts:9` |
| `127.0.0.1` | 68 | `docs/electron-cdp-automation.md:37`, `docs/electron-cdp-automation.md:282`, `docs/electron-cdp-automation.md:314`, `docs/technical/code-execution.md:222`, `docs/ui-inventory.md:314`, `docs/ui-inventory.md:470`, … |
| `127.0.0.2` | 1 | `src/renderer/routes/settings/-modelSource.test.ts:5` |
| `127.255.255.255` | 1 | `src/shared/utils/network_utils.test.ts:14` |
| `127.example.com` | 1 | `src/renderer/routes/settings/-modelSource.test.ts:15` |
| `133.108.236.223` | 1 | `packages/chatbox-core/src/session/provider-avatars.generated.ts:223` |
| `142.122.249.244` | 1 | `packages/chatbox-core/src/session/provider-avatars.generated.ts:223` |
| `172.15.0.1` | 1 | `src/shared/utils/network_utils.test.ts:37` |
| `172.16.0.0` | 2 | `docs/technical/provider-networking.md:20`, `src/shared/utils/network_utils.ts:13` |
| `172.16.0.1` | 1 | `src/shared/utils/network_utils.test.ts:32` |
| `172.31.255.255` | 2 | `src/shared/utils/network_utils.test.ts:33`, `src/shared/utils/network_utils.ts:13` |
| `172.32.0.1` | 1 | `src/shared/utils/network_utils.test.ts:38` |
| `192.168.0.0` | 1 | `docs/technical/provider-networking.md:20` |
| `192.168.0.100` | 1 | `src/shared/utils/network_utils.test.ts:23` |
| `192.168.1.1` | 1 | `src/shared/utils/network_utils.test.ts:22` |
| `192.168.1.10` | 12 | `src/renderer/packages/model-setting-utils/custom-provider-setting-util.test.ts:79`, `src/shared/providers/definitions/models/custom-provider-proxy.test.ts:47`, `src/shared/providers/definitions/models/custom-provider-proxy.test.ts:93`, `src/shared/providers/definitions/models/custom-provider-proxy.test.ts:107`, `src/shared/providers/definitions/models/custom-provider-proxy.test.ts:115`, `src/shared/providers/definitions/models/custom-provider-proxy.test.ts:152`, … |
| `192.168.1.2` | 1 | `src/renderer/routes/settings/-modelSource.test.ts:13` |
| `2001:db8::1` | 1 | `src/renderer/components/settings/proxy-address.test.ts:11` |
| `243.248.24.24` | 1 | `packages/chatbox-core/src/session/provider-avatars.generated.ts:223` |
| `244.248.24.24` | 1 | `packages/chatbox-core/src/session/provider-avatars.generated.ts:223` |
| `244.249.24.24` | 1 | `packages/chatbox-core/src/session/provider-avatars.generated.ts:223` |
| `245.248.24.24` | 1 | `packages/chatbox-core/src/session/provider-avatars.generated.ts:223` |
| `302.ai` | 5 | `src/renderer/utils/provider-config.test.ts:443`, `src/renderer/utils/provider-config.test.ts:446`, `src/renderer/utils/provider-config.test.ts:450`, `src/renderer/utils/provider-config.test.ts:451`, `src/renderer/utils/provider-config.test.ts:474` |
| `42-report.doc` | 2 | `src/renderer/packages/mobile-work-mode/document-parser.test.ts:101`, `src/renderer/packages/mobile-work-mode/document-parser.test.ts:104` |
| `66696c653a31-42-report.doc` | 1 | `src/renderer/packages/mobile-work-mode/document-parser.test.ts:100` |
| `8.8.8.8` | 1 | `src/shared/utils/network_utils.test.ts:44` |
| `a.bin` | 1 | `src/main/built-in-browser/page-downloads.test.ts:109` |
| `a.com` | 1 | `src/renderer/packages/token.test.ts:360` |
| `a.csv` | 1 | `packages/chatbox-core/src/generation/agent-mode-suggestion.test.ts:114` |
| `a.example` | 23 | `src/main/built-in-browser/index.test.ts:77`, `src/main/built-in-browser/index.test.ts:78`, `src/main/built-in-browser/index.test.ts:80`, `src/main/built-in-browser/index.test.ts:81`, `src/main/built-in-browser/script-run.test.ts:100`, `src/main/built-in-browser/session-pages.test.ts:81`, … |
| `a.next` | 1 | `src/main/built-in-browser/controller.test.ts:1253` |
| `a.pdf` | 3 | `src/shared/services/deepseek-ocr.test.ts:111`, `src/shared/services/deepseek-ocr.test.ts:130`, `test/integration/storage-cleanup-unmigrated-session.test.ts:69` |
| `a.png` | 8 | `packages/chatbox-core/src/generation/GenerationService.test.ts:2709`, `packages/chatbox-core/src/generation/mid-run-compaction-media.test.ts:25`, `packages/chatbox-core/src/generation/mid-run-compaction-media.test.ts:95`, `src/main/built-in-browser/page-upload.test.ts:18`, `src/main/built-in-browser/page-upload.test.ts:26`, `src/shared/tools/view-image.test.ts:23`, … |
| `a.tilk` | 1 | `src/renderer/packages/web-search/bing.ts:32` |
| `a.ts` | 1 | `packages/chatbox-core/src/generation/stream-chunk-processor.test.ts:647` |
| `a.tsx` | 1 | `script/lib/i18n-context.mjs:221` |
| `a.txt` | 7 | `src/main/sandbox/copy-blob.test.ts:204`, `src/renderer/packages/token.test.ts:357`, `src/shared/sandbox/attachment-path.test.ts:49`, `src/shared/sandbox/attachment-path.test.ts:50`, `src/shared/utils/message.test.ts:308`, `src/shared/utils/message.test.ts:336`, … |
| `a.xlsx` | 1 | `src/shared/services/deepseek-ocr.test.ts:144` |
| `abc.def` | 1 | `src/main/operation-log.test.ts:21` |
| `abstract-ai-sdk.ts` | 1 | `docs/technical/reasoning-control.md:181` |
| `abstractaisdkmodel.chat` | 1 | `src/shared/models/content-part-accumulator.ts:7` |
| `acl.rs` | 1 | `docs/technical/windows-sandbox.md:71` |
| `action-gates.ts` | 2 | `docs/technical/chat-work-mode-split.md:55`, `packages/chatbox-core/src/session/mode-policy.ts:7` |
| `actionmenu.tsx` | 1 | `tasks/prd-code-organization-optimization.md:304` |
| `adaptivemodal.tsx` | 1 | `tasks/prd-code-organization-optimization.md:238` |
| `added.at` | 1 | `packages/chatbox-react/src/query/session-transcript-window.ts:1126` |
| `after.pages.at` | 1 | `packages/chatbox-react/src/query/session-transcript-window.test.ts:1158` |
| `after.rows.at` | 2 | `packages/chatbox-react/src/query/session-transcript-removal.test.ts:94`, `packages/chatbox-react/src/query/session-transcript-window.test.ts:858` |
| `agent-harness.test.ts` | 1 | `docs/technical/code-execution.md:256` |
| `agent-harness.ts` | 2 | `docs/technical/tools-and-integrations.md:180`, `docs/technical/tools-and-integrations.md:199` |
| `agent-mode-orchestration.test.ts` | 1 | `docs/technical/code-execution.md:259` |
| `agent-mode-suggestion.test.ts` | 1 | `docs/technical/code-execution.md:257` |
| `agent-mode-suggestion.ts` | 1 | `docs/technical/code-execution.md:134` |
| `agentmodeentry.locked` | 1 | `docs/technical/chat-work-mode-split.md:41` |
| `agentmodepanel.tsx` | 1 | `docs/technical/windows-sandbox.md:225` |
| `agentmodestate.ts` | 1 | `docs/technical/chat-work-mode-split.md:47` |
| `agents.md` | 17 | `.claude/skills/cherry-pick-pro/SKILL.md:60`, `docs/technical/build-and-deployment.md:5`, `docs/technical/code-execution.md:175`, `scripts/check-docs.mjs:68`, `scripts/check-docs.test.mjs:14`, `src/main/workspace-instructions.test.ts:36`, … |
| `agentskills.io` | 4 | `docs/product/index.md:18`, `docs/product/tools-and-integrations.md:62`, `docs/technical/agent-skills.md:76`, `src/shared/types/skills.ts:48` |
| `ai-gateway.vercel.sh` | 1 | `src/shared/providers/definitions/vercel-ai-gateway.ts:61` |
| `ai.google.dev` | 3 | `src/shared/providers/definitions/gemini-types.ts:3`, `src/shared/providers/definitions/gemini.ts:34`, `src/shared/utils/google-thinking.ts:11` |
| `ai.pydantic.dev` | 1 | `src/renderer/components/settings/mcp/registries.ts:379` |
| `aider.chat` | 3 | `docs/technical/agent-file-editing-research.md:246`, `docs/technical/agent-file-editing-research.md:247`, `docs/technical/agent-file-editing-research.md:248` |
| `aihubmix.com` | 10 | `script/translate.mjs:37`, `src/renderer/routes/settings/provider/$providerId.tsx:804`, `src/renderer/utils/provider-config.test.ts:484`, `src/renderer/utils/provider-config.test.ts:486`, `src/renderer/utils/provider-config.test.ts:487`, `src/shared/providers/definitions/models/custom-openai-responses.ts:74`, … |
| `airtable.png` | 1 | `src/renderer/components/settings/mcp/registries.ts:462` |
| `aka.ms` | 4 | `assets/installer.nsh:85`, `assets/installer.nsh:87`, `assets/installer.nsh:95`, `assets/installer.nsh:121` |
| `alias.dev` | 1 | `src/main/sandbox/attachment-seed-store.ts:60` |
| `alias.txt` | 1 | `src/main/file-mutations.test.ts:101` |
| `aliyuncs.com` | 1 | `src/main/knowledge-base/dashscope-rerank-client.ts:46` |
| `alpha.ts` | 1 | `src/main/sandbox/manager.windows.test.ts:321` |
| `ancestors.at` | 2 | `packages/chatbox-core/src/application/session/RowBackedSessionRepository.ts:798`, `packages/chatbox-core/src/application/session/session-message-structure.ts:67` |
| `annual-report.pdf` | 2 | `src/renderer/components/stories/InputSurfacesReal.stories.tsx:141`, `src/renderer/components/stories/InputSurfacesReal.stories.tsx:205` |
| `another.example` | 1 | `src/renderer/components/OnDemandImage.test.tsx:13` |
| `anthropic.messages` | 4 | `src/shared/models/abstract-ai-sdk-reasoning-metadata.test.ts:120`, `src/shared/models/abstract-ai-sdk-reasoning-metadata.test.ts:158`, `src/shared/models/abstract-ai-sdk-reasoning-metadata.test.ts:196`, `src/shared/models/cache-read-usage.test.ts:139` |
| `api-beta.chatboxai.app` | 2 | `src/shared/request/chatbox-api-origin.test.ts:17`, `src/shared/request/chatbox-api-origin.ts:9` |
| `api-docs.deepseek.com` | 3 | `docs/technical/reasoning-control.md:98`, `docs/technical/reasoning-control.md:99`, `src/shared/token-estimation/tokenizer.ts:104` |
| `api-edge.cognitive.microsofttranslator.com` | 2 | `src/renderer/packages/translation/__tests__/service.test.ts:143`, `src/renderer/packages/translation/service.ts:6` |
| `api-v2.example.com` | 2 | `src/renderer/components/settings/provider/importProviderState.test.ts:89`, `src/renderer/components/settings/provider/importProviderState.test.ts:137` |
| `api.302.ai` | 1 | `src/renderer/utils/provider-config.test.ts:454` |
| `api.ai-chatbox.com` | 1 | `docs/technical/auto-updater.md:55` |
| `api.aihubmix.com` | 1 | `src/renderer/utils/provider-config.test.ts:490` |
| `api.anthropic.com` | 19 | `src/renderer/utils/provider-config.test.ts:143`, `src/shared/providers/definitions/claude.test.ts:16`, `src/shared/providers/definitions/claude.ts:31`, `src/shared/providers/definitions/models/anthropic-cache-tool-loop.test.ts:246`, `src/shared/providers/definitions/models/claude.test.ts:68`, `src/shared/providers/definitions/models/reasoning-request-options.test.ts:227`, … |
| `api.base64.com` | 1 | `src/renderer/utils/provider-config.test.ts:414` |
| `api.bocha.cn` | 4 | `src/renderer/packages/web-search/bocha.test.ts:25`, `src/renderer/packages/web-search/bocha.test.ts:56`, `src/renderer/packages/web-search/bocha.test.ts:87`, `src/shared/services/native-web-search.ts:217` |
| `api.bochaai.com` | 4 | `src/renderer/packages/web-search/bocha.test.ts:26`, `src/renderer/packages/web-search/bocha.test.ts:57`, `src/renderer/packages/web-search/bocha.test.ts:88`, `src/shared/services/native-web-search.ts:217` |
| `api.chatboxai.app` | 25 | `docs/electron-cdp-automation.md:143`, `docs/technical/auto-updater.md:55`, `packages/chatbox-core/src/application/image-generation/async-client.test.ts:32`, `packages/chatbox-core/src/application/image-generation/async-client.test.ts:48`, `packages/chatbox-core/src/application/image-generation/async-client.ts:46`, `src/renderer/packages/remote.client-notification.test.ts:47`, … |
| `api.chatboxai.com` | 1 | `docs/technical/auto-updater.md:56` |
| `api.chatboxapp.xyz` | 1 | `docs/technical/auto-updater.md:56` |
| `api.cursor.com` | 1 | `docs/technical/subscription-oauth-research.md:86` |
| `api.deepseek.com` | 21 | `src/renderer/packages/web-search/deepseek.test.ts:19`, `src/renderer/packages/web-search/deepseek.test.ts:30`, `src/renderer/stores/sessionHelpers.test.ts:645`, `src/shared/providers/definitions/models/deepseek.test.ts:128`, `src/shared/providers/definitions/models/deepseek.ts:39`, `src/shared/providers/definitions/models/deepseek.ts:60`, … |
| `api.example` | 5 | `src/main/built-in-browser/controller.test.ts:700`, `src/main/built-in-browser/controller.test.ts:703`, `src/main/built-in-browser/controller.test.ts:719`, `src/main/built-in-browser/script-run.test.ts:63`, `src/main/built-in-browser/script-run.test.ts:71` |
| `api.example.com` | 29 | `packages/chatbox-core/src/application/copilots/FeaturedCopilotClient.test.ts:7`, `packages/chatbox-core/src/application/copilots/FeaturedCopilotClient.test.ts:17`, `packages/chatbox-core/src/application/copilots/FeaturedCopilotClient.test.ts:46`, `packages/chatbox-react/src/copilots/copilot-query-options.test.ts:28`, `packages/chatbox-react/src/copilots/copilot-query-options.test.ts:66`, `packages/chatbox-react/src/copilots/copilot-query-options.test.ts:100`, … |
| `api.example.test` | 2 | `src/renderer/components/chat/MessageErrTips.test.tsx:515`, `src/renderer/components/chat/MessageErrTips.test.tsx:537` |
| `api.github.com` | 2 | `src/main/skills/github-fetcher.ts:5`, `src/main/skills/github-fetcher.ts:132` |
| `api.githubcopilot.com` | 11 | `src/shared/models/openai-responses-tool-strict.test.ts:110`, `src/shared/oauth/copilot-oauth-fetch.test.ts:36`, `src/shared/providers/definitions/github-copilot.test.ts:63`, `src/shared/providers/definitions/github-copilot.test.ts:136`, `src/shared/providers/definitions/github-copilot.test.ts:150`, `src/shared/providers/definitions/github-copilot.test.ts:160`, … |
| `api.groq.com` | 4 | `docs/adding-new-provider.md:227`, `src/shared/providers/definitions/groq.ts:15`, `src/shared/providers/definitions/models/groq.ts:10`, `tasks/prd-provider-system-refactor.md:132` |
| `api.hunyuan.cloud.tencent.com` | 3 | `src/shared/models/index.test.ts:198`, `src/shared/providers/definitions/cn-openai-compatible-providers.test.ts:15`, `src/shared/providers/definitions/tencent-hunyuan.ts:5` |
| `api.lemonsqueezy.com` | 3 | `src/renderer/packages/lemonsqueezy.ts:34`, `src/renderer/packages/lemonsqueezy.ts:64`, `src/renderer/packages/lemonsqueezy.ts:79` |
| `api.longcat.chat` | 3 | `src/shared/models/index.test.ts:202`, `src/shared/providers/definitions/cn-openai-compatible-providers.test.ts:29`, `src/shared/providers/definitions/longcat.ts:5` |
| `api.minimal.com` | 3 | `src/renderer/utils/provider-config.test.ts:121`, `src/renderer/utils/provider-config.test.ts:132`, `test/cases/provider-config-import-manual-test.md:70` |
| `api.minimax.io` | 4 | `src/main/oauth/providers/minimax.test.ts:67`, `src/main/oauth/providers/minimax.ts:246`, `src/shared/models/index.test.ts:189`, `src/shared/providers/definitions/minimax.ts:6` |
| `api.minimaxi.com` | 4 | `src/main/oauth/providers/minimax.test.ts:30`, `src/main/oauth/providers/minimax.ts:252`, `src/shared/models/index.test.ts:190`, `src/shared/providers/definitions/minimax.ts:7` |
| `api.mistral.ai` | 4 | `src/shared/providers/definitions/mistral-ai.ts:23`, `src/shared/providers/definitions/models/mistral-ai.ts:49`, `src/shared/providers/definitions/models/mistral-ai.ts:70`, `src/shared/providers/definitions/models/openai-chat-sse-providers.test.ts:193` |
| `api.moonshot.ai` | 2 | `src/shared/models/index.test.ts:191`, `src/shared/providers/definitions/moonshot.ts:5` |
| `api.moonshot.cn` | 4 | `src/shared/models/index.test.ts:192`, `src/shared/providers/definitions/models/reasoning-request-options.test.ts:690`, `src/shared/providers/definitions/models/reasoning-request-options.test.ts:718`, `src/shared/providers/definitions/moonshot.ts:6` |
| `api.multitype.com` | 1 | `test/cases/provider-config-import-manual-test.md:149` |
| `api.neorouter.ai` | 2 | `test/integration/model-provider/claude-prompt-cache-live.test.ts:10`, `test/integration/model-provider/claude-prompt-cache-live.test.ts:36` |
| `api.openai.com` | 47 | `doc/FAQ-CN.md:15`, `doc/FAQ.md:15`, `src/main/oauth/providers/openai.ts:39`, `src/renderer/components/stories/CommonControlsReal.stories.tsx:192`, `src/renderer/components/stories/CommonControlsReal.stories.tsx:219`, `src/renderer/components/stories/MessageErrTipsReal.stories.tsx:135`, … |
| `api.openrouter.ai` | 1 | `test/cases/provider-config-import-manual-test.md:114` |
| `api.perplexity.ai` | 1 | `src/shared/providers/definitions/models/openai-chat-sse-providers.test.ts:209` |
| `api.producthunt.com` | 1 | `doc/README-CN.md:105` |
| `api.querit.ai` | 1 | `src/shared/services/native-web-search.ts:273` |
| `api.siliconflow.cn` | 3 | `src/main/knowledge-base/dashscope-rerank-client.test.ts:35`, `src/shared/providers/definitions/models/siliconflow.ts:12`, `src/shared/providers/definitions/siliconflow.ts:30` |
| `api.tavily.com` | 3 | `src/renderer/packages/web-search/tavily.ts:28`, `src/renderer/routes/settings/web-search.tsx:30`, `src/shared/services/native-web-search.ts:85` |
| `api.test` | 2 | `src/renderer/components/chat/message-error-presentation.test.ts:89`, `src/renderer/components/chat/message-error-presentation.test.ts:91` |
| `api.tools` | 1 | `src/shared/mobile-work/view-image.test.ts:37` |
| `api.valid.com` | 1 | `src/renderer/utils/provider-config.test.ts:327` |
| `api.vibedrop.cc` | 3 | `src/main/skills/builtin/vibedrop.ts:9`, `src/main/skills/builtin/vibedrop.ts:20`, `src/renderer/packages/vibedrop.ts:13` |
| `api.x.ai` | 2 | `src/shared/providers/definitions/models/xai.ts:17`, `src/shared/providers/definitions/xai.ts:15` |
| `api.x.com` | 4 | `src/shared/utils/llm_utils.test.ts:68`, `src/shared/utils/llm_utils.test.ts:69`, `src/shared/utils/llm_utils.ts:57`, `src/shared/utils/llm_utils.ts:58` |
| `api.xiaomimimo.com` | 3 | `src/shared/models/index.test.ts:201`, `src/shared/providers/definitions/cn-openai-compatible-providers.test.ts:22`, `src/shared/providers/definitions/xiaomi-mimo.ts:5` |
| `api.yourprovider.com` | 2 | `docs/adding-new-provider.md:58`, `docs/adding-new-provider.md:109` |
| `api2.cursor.sh` | 4 | `docs/technical/subscription-oauth-research.md:77`, `docs/technical/subscription-oauth-research.md:78`, `docs/technical/subscription-oauth-research.md:88`, `docs/technical/subscription-oauth-research.md:92` |
| `apikeys.tier` | 1 | `docs/technical/vibedrop-publish.md:67` |
| `app.asar` | 1 | `src/main/sandbox/manager.ts:445` |
| `app.asar.unpacked` | 10 | `.erb/scripts/patch-libsql.cjs:93`, `.erb/scripts/patch-libsql.cjs:99`, `.erb/scripts/runtime-deps.cjs:64`, `.erb/scripts/runtime-deps.cjs:71`, `.erb/scripts/runtime-deps.cjs:122`, `.erb/scripts/runtime-deps.cjs:128`, … |
| `app.auto-launch` | 1 | `src/renderer/packages/chatbox-cli/settings.ts:87` |
| `app.chatboxai.app` | 4 | `src/renderer/analytics/plausible.test.ts:87`, `src/renderer/analytics/plausible.test.ts:88`, `src/renderer/utils/track.test.ts:22`, `src/renderer/utils/track.test.ts:32` |
| `app.startup-page` | 1 | `src/renderer/packages/chatbox-cli/settings.ts:110` |
| `app.tavily.com` | 1 | `src/renderer/routes/settings/web-search.tsx:136` |
| `app.vibedrop.cc` | 23 | `docs/technical/vibedrop-publish.md:55`, `docs/ui-inventory.md:722`, `packages/chatbox-i18n/src/locales/ar/translation.json:904`, `packages/chatbox-i18n/src/locales/de/translation.json:904`, `packages/chatbox-i18n/src/locales/en/translation.json:911`, `packages/chatbox-i18n/src/locales/es/translation.json:904`, … |
| `appearance.font-size` | 2 | `src/renderer/packages/chatbox-cli/settings.ts:40`, `src/shared/mobile-work/product-info-tools.ts:84` |
| `appearance.language` | 2 | `src/renderer/packages/chatbox-cli/settings.ts:34`, `src/shared/mobile-work/product-info-tools.ts:83` |
| `appearance.spell-check` | 2 | `src/renderer/packages/chatbox-cli/settings.test.ts:101`, `src/renderer/packages/chatbox-cli/settings.ts:46` |
| `appearance.theme` | 9 | `src/renderer/packages/chatbox-cli/index.ts:144`, `src/renderer/packages/chatbox-cli/settings.test.ts:94`, `src/renderer/packages/chatbox-cli/settings.test.ts:96`, `src/renderer/packages/chatbox-cli/settings.test.ts:127`, `src/renderer/packages/chatbox-cli/settings.ts:28`, `src/renderer/packages/model-calls/toolsets/chatbox-cli.ts:23`, … |
| `appended.at` | 2 | `packages/chatbox-core/src/application/session/session-command.ts:112`, `packages/chatbox-core/src/application/session/session-command.ts:149` |
| `appicon.appiconset` | 1 | `docs/assets-icons-inventory.md:79` |
| `applescript.png` | 1 | `src/renderer/components/settings/mcp/registries.ts:477` |
| `application.sessions` | 1 | `scripts/check-mobile-boundaries.mjs:257` |
| `approved.txt` | 1 | `src/main/built-in-browser/page-upload.test.ts:70` |
| `apps.apple.com` | 2 | `doc/README-CN.md:60`, `src/renderer/components/layout/DesktopDownloadReminder.tsx:11` |
| `archive.bin` | 2 | `src/shared/context/builder.test.ts:691`, `src/shared/context/builder.test.ts:708` |
| `archive.tar.gz` | 1 | `src/shared/work-artifacts.test.ts:16` |
| `archive.unknown` | 1 | `src/renderer/components/stories/AppBaseReal.stories.tsx:336` |
| `archive.zip` | 8 | `packages/chatbox-core/src/io/zip.test.ts:23`, `src/main/deepseek-download.ts:62`, `src/renderer/components/stories/InputSurfacesReal.stories.tsx:227`, `src/renderer/packages/mobile-work-mode/attachments.test.ts:34`, `src/renderer/packages/mobile-work-mode/document-parser.test.ts:148`, `src/renderer/packages/mobile-work-mode/document-parser.test.ts:161`, … |
| `ark.cn-beijing.volces.com` | 2 | `src/shared/providers/definitions/models/volcengine.ts:17`, `src/shared/providers/definitions/volcengine.ts:13` |
| `asp.net` | 1 | `src/shared/file-extensions.ts:46` |
| `assets.chatboxai.app` | 5 | `src/renderer/components/NotificationMarkdown.tsx:6`, `src/renderer/packages/remote.client-notification.test.ts:24`, `src/renderer/pages/ClientNotificationWindow.test.tsx:412`, `src/renderer/pages/ClientNotificationWindow.test.tsx:475`, `src/renderer/pages/ClientNotificationWindow.test.tsx:535` |
| `assets.d.ts` | 1 | `docs/assets-icons-inventory.md:33` |
| `assistantmessages.at` | 1 | `src/renderer/stores/session/agent-harness.test.ts:1262` |
| `attachment-seed.ts` | 1 | `src/main/sandbox/attachment-seed-store.ts:25` |
| `attachment.pdf` | 1 | `src/main/built-in-browser/controller.test.ts:1125` |
| `attachments.at` | 1 | `src/renderer/packages/token-estimation/__tests__/useTokenEstimation.test.ts:207` |
| `attachments.tsx` | 1 | `tasks/prd-code-organization-optimization.md:224` |
| `auth` | 2 | `src/main/deeplinks.ts:27`, `src/renderer/platform/mobile_platform.ts:59` |
| `auth.openai.com` | 2 | `src/main/oauth/providers/openai.ts:8`, `src/main/oauth/providers/openai.ts:9` |
| `available.example.test` | 2 | `src/shared/request/chatbox-api-origin.test.ts:22`, `src/shared/request/chatbox-api-origin.test.ts:24` |
| `avatar.tsx` | 1 | `tasks/prd-code-organization-optimization.md:237` |
| `aws.amazon.com` | 1 | `src/shared/providers/definitions/bedrock.ts:10` |
| `azure-gateway.example.com` | 7 | `src/shared/providers/definitions/models/azure.test.ts:102`, `src/shared/providers/definitions/models/azure.test.ts:105`, `src/shared/providers/definitions/models/azure.test.ts:107`, `src/shared/providers/definitions/models/openai-chat-sse-providers.test.ts:160`, `src/shared/providers/definitions/models/openai-chat-sse-providers.test.ts:175`, `src/shared/utils/llm_utils.test.ts:133`, … |
| `azure-setting-util.ts` | 1 | `tasks/prd-provider-system-refactor.md:414` |
| `azure.microsoft.com` | 1 | `src/shared/providers/definitions/azure.ts:10` |
| `b.bin` | 1 | `packages/chatbox-core/src/generation/agent-mode-suggestion.test.ts:115` |
| `b.com` | 1 | `src/renderer/components/message-parts/sandbox-link.test.ts:47` |
| `b.docx` | 1 | `src/shared/services/deepseek-ocr.test.ts:131` |
| `b.epub` | 1 | `src/shared/services/deepseek-ocr.test.ts:144` |
| `b.example` | 15 | `src/main/built-in-browser/index.test.ts:79`, `src/main/built-in-browser/index.test.ts:82`, `src/main/built-in-browser/index.test.ts:83`, `src/main/built-in-browser/session-pages.test.ts:82`, `src/main/built-in-browser/session-pages.test.ts:83`, `src/main/built-in-browser/session-pages.test.ts:90`, … |
| `b.tsx` | 1 | `script/lib/i18n-context.mjs:221` |
| `b.txt` | 3 | `src/main/sandbox/copy-blob.test.ts:204`, `src/renderer/packages/token.test.ts:358`, `src/shared/utils/message.test.ts:332` |
| `backup.json` | 2 | `src/renderer/components/settings/BackupControls.test.tsx:237`, `src/renderer/components/settings/BackupControls.test.tsx:272` |
| `backup.zip` | 37 | `packages/chatbox-core/src/backup-v3/capacity.test.ts:87`, `packages/chatbox-core/src/backup-v3/capacity.test.ts:151`, `src/renderer/components/settings/BackupControls.test.tsx:238`, `src/renderer/components/settings/BackupControls.test.tsx:239`, `src/renderer/components/settings/BackupControls.test.tsx:295`, `src/renderer/components/settings/BackupControls.test.tsx:365`, … |
| `backupoptions.codec` | 1 | `docs/technical/data-backup.md:43` |
| `bad.docx` | 1 | `src/renderer/stores/sessionHelpers.test.ts:263` |
| `base-config.ts` | 1 | `tasks/prd-provider-system-refactor.md:485` |
| `bash.exe` | 8 | `docs/technical/windows-sandbox.md:97`, `src/main/sandbox/manager.test.ts:163`, `src/main/sandbox/manager.ts:213`, `src/main/sandbox/manager.ts:245`, `src/main/sandbox/manager.ts:259`, `src/main/sandbox/manager.ts:260`, … |
| `before.pages.at` | 1 | `packages/chatbox-react/src/query/session-transcript-window.test.ts:437` |
| `before.rows.at` | 3 | `packages/chatbox-react/src/query/session-transcript-window.test.ts:361`, `packages/chatbox-react/src/query/session-transcript-window.test.ts:1182`, `packages/chatbox-react/src/query/session-transcript-window.test.ts:1580` |
| `beforetarget.at` | 1 | `packages/chatbox-core/src/generation/GenerationService.test.ts:698` |
| `beta-new-db.chatboxai.app` | 2 | `src/shared/request/chatbox-api-origin.test.ts:18`, `src/shared/request/chatbox-api-origin.ts:10` |
| `beta.chatboxai.app` | 1 | `src/renderer/packages/remote.ts:118` |
| `big.js` | 1 | `package.json:196` |
| `big.tsx` | 3 | `script/lib/i18n-context.mjs:222`, `script/lib/i18n-context.mjs:223`, `script/lib/i18n-context.mjs:224` |
| `bigmodel.cn` | 2 | `src/shared/providers/definitions/zhipu-glm-coding-plan.ts:12`, `src/shared/providers/definitions/zhipu-glm-coding-plan.ts:13` |
| `bigquery.png` | 1 | `src/renderer/components/settings/mcp/registries.ts:501` |
| `bing-news.ts` | 1 | `docs/technical/tools-and-integrations.md:75` |
| `bing.ts` | 1 | `docs/technical/tools-and-integrations.md:74` |
| `biome.json` | 2 | `biome.json:52`, `biome.json:100` |
| `biomejs.dev` | 1 | `biome.json:2` |
| `bit.ly` | 1 | `src/renderer/index.tsx:175` |
| `blank.pdf` | 1 | `src/renderer/stores/sessionHelpers.test.ts:703` |
| `blank.txt` | 1 | `src/renderer/packages/model-calls/toolsets/code-execution.test.ts:368` |
| `blocked.csv` | 4 | `src/main/built-in-browser/controller.test.ts:535`, `src/main/built-in-browser/controller.test.ts:556`, `src/renderer/packages/model-calls/toolsets/built-in-browser.test.ts:326`, `src/renderer/packages/model-calls/toolsets/built-in-browser.test.ts:629` |
| `blocked.example` | 2 | `src/main/built-in-browser/controller.test.ts:740`, `src/main/built-in-browser/controller.test.ts:748` |
| `bocha.ts` | 1 | `docs/technical/tools-and-integrations.md:77` |
| `body.tools` | 4 | `src/shared/models/openai-responses-tool-strict.test.ts:103`, `src/shared/oauth/openai-oauth-fetch.ts:198`, `src/shared/oauth/openai-oauth-fetch.ts:199`, `src/shared/providers/definitions/models/native-image-apis.test.ts:90` |
| `bogus.run` | 1 | `src/main/built-in-browser/session-pages.test.ts:222` |
| `bomb.txt` | 2 | `packages/chatbox-core/src/io/zip.test.ts:300`, `packages/chatbox-core/src/io/zip.test.ts:307` |
| `book.epub` | 3 | `src/shared/file-extensions.test.ts:139`, `src/shared/file-extensions.test.ts:160`, `src/shared/file-extensions.test.ts:161` |
| `book.pdf` | 2 | `src/shared/file-extensions.test.ts:165`, `src/shared/token-estimation/attachments.test.ts:10` |
| `browser.upload` | 2 | `src/renderer/packages/model-calls/toolsets/built-in-browser.test.ts:581`, `src/renderer/packages/model-calls/toolsets/built-in-browser.ts:360` |
| `budget.csv` | 2 | `src/shared/services/native-session-search.test.ts:27`, `src/shared/services/native-session-search.test.ts:64` |
| `budget.numbers` | 2 | `src/shared/file-extensions.test.ts:182`, `src/shared/file-extensions.test.ts:183` |
| `budget.xlsx` | 5 | `src/renderer/packages/model-calls/toolsets/code-execution.test.ts:576`, `src/renderer/packages/model-calls/toolsets/code-execution.test.ts:588`, `src/shared/context/builder.test.ts:641`, `src/shared/context/builder.test.ts:665`, `src/shared/file-extensions.test.ts:124` |
| `buffer.buffer` | 1 | `src/main/sandbox/manager.ts:604` |
| `build-web.sh` | 1 | `.gitignore:97` |
| `build.sh` | 1 | `.gitignore:96` |
| `buildtools.mock.calls.at` | 1 | `src/renderer/stores/session/agent-harness.test.ts:304` |
| `builtin-skills.ts` | 1 | `docs/technical/mobile-work-mode.md:37` |
| `builtinbrowsertoolset.tools` | 1 | `src/renderer/stores/session/tools-builder.ts:576` |
| `bundle.tar.gz` | 1 | `src/shared/file-extensions.test.ts:200` |
| `button.shrink-0.mb-1` | 1 | `scripts/session-rag-eval/run-chatbox-flow-eval.mjs:325` |
| `byok-large.pdf` | 2 | `src/renderer/stores/sessionHelpers.test.ts:934`, `src/renderer/stores/sessionHelpers.test.ts:952` |
| `byok-very-large.pdf` | 1 | `src/renderer/stores/sessionHelpers.test.ts:974` |
| `c::` | 2 | `assets/installer.nsh:85`, `assets/installer.nsh:87` |
| `c.csv` | 1 | `src/shared/services/deepseek-ocr.test.ts:144` |
| `c.doc` | 1 | `src/shared/services/deepseek-ocr.test.ts:132` |
| `c.example` | 2 | `src/main/built-in-browser/session-pages.test.ts:161`, `src/main/built-in-browser/session-pages.test.ts:203` |
| `c.tsx` | 1 | `script/lib/i18n-context.mjs:221` |
| `c.txt` | 1 | `src/main/sandbox/copy-blob.test.ts:204` |
| `cache` | 2 | `src/renderer/packages/mobile-work-mode/artifacts.test.ts:41`, `src/renderer/packages/mobile-work-mode/artifacts.test.ts:45` |
| `cached-empty.pdf` | 1 | `src/renderer/stores/sessionHelpers.test.ts:399` |
| `cached.at` | 1 | `src/shared/providers/definitions/models/anthropic-cache-tool-loop.test.ts:184` |
| `cached.pdf` | 1 | `src/renderer/stores/sessionHelpers.test.ts:1073` |
| `call.page` | 2 | `src/main/built-in-browser/controller.ts:451`, `src/main/built-in-browser/controller.ts:546` |
| `cancelled.run` | 1 | `src/main/built-in-browser/controller.test.ts:1240` |
| `cap.rs` | 1 | `docs/technical/windows-sandbox.md:71` |
| `capacitor.config.ts` | 2 | `.claude/skills/cherry-pick-pro/SKILL.md:58`, `docs/assets-icons-inventory.md:5` |
| `capturehosts.at` | 5 | `src/main/built-in-browser/controller.test.ts:1606`, `src/main/built-in-browser/controller.test.ts:1624`, `src/main/built-in-browser/controller.test.ts:1629`, `src/main/built-in-browser/controller.test.ts:1706`, `src/main/built-in-browser/controller.test.ts:1707` |
| `case-probe.txt` | 3 | `src/main/sandbox/copy-blob.test.ts:218`, `src/main/sandbox/copy-blob.test.ts:219`, `src/main/sandbox/copy-blob.test.ts:220` |
| `cdn.example` | 1 | `src/renderer/components/Artifact.network.test.tsx:12` |
| `cdn.tailwindcss.com` | 1 | `src/renderer/components/artifact-code.ts:39` |
| `chain.at` | 1 | `packages/chatbox-react/src/query/session-transcript-window.test.ts:176` |
| `changed.txt` | 2 | `src/shared/utils/message.test.ts:351`, `src/shared/utils/message.test.ts:357` |
| `changes.at` | 2 | `packages/chatbox-core/src/application/image-generation/ImageGenerationService.test.ts:354`, `packages/chatbox-core/src/application/image-generation/ImageGenerationService.test.ts:751` |
| `chapter.xhtml` | 2 | `src/main/file-parser.test.ts:90`, `src/main/file-parser.test.ts:103` |
| `chart.html` | 1 | `src/main/sandbox/persist-artifact.test.ts:64` |
| `chart.png` | 23 | `packages/chatbox-core/src/generation/stream-chunk-processor.test.ts:1151`, `packages/chatbox-core/src/generation/stream-chunk-processor.test.ts:1163`, `src/renderer/packages/mobile-work-mode/CapacitorWorkspace.test.ts:152`, `src/renderer/packages/mobile-work-mode/CapacitorWorkspace.test.ts:153`, `src/renderer/packages/model-calls/toolsets/view-image.test.ts:236`, `src/renderer/packages/model-calls/toolsets/view-image.test.ts:254`, … |
| `chat.auto-compaction` | 1 | `src/renderer/packages/chatbox-cli/settings.ts:86` |
| `chat.auto-generate-title` | 1 | `src/renderer/packages/chatbox-cli/settings.ts:85` |
| `chat.compaction-threshold` | 1 | `src/renderer/packages/chatbox-cli/settings.ts:104` |
| `chat.completion` | 12 | `src/shared/models/cache-read-usage.test.ts:18`, `src/shared/providers/definitions/chatglm.test.ts:12`, `src/shared/providers/definitions/github-copilot.test.ts:304`, `src/shared/providers/definitions/models/azure.test.ts:62`, `src/shared/providers/definitions/models/openai.test.ts:69`, `src/shared/providers/definitions/models/openai.test.ts:101`, … |
| `chat.completion.chunk` | 27 | `src/shared/models/cache-read-usage.test.ts:18`, `src/shared/models/openai-responses-tool-strict.test.ts:60`, `src/shared/models/utils/openai-chat-sse-termination.test.ts:153`, `src/shared/models/utils/openai-chat-sse-termination.test.ts:154`, `src/shared/models/utils/openai-chat-sse-termination.test.ts:189`, `src/shared/models/utils/openai-chat-sse-termination.test.ts:190`, … |
| `chat.latex` | 1 | `src/renderer/packages/chatbox-cli/settings.ts:83` |
| `chat.markdown` | 1 | `src/renderer/packages/chatbox-cli/settings.ts:82` |
| `chat.max-context-messages` | 2 | `src/renderer/packages/chatbox-cli/settings.ts:64`, `src/shared/mobile-work/product-info-tools.ts:87` |
| `chat.mermaid` | 1 | `src/renderer/packages/chatbox-cli/settings.ts:84` |
| `chat.message-layout` | 1 | `src/renderer/packages/chatbox-cli/settings.ts:98` |
| `chat.qwen.ai` | 7 | `src/main/oauth/providers/qwen.test.ts:16`, `src/main/oauth/providers/qwen.test.ts:17`, `src/main/oauth/providers/qwen.test.ts:27`, `src/main/oauth/providers/qwen.test.ts:38`, `src/main/oauth/providers/qwen.ts:5`, `src/shared/providers/definitions/qwen-portal.ts:15`, … |
| `chat.show-avatar` | 1 | `src/renderer/packages/chatbox-cli/settings.ts:81` |
| `chat.show-message-timestamp` | 1 | `src/renderer/packages/chatbox-cli/settings.ts:80` |
| `chat.show-model-name` | 3 | `src/renderer/packages/chatbox-cli/settings.test.ts:116`, `src/renderer/packages/chatbox-cli/settings.test.ts:122`, `src/renderer/packages/chatbox-cli/settings.ts:70` |
| `chat.show-token-count` | 1 | `src/renderer/packages/chatbox-cli/settings.ts:78` |
| `chat.show-token-used` | 1 | `src/renderer/packages/chatbox-cli/settings.ts:79` |
| `chat.show-word-count` | 1 | `src/renderer/packages/chatbox-cli/settings.ts:77` |
| `chat.stream` | 6 | `src/renderer/packages/chatbox-cli/settings.test.ts:108`, `src/renderer/packages/chatbox-cli/settings.test.ts:111`, `src/renderer/packages/chatbox-cli/settings.ts:52`, `src/shared/mobile-work/product-info-tools.test.ts:52`, `src/shared/mobile-work/product-info-tools.test.ts:54`, `src/shared/mobile-work/product-info-tools.ts:85` |
| `chat.temperature` | 2 | `src/renderer/packages/chatbox-cli/settings.ts:58`, `src/shared/mobile-work/product-info-tools.ts:86` |
| `chatbox-1.1.0-arm64-mac.zip` | 3 | `docs/technical/auto-updater.md:275`, `docs/technical/auto-updater.md:298`, `docs/technical/auto-updater.md:301` |
| `chatbox-1.1.0-arm64.dmg` | 1 | `docs/technical/auto-updater.md:276` |
| `chatbox-image-generationsqlite.db` | 3 | `docs/technical/storage-map.md:78`, `packages/chatbox-core/src/persistence/capacitor-compatible-schema.ts:4`, `scripts/check-mobile-boundaries.mjs:333` |
| `chatbox-messagessqlite.db` | 2 | `docs/technical/storage-map.md:77`, `packages/chatbox-core/src/persistence/capacitor-compatible-schema.ts:5` |
| `chatbox-pro.pages.dev` | 1 | `.erb/configs/webpack.config.renderer.prod.ts:178` |
| `chatbox-react-native.db` | 2 | `scripts/check-mobile-boundaries.mjs:343`, `scripts/check-mobile-boundaries.mjs:373` |
| `chatbox-recovery-s.json` | 1 | `src/renderer/packages/session-startup-recovery/export.test.ts:26` |
| `chatbox-search.ts` | 1 | `docs/technical/tools-and-integrations.md:73` |
| `chatbox-session-metasqlite.db` | 3 | `docs/technical/storage-map.md:76`, `packages/chatbox-core/src/persistence/capacitor-compatible-schema.ts:3`, `scripts/check-mobile-boundaries.mjs:332` |
| `chatbox.browser.refs` | 2 | `src/main/built-in-browser/page-snapshot.test.ts:36`, `src/main/built-in-browser/page-snapshot.ts:15` |
| `chatbox.client-notification.display` | 3 | `src/renderer/pages/client-notification-storage.test.ts:38`, `src/renderer/pages/client-notification-storage.test.ts:39`, `src/renderer/pages/client-notification-storage.ts:10` |
| `chatbox.client-notification.displayed-batches.v1` | 1 | `src/renderer/pages/client-notification-storage.ts:1` |
| `chatbox.db` | 2 | `src/renderer/platform/storages.ts:152`, `src/renderer/platform/storages.ts:156` |
| `chatbox.exe` | 4 | `src/main/installer-command.test.ts:6`, `src/main/installer-command.test.ts:10`, `src/main/installer-command.test.ts:11`, `src/main/sandbox/exec-script.test.ts:51` |
| `chatbox.sessionstartupfailed` | 1 | `src/renderer/packages/session-startup-recovery/coordinator.ts:6` |
| `chatbox.sessionstartupinflight` | 11 | `src/renderer/packages/session-startup-recovery.test.ts:34`, `src/renderer/packages/session-startup-recovery.test.ts:86`, `src/renderer/packages/session-startup-recovery.test.ts:90`, `src/renderer/packages/session-startup-recovery.test.ts:99`, `src/renderer/packages/session-startup-recovery.test.ts:103`, `src/renderer/packages/session-startup-recovery.test.ts:110`, … |
| `chatbox.web-search-moved-tip-dismissed.v1` | 1 | `src/renderer/components/stories/InputSurfacesReal.stories.tsx:389` |
| `chatboxai-setting-util.ts` | 1 | `tasks/prd-provider-system-refactor.md:426` |
| `chatboxai.app` | 111 | `.erb/configs/webpack.config.renderer.prod.ts:178`, `.erb/configs/webpack.config.renderer.prod.ts:179`, `doc/README-CN.md:28`, `doc/README-CN.md:35`, `doc/README-CN.md:42`, `doc/README-CN.md:49`, … |
| `chatboxai.com` | 91 | `.erb/configs/webpack.config.renderer.prod.ts:178`, `doc/README-CN.md:231`, `packages/chatbox-i18n/src/locales/ar/translation.json:71`, `packages/chatbox-i18n/src/locales/ar/translation.json:72`, `packages/chatbox-i18n/src/locales/ar/translation.json:155`, `packages/chatbox-i18n/src/locales/ar/translation.json:158`, … |
| `chatboxapp.xyz` | 1 | `.erb/configs/webpack.config.renderer.prod.ts:178` |
| `chatboxclitoolset.tools` | 1 | `src/renderer/stores/session/tools-builder.ts:627` |
| `chatboxsqlite.db` | 3 | `docs/technical/storage-map.md:75`, `packages/chatbox-core/src/persistence/capacitor-compatible-schema.ts:2`, `scripts/check-mobile-boundaries.mjs:331` |
| `chatgpt.com` | 3 | `src/shared/oauth/openai-oauth-fetch.test.ts:93`, `src/shared/oauth/openai-oauth-fetch.test.ts:128`, `src/shared/oauth/openai-oauth-fetch.ts:6` |
| `chatmessageservice.replybelow` | 2 | `docs/technical/chat-work-mode-split.md:68`, `packages/chatbox-core/src/application/chat/ChatMessageService.reply-below.test.ts:50` |
| `chatmode.tools` | 1 | `src/renderer/stores/session/__tests__/tools-builder.test.ts:1055` |
| `chatoptions.tools` | 2 | `packages/chatbox-core/src/generation/GenerationService.ts:938`, `src/renderer/stores/session/agent-harness.ts:517` |
| `checkpoint.run` | 1 | `packages/chatbox-core/src/application/session/streaming-write-coordinator.ts:96` |
| `children.0.children.0.children.0.properties.classname` | 1 | `src/renderer/components/StreamingTextFade.test.tsx:100` |
| `children.at` | 1 | `packages/chatbox-core/src/application/session/session-copy-shape.ts:95` |
| `choice.eastmoney.com` | 1 | `src/renderer/components/settings/mcp/CustomServersSection.tsx:101` |
| `chroma.png` | 1 | `src/renderer/components/settings/mcp/registries.ts:57` |
| `chunk.providermetadata.google.thoughtsignature` | 1 | `docs/technical/gemini-tool-call-thought-signatures.md:53` |
| `cjk.txt` | 1 | `src/renderer/packages/model-calls/toolsets/filesystem.test.ts:224` |
| `claude-setting-util.ts` | 1 | `tasks/prd-provider-system-refactor.md:380` |
| `claude.ai` | 1 | `src/main/oauth/providers/anthropic.ts:7` |
| `claude.example.com` | 1 | `src/shared/providers/definitions/models/anthropic-cache-tool-loop.test.ts:262` |
| `claude.md` | 8 | `.claude/skills/cherry-pick-pro/SKILL.md:60`, `scripts/check-docs.mjs:78`, `scripts/check-docs.test.mjs:15`, `src/main/agent-persona/local-memory-scanner.test.ts:38`, `src/main/agent-persona/local-memory-scanner.test.ts:57`, `src/main/agent-persona/local-memory-scanner.test.ts:75`, … |
| `cleaned.csv` | 1 | `src/renderer/components/message-parts/sandbox-link.test.ts:28` |
| `clickup.png` | 1 | `src/renderer/components/settings/mcp/registries.ts:513` |
| `client.tools` | 1 | `packages/chatbox-core/src/mcp/controller.ts:571` |
| `cloud-fallback.docx` | 1 | `src/renderer/stores/sessionHelpers.test.ts:843` |
| `cloud-without-license.pdf` | 1 | `src/renderer/stores/sessionHelpers.test.ts:385` |
| `cloud.tencent.com` | 2 | `src/shared/providers/definitions/tencent-hunyuan.ts:12`, `src/shared/providers/definitions/tencent-hunyuan.ts:14` |
| `cmd.exe` | 2 | `src/main/mcp/shell-env.cjs:404`, `src/main/mcp/shell-env.cjs:1912` |
| `code-execution.test.ts` | 1 | `docs/technical/code-execution.md:260` |
| `code-execution.ts` | 1 | `docs/technical/windows-sandbox.md:231` |
| `codeexectoolset.tools` | 2 | `src/renderer/stores/session/tools-builder.ts:470`, `src/renderer/stores/session/tools-builder.ts:491` |
| `codex-command-runner.exe` | 2 | `docs/technical/windows-sandbox.md:69`, `docs/technical/windows-sandbox.md:178` |
| `codex-windows-sandbox-setup.exe` | 1 | `docs/technical/windows-sandbox.md:68` |
| `compaction-detector.ts` | 1 | `tasks/prd-compaction-ux-improvement.md:206` |
| `compactionprogressindicator.tsx` | 1 | `tasks/prd-compaction-ux-improvement.md:182` |
| `compactionservice.run` | 1 | `src/renderer/packages/context-management/compaction.ts:244` |
| `compactionstatus.tsx` | 2 | `tasks/prd-code-organization-optimization.md:187`, `tasks/prd-compaction-ux-improvement.md:158` |
| `complete.json` | 15 | `docs/technical/data-backup.md:82`, `packages/chatbox-core/src/backup-host/host.test.ts:571`, `packages/chatbox-core/src/backup-host/host.test.ts:597`, `packages/chatbox-core/src/backup-host/host.test.ts:811`, `packages/chatbox-core/src/backup-host/host.test.ts:878`, `packages/chatbox-core/src/backup-v3/archive.test.ts:287`, … |
| `complete.messages.at` | 1 | `packages/chatbox-core/src/generation/GenerationService.test.ts:515` |
| `component.vue` | 1 | `src/shared/file-extensions.test.ts:148` |
| `compressionmodal.tsx` | 1 | `tasks/prd-code-organization-optimization.md:238` |
| `config.json` | 9 | `docs/electron-cdp-automation.md:98`, `docs/technical/session-attachment-rag-eval.md:71`, `docs/technical/storage-map.md:13`, `docs/technical/storage-map.md:112`, `docs/technical/storage-map.md:131`, `scripts/session-rag-eval/README.md:50`, … |
| `config.yaml` | 1 | `docs/technical/vibedrop-publish.md:62` |
| `console.anthropic.com` | 4 | `src/main/oauth/providers/anthropic.test.ts:31`, `src/main/oauth/providers/anthropic.ts:8`, `src/main/oauth/providers/anthropic.ts:9`, `src/main/oauth/providers/anthropic.ts:22` |
| `console.cloud.tencent.com` | 1 | `src/shared/providers/definitions/tencent-hunyuan.ts:13` |
| `console.error` | 2 | `docs/technical/sentry-error-reporting.md:35`, `ERROR_HANDLING.md:5` |
| `console.info` | 3 | `scripts/check-renderer-colors.mjs:85`, `scripts/check-renderer-colors.mjs:105`, `scripts/check-shared-boundaries.mjs:1117` |
| `content.at` | 1 | `src/shared/models/text-replay-metadata.ts:79` |
| `contents.executejavascript.mock.calls.at` | 1 | `src/main/built-in-browser/controller.test.ts:338` |
| `context-7.png` | 1 | `src/renderer/components/settings/mcp/registries.ts:79` |
| `contract.pdf` | 2 | `src/renderer/components/stories/InputSurfacesReal.stories.tsx:184`, `src/renderer/components/stories/InputSurfacesReal.stories.tsx:309` |
| `contractcase.run` | 6 | `packages/chatbox-core/src/persistence/session-row-sql.test.ts:91`, `packages/chatbox-core/src/ports/testing/session-repository-contract.ts:220`, `packages/chatbox-core/src/ports/testing/session-row-store-contract.ts:673`, `packages/chatbox-core/src/testing/InMemorySessionRepository.contract.test.ts:7`, `packages/chatbox-core/src/testing/InMemorySessionRowStore.test.ts:7`, `src/renderer/storage/__tests__/SessionRowStorage.test.ts:88` |
| `conversations.json` | 1 | `src/shared/agent-persona/memory-import.test.ts:70` |
| `copilots.json` | 12 | `docs/technical/data-backup.md:5`, `packages/chatbox-core/src/backup-export/archive.test.ts:257`, `packages/chatbox-core/src/backup-export/legacy.ts:270`, `packages/chatbox-core/src/backup-v3/archive.test.ts:349`, `packages/chatbox-core/src/backup-v3/archive.test.ts:385`, `packages/chatbox-core/src/backup-v3/archive.test.ts:391`, … |
| `copilots.showinnewsession` | 1 | `packages/chatbox-core/src/application/copilots/CopilotPreferences.ts:3` |
| `copy.messages.at` | 1 | `packages/chatbox-core/src/application/session/session-thread-copy.test.ts:172` |
| `cors-proxy.chatboxai.app` | 3 | `src/renderer/packages/remote.ts:555`, `src/renderer/utils/request.test.ts:125`, `src/renderer/utils/request.ts:81` |
| `cover.png` | 1 | `src/shared/work-artifacts.test.ts:8` |
| `creatableselect.tsx` | 1 | `tasks/prd-code-organization-optimization.md:239` |
| `created.tools` | 1 | `packages/chatbox-core/src/mcp/controller.ts:499` |
| `createmobilegeneration.ts` | 1 | `docs/technical/mid-run-compaction.md:13` |
| `cssvariables.lookupfiles` | 1 | `.erb/.vscode/settings.json:2` |
| `current.csv` | 1 | `src/renderer/packages/model-calls/toolsets/built-in-browser.test.ts:361` |
| `current.png` | 3 | `src/renderer/packages/model-calls/toolsets/view-image.test.ts:457`, `src/renderer/packages/model-calls/toolsets/view-image.test.ts:485`, `src/renderer/packages/model-calls/toolsets/view-image.test.ts:498` |
| `currentsession.messages.at` | 5 | `src/renderer/packages/chatbox-cli/background-follow-up.test.ts:133`, `src/renderer/packages/chatbox-cli/background-follow-up.test.ts:206`, `src/renderer/packages/chatbox-cli/background-follow-up.test.ts:320`, `src/renderer/packages/chatbox-cli/background-follow-up.test.ts:333`, `src/renderer/stores/session/message-queue.test.ts:369` |
| `cursor.com` | 1 | `docs/technical/subscription-oauth-research.md:76` |
| `custom-gemini.ts` | 1 | `docs/technical/gemini-stream-error-handling.md:52` |
| `custom.api.com` | 2 | `src/shared/utils/llm_utils.test.ts:79`, `src/shared/utils/llm_utils.test.ts:80` |
| `custom.example.com` | 2 | `packages/chatbox-core/src/application/settings/export-projection.test.ts:29`, `packages/chatbox-core/src/application/settings/export-projection.test.ts:80` |
| `custom.i18n.key` | 1 | `src/shared/models/errors.test.ts:89` |
| `customer-interviews.xlsx` | 1 | `src/renderer/components/stories/KnowledgeBaseReal.stories.tsx:112` |
| `cwd-probe.txt` | 2 | `src/main/sandbox/manager.windows.test.ts:258`, `src/main/sandbox/manager.windows.test.ts:261` |
| `d.ppt` | 1 | `src/shared/services/deepseek-ocr.test.ts:133` |
| `d.tsx` | 1 | `script/lib/i18n-context.mjs:221` |
| `d.txt` | 1 | `src/main/sandbox/copy-blob.test.ts:204` |
| `daemon-pid.txt` | 1 | `src/main/skills/user-exec-runner.windows.test.ts:32` |
| `daemon.pid` | 3 | `src/main/skills/user-exec-runner.test.ts:186`, `src/main/skills/user-exec-runner.test.ts:188`, `src/main/skills/user-exec-runner.test.ts:197` |
| `dashboard.html` | 2 | `src/main/sandbox/manager.windows.test.ts:308`, `src/main/sandbox/manager.windows.test.ts:310` |
| `dashscope.aliyuncs.com` | 9 | `src/main/knowledge-base/dashscope-rerank-client.test.ts:34`, `src/main/knowledge-base/dashscope-rerank-client.test.ts:41`, `src/main/knowledge-base/dashscope-rerank-client.test.ts:42`, `src/shared/models/index.test.ts:187`, `src/shared/providers/definitions/models/reasoning-request-options.test.ts:463`, `src/shared/providers/definitions/models/reasoning-request-options.test.ts:497`, … |
| `dashscopererankclient.rerank` | 1 | `src/main/knowledge-base/dashscope-rerank-client.test.ts:126` |
| `data.csv` | 1 | `src/shared/file-extensions.test.ts:126` |
| `data.docx` | 2 | `src/shared/mobile-work/worker/document-parser.test.ts:58`, `src/shared/mobile-work/worker/document-parser.test.ts:59` |
| `data.json` | 3 | `src/main/sandbox/persist-artifact.test.ts:119`, `src/main/sandbox/preview-server.test.ts:69`, `src/shared/file-extensions.test.ts:137` |
| `data.pdf` | 1 | `src/shared/mobile-work/worker/document-parser.test.ts:57` |
| `data.rows.at` | 1 | `packages/chatbox-react/src/query/session-transcript-window.test.ts:187` |
| `data.xlsx` | 3 | `src/renderer/components/message-parts/sandbox-link.test.ts:24`, `src/renderer/stores/sessionHelpers.test.ts:1031`, `src/shared/mobile-work/worker/document-parser.test.ts:30` |
| `databases.at` | 1 | `packages/chatbox-core/src/persistence/session-row-local-sql.test.ts:179` |
| `debug.log` | 1 | `src/shared/file-extensions.test.ts:138` |
| `deck.odp` | 1 | `src/shared/file-extensions.test.ts:135` |
| `deck.ppt` | 4 | `src/renderer/packages/mobile-work-mode/attachments.test.ts:23`, `src/renderer/packages/mobile-work-mode/document-parser.test.ts:55`, `src/renderer/stores/sessionHelpers.test.ts:1031`, `src/shared/file-extensions.test.ts:95` |
| `deck.pptx` | 2 | `src/renderer/components/stories/InputSurfacesReal.stories.tsx:317`, `src/renderer/packages/mobile-work-mode/document-parser.test.ts:32` |
| `deepseek-chat-` | 16 | `packages/chatbox-i18n/src/locales/ar/translation.json:23`, `packages/chatbox-i18n/src/locales/de/translation.json:23`, `packages/chatbox-i18n/src/locales/en/translation.json:23`, `packages/chatbox-i18n/src/locales/es/translation.json:23`, `packages/chatbox-i18n/src/locales/fr/translation.json:23`, `packages/chatbox-i18n/src/locales/it-IT/translation.json:23`, … |
| `deepseek-setting-util.ts` | 1 | `tasks/prd-provider-system-refactor.md:402` |
| `deepseek.zip` | 1 | `src/renderer/components/settings/DeepSeekImportControls.test.tsx:79` |
| `deepseeksearch.parselink` | 1 | `src/renderer/packages/web-search/deepseek.test.ts:5` |
| `default-dark.png` | 1 | `src/renderer/pages/ClientNotificationWindow.test.tsx:551` |
| `default-light.png` | 4 | `src/renderer/pages/ClientNotificationWindow.test.tsx:512`, `src/renderer/pages/ClientNotificationWindow.test.tsx:530`, `src/renderer/pages/ClientNotificationWindow.test.tsx:548`, `src/renderer/pages/ClientNotificationWindow.test.tsx:553` |
| `defaults.ts` | 1 | `docs/electron-cdp-automation.md:306` |
| `definition.tools` | 2 | `src/shared/oauth/openai-oauth-fetch.ts:16`, `src/shared/oauth/openai-oauth-fetch.ts:17` |
| `definitions.tools` | 1 | `packages/chatbox-core/src/mcp/controller.ts:147` |
| `demo.txt` | 3 | `src/renderer/storage/StoreStorage.test.ts:28`, `src/renderer/storage/StoreStorage.test.ts:39`, `src/shared/services/model-message-converter.test.ts:121` |
| `dense.pdf` | 1 | `src/renderer/stores/sessionHelpers.test.ts:1056` |
| `design.psd` | 1 | `src/shared/file-extensions.test.ts:201` |
| `desktop.rs` | 1 | `docs/technical/windows-sandbox.md:72` |
| `detail.i18nkey` | 1 | `docs/technical/tools-and-integrations.md:145` |
| `developers.google.com` | 1 | `src/renderer/index.ejs:20` |
| `diagram.drawio` | 1 | `src/shared/work-artifacts.test.ts:17` |
| `dir.name` | 1 | `src/main/sandbox/attachment-seed.test.ts:45` |
| `directories.app` | 1 | `docs/technical/build-and-deployment.md:65` |
| `disabled.tools` | 5 | `src/renderer/packages/mobile-work-mode/runtime-memory.test.ts:166`, `src/renderer/stores/session/__tests__/tools-builder.test.ts:1491`, `src/shared/mobile-work/LocalWorkMode.test.ts:116`, `src/shared/mobile-work/LocalWorkMode.test.ts:117`, `src/shared/mobile-work/LocalWorkMode.test.ts:137` |
| `div.pointer-events-none` | 1 | `src/renderer/components/chat/MessageList.test.tsx:1763` |
| `doc.pdf` | 3 | `src/renderer/stores/session/attachment-ownership.test.ts:54`, `src/shared/file-extensions.test.ts:205`, `src/shared/session-attachment-rag/ownership.test.ts:5` |
| `doc.test` | 2 | `src/shared/services/native-web-search.test.ts:120`, `src/shared/services/native-web-search.test.ts:129` |
| `doc.txt` | 4 | `src/renderer/packages/token.test.ts:339`, `src/shared/utils/message.test.ts:344`, `src/shared/utils/message.test.ts:361`, `src/shared/utils/message.test.ts:406` |
| `docs.anthropic.com` | 4 | `src/renderer/packages/pic_utils.ts:49`, `src/shared/model-registry/transform.test.ts:101`, `src/shared/providers/definitions/claude.ts:32`, `src/shared/providers/definitions/models/claude.ts:144` |
| `docs.aws.amazon.com` | 1 | `src/shared/providers/definitions/bedrock.ts:11` |
| `docs.bigmodel.cn` | 1 | `src/shared/providers/definitions/zhipu-glm-coding-plan.ts:14` |
| `docs.chatboxai.app` | 1 | `src/renderer/routes/settings/provider/$providerId.tsx:521` |
| `docs.com` | 2 | `src/renderer/utils/provider-config.test.ts:284`, `src/renderer/utils/provider-config.test.ts:312` |
| `docs.example.com` | 5 | `src/renderer/components/stories/ChatSurfacesReal.stories.tsx:133`, `src/shared/services/native-web-search.test.ts:245`, `src/shared/services/native-web-search.test.ts:246`, `src/shared/services/native-web-search.test.ts:247`, `test/cases/file-conversation/sample.md:194` |
| `docs.polar.sh` | 1 | `src/renderer/components/settings/mcp/registries.ts:410` |
| `docs.readdocument` | 1 | `docs/technical/mobile-work-mode.md:25` |
| `docs.readpresentation` | 1 | `docs/technical/mobile-work-mode.md:25` |
| `docs.readspreadsheet` | 2 | `src/shared/mobile-work/builtin-skills.test.ts:17`, `src/shared/mobile-work/LocalWorkMode.test.ts:50` |
| `docs.tavily.com` | 1 | `src/renderer/packages/web-search/tavily.ts:49` |
| `docs.writepresentation` | 4 | `src/shared/mobile-work/builtin-skills.test.ts:16`, `src/shared/mobile-work/builtin-skills.test.ts:18`, `src/shared/mobile-work/LocalWorkMode.test.ts:51`, `src/shared/mobile-work/LocalWorkMode.test.ts:83` |
| `document.docx` | 1 | `src/renderer/components/InputBox/preprocessState.test.ts:42` |
| `document.pdf` | 3 | `src/renderer/components/InputBox/preprocessState.test.ts:70`, `src/renderer/storage/__tests__/StoreStorage.test.ts:18`, `src/renderer/storage/__tests__/StoreStorage.test.ts:33` |
| `document.txt` | 2 | `src/renderer/components/stories/KnowledgeBaseReal.stories.tsx:188`, `src/renderer/packages/token.test.ts:299` |
| `dom.describenode` | 4 | `src/main/built-in-browser/page-upload.test.ts:256`, `src/main/built-in-browser/page-upload.test.ts:285`, `src/main/built-in-browser/page-upload.test.ts:305`, `src/main/built-in-browser/page-upload.ts:140` |
| `dom.resolvenode` | 5 | `src/main/built-in-browser/page-upload.test.ts:253`, `src/main/built-in-browser/page-upload.test.ts:265`, `src/main/built-in-browser/page-upload.test.ts:284`, `src/main/built-in-browser/page-upload.test.ts:304`, `src/main/built-in-browser/page-upload.ts:263` |
| `dom.setfileinputfiles` | 8 | `src/main/built-in-browser/controller.test.ts:450`, `src/main/built-in-browser/page-upload.test.ts:161`, `src/main/built-in-browser/page-upload.test.ts:230`, `src/main/built-in-browser/page-upload.test.ts:266`, `src/main/built-in-browser/page-upload.test.ts:293`, `src/main/built-in-browser/page-upload.test.ts:316`, … |
| `done.csv` | 2 | `src/main/built-in-browser/page-downloads.test.ts:399`, `src/main/built-in-browser/page-downloads.test.ts:406` |
| `down.example` | 2 | `src/main/built-in-browser/controller.test.ts:710`, `src/main/built-in-browser/controller.test.ts:720` |
| `draft.md` | 2 | `src/renderer/packages/model-calls/toolsets/knowledge-base.test.ts:43`, `src/renderer/packages/model-calls/toolsets/knowledge-base.test.ts:51` |
| `draft.txt` | 3 | `src/renderer/packages/token-estimation/__tests__/useTokenEstimation.test.ts:121`, `src/renderer/packages/token-estimation/__tests__/useTokenEstimation.test.ts:165`, `src/renderer/packages/token-estimation/hooks/useDraftAttachmentTokens.test.ts:18` |
| `e::` | 1 | `src/main/sandbox/manager.ts:523` |
| `e::bef` | 2 | `src/renderer/components/shiki-code.css:13`, `src/renderer/components/shiki-code.css:58` |
| `e.pptx` | 1 | `src/shared/services/deepseek-ocr.test.ts:134` |
| `e.tsx` | 1 | `script/lib/i18n-context.mjs:221` |
| `e.txt` | 1 | `src/main/sandbox/copy-blob.test.ts:204` |
| `e2b.dev` | 1 | `src/renderer/components/settings/mcp/registries.ts:132` |
| `e2b.png` | 1 | `src/renderer/components/settings/mcp/registries.ts:133` |
| `ea::` | 1 | `src/renderer/static/globals.css:513` |
| `edge.microsoft.com` | 3 | `src/renderer/packages/translation/__tests__/service.test.ts:140`, `src/renderer/packages/translation/__tests__/service.test.ts:234`, `src/renderer/packages/translation/service.ts:5` |
| `edgeone.ts` | 1 | `docs/technical/vibedrop-publish.md:78` |
| `edited.tools` | 1 | `src/shared/providers/definitions/models/native-image-apis.test.ts:100` |
| `edited.zip` | 1 | `src/renderer/components/settings/BackupControls.test.tsx:326` |
| `electron-builder.yml` | 6 | `docs/assets-icons-inventory.md:5`, `docs/assets-icons-inventory.md:11`, `docs/technical/build-and-deployment.md:21`, `docs/technical/build-and-deployment.md:65`, `docs/technical/build-and-deployment.md:131`, `scripts/check-privacy.test.mjs:24` |
| `electron-react-boilerplate.js.org` | 2 | `.erb/scripts/check-native-dep.cjs:149`, `.erb/scripts/check-native-dep.js:140` |
| `electron.app` | 1 | `src/main/main.ts:242` |
| `electron.exe` | 1 | `src/main/skills/user-exec-runner.windows.test.ts:208` |
| `electron.vite.config.ts` | 3 | `scripts/check-privacy.test.mjs:9`, `scripts/ensure-desktop-automation-build.mjs:23`, `scripts/ensure-desktop-automation-build.test.mjs:19` |
| `elevenlabs.png` | 1 | `src/renderer/components/settings/mcp/registries.ts:421` |
| `empty-cloud-result.pdf` | 1 | `src/renderer/stores/sessionHelpers.test.ts:304` |
| `empty-mineru.pdf` | 1 | `src/renderer/stores/sessionHelpers.test.ts:722` |
| `empty-without-license.pdf` | 1 | `src/renderer/stores/sessionHelpers.test.ts:370` |
| `empty.pdf` | 1 | `src/renderer/stores/sessionHelpers.test.ts:289` |
| `empty.txt` | 3 | `src/main/ripgrep-search.test.ts:31`, `src/renderer/packages/model-calls/toolsets/code-execution.test.ts:349`, `src/renderer/packages/model-calls/toolsets/code-execution.test.ts:351` |
| `emulation.setdevicemetricsoverride` | 1 | `docs/electron-cdp-automation.md:270` |
| `enabled.tools` | 2 | `src/renderer/packages/mobile-work-mode/runtime-memory.test.ts:173`, `src/renderer/stores/session/__tests__/tools-builder.test.ts:1485` |
| `entitlements.mac.plist` | 1 | `docs/assets-icons-inventory.md:31` |
| `entry.locked` | 2 | `docs/technical/chat-work-mode-split.md:84`, `src/renderer/components/InputBox/AgentModePanel.tsx:552` |
| `env.rs` | 1 | `docs/technical/windows-sandbox.md:165` |
| `environment.example` | 2 | `scripts/ensure-app-deps.test.mjs:90`, `scripts/ensure-app-deps.test.mjs:92` |
| `error.message` | 1 | `docs/technical/tools-and-integrations.md:145` |
| `errorboundary.tsx` | 1 | `tasks/prd-code-organization-optimization.md:240` |
| `estimate.mock.calls.at` | 1 | `packages/chatbox-react/src/use-row-token-history.test.tsx:322` |
| `event.user` | 1 | `docs/technical/sentry-error-reporting.md:82` |
| `events.at` | 1 | `packages/chatbox-core/src/generation/generation-lock.test.ts:56` |
| `evil.com` | 3 | `src/renderer/packages/user-exec-whitelist.test.ts:137`, `src/renderer/packages/user-exec-whitelist.test.ts:138`, `src/renderer/packages/user-exec-whitelist.test.ts:238` |
| `evil.example` | 2 | `src/renderer/packages/mobile-work-mode/execution-message.test.ts:19`, `src/shared/dev-launch.test.ts:50` |
| `exa.png` | 1 | `src/renderer/components/settings/mcp/registries.ts:148` |
| `example.com` | 408 | `docs/plans/2026-03-23-chatbox-email-code-login-phase1.md:61`, `docs/plans/2026-03-23-chatbox-email-code-login-phase1.md:84`, `docs/ui-inventory.md:540`, `docs/ui-inventory.md:2622`, `packages/chatbox-core/src/application/chat/ChatMessageService.test.ts:166`, `packages/chatbox-core/src/application/context/compaction-summary.test.ts:28`, … |
| `example.invalid` | 6 | `packages/chatbox-core/src/testing/fixtures/published-backups/v1-released-empty-settings.json:54`, `packages/chatbox-core/src/testing/fixtures/published-backups/v1-released.json:54`, `packages/chatbox-core/src/testing/fixtures/published-backups/v2-released-missing-settings/sessions/released-v1235-session/session.json:1`, `packages/chatbox-core/src/testing/fixtures/published-backups/v2-released/sessions/released-v1235-session/session.json:1`, `test/integration/message-finish-tip.test.ts:95`, `test/integration/message-finish-tip.test.ts:104` |
| `example.org` | 3 | `src/shared/mcp-tool-schema.test.ts:20`, `src/shared/mcp-tool-schema.test.ts:21`, `src/shared/mobile-work/worker/office-text.test.ts:42` |
| `example.test` | 55 | `packages/chatbox-core/src/backup-export/session.test.ts:211`, `packages/chatbox-core/src/backup-export/session.test.ts:213`, `packages/chatbox-core/src/backup-export/session.test.ts:214`, `packages/chatbox-core/src/backup-export/session.test.ts:220`, `packages/chatbox-core/src/backup-export/v1.test.ts:245`, `packages/chatbox-core/src/backup-export/v1.test.ts:247`, … |
| `example.ts` | 1 | `src/main/ripgrep-search.test.ts:29` |
| `example.txt` | 1 | `src/renderer/packages/model-calls/toolsets/filesystem.test.ts:153` |
| `example.vault.azure.net` | 1 | `docs/technical/build-and-deployment.md:152` |
| `existing-site.vibedrop.site` | 8 | `src/renderer/modals/VibedropPublish.test.tsx:155`, `src/renderer/modals/VibedropPublish.test.tsx:191`, `src/renderer/modals/VibedropPublish.test.tsx:199`, `src/renderer/modals/VibedropPublish.test.tsx:211`, `src/renderer/modals/VibedropPublish.test.tsx:234`, `src/renderer/modals/VibedropPublish.test.tsx:242`, … |
| `exitfullscreenbutton.tsx` | 1 | `tasks/prd-code-organization-optimization.md:213` |
| `export.bin` | 1 | `src/renderer/platform/web_exporter.test.ts:57` |
| `export.csv` | 9 | `src/main/built-in-browser/controller.test.ts:875`, `src/main/built-in-browser/controller.test.ts:891`, `src/main/built-in-browser/controller.test.ts:897`, `src/main/built-in-browser/controller.test.ts:1045`, `src/main/built-in-browser/controller.test.ts:1068`, `src/main/built-in-browser/page-downloads.test.ts:422`, … |
| `export.txt` | 1 | `src/renderer/platform/filter_writer.test.ts:201` |
| `export.zip` | 6 | `src/main/deepseek-download.test.ts:23`, `src/main/deepseek-download.test.ts:56`, `src/renderer/components/settings/DeepSeekImportControls.test.tsx:97`, `src/renderer/platform/desktop_exporter.test.ts:9`, `src/renderer/platform/desktop_exporter.test.ts:31`, `src/renderer/platform/desktop_exporter.test.ts:46` |
| `extensionsettings.websearch.provider` | 1 | `docs/technical/tools-and-integrations.md:94` |
| `external.example` | 3 | `src/renderer/lib/format-chat.test.tsx:47`, `src/renderer/lib/format-chat.test.tsx:51`, `src/renderer/lib/format-chat.test.tsx:52` |
| `extra.json` | 1 | `packages/chatbox-core/src/backup-v3/archive.test.ts:554` |
| `f.messages.at` | 1 | `packages/chatbox-core/src/application/session/row-context.test.ts:64` |
| `f.png` | 1 | `src/shared/services/deepseek-ocr.test.ts:135` |
| `f.run` | 7 | `packages/chatbox-core/src/backup-v3/import-order.test.ts:142`, `packages/chatbox-core/src/backup-v3/import-order.test.ts:172`, `packages/chatbox-core/src/backup-v3/import-order.test.ts:184`, `packages/chatbox-core/src/backup-v3/import-order.test.ts:199`, `packages/chatbox-core/src/backup-v3/import-order.test.ts:221`, `packages/chatbox-core/src/backup-v3/import-order.test.ts:245`, … |
| `f.txt` | 5 | `src/renderer/stores/session/message-queue.test.ts:656`, `src/renderer/stores/session/message-queue.test.ts:669`, `src/renderer/stores/session/message-queue.test.ts:684`, `src/renderer/stores/session/steering.test.ts:315`, `test/integration/session-command-callers.test.ts:54` |
| `fallback.epub` | 1 | `src/main/file-parser.test.ts:221` |
| `fallback.example.com` | 2 | `src/renderer/packages/web-search/bocha.test.ts:48`, `src/renderer/packages/web-search/bocha.test.ts:61` |
| `favicon.ico` | 3 | `.erb/configs/webpack.config.renderer.dev.ts:184`, `.erb/configs/webpack.config.renderer.prod.ts:157`, `src/renderer/index.ejs:28` |
| `fetch.ts` | 1 | `docs/technical/ai-providers.md:122` |
| `file-edits.ts` | 1 | `src/shared/file-edits.test.ts:13` |
| `file-read.test.ts` | 1 | `docs/technical/code-execution.md:261` |
| `file.302.ai` | 1 | `src/renderer/utils/provider-config.test.ts:448` |
| `file.txt` | 5 | `packages/chatbox-core/src/backup-export/v1.test.ts:244`, `src/main/sandbox/manager.test.ts:640`, `src/shared/mobile-work/workspace-inputs.test.ts:11`, `test/integration/session-attachment-facts.test.ts:18`, `test/integration/session-attachment-facts.test.ts:76` |
| `files.example` | 4 | `src/main/built-in-browser/page-downloads.test.ts:54`, `src/main/built-in-browser/page-downloads.test.ts:94`, `src/main/built-in-browser/page-downloads.test.ts:140`, `src/main/built-in-browser/page-downloads.test.ts:142` |
| `files.list` | 1 | `src/shared/mobile-work/worker/runtime.ts:87` |
| `files.readbase64` | 3 | `src/shared/mobile-work/execution-contract.test.ts:21`, `src/shared/mobile-work/LocalWorkMode.test.ts:163`, `src/shared/mobile-work/worker/runtime.ts:82` |
| `files.readtext` | 3 | `src/shared/mobile-work/execution-contract.test.ts:19`, `src/shared/mobile-work/LocalWorkMode.test.ts:159`, `src/shared/mobile-work/worker/runtime.ts:75` |
| `files.writebase64` | 1 | `src/shared/mobile-work/worker/runtime.ts:83` |
| `files.writetext` | 1 | `src/shared/mobile-work/worker/runtime.ts:76` |
| `filesystem.svg` | 1 | `src/renderer/components/settings/mcp/registries.ts:203` |
| `filesystem.ts` | 1 | `docs/technical/windows-sandbox.md:226` |
| `filesystemtoolset.tools` | 1 | `src/renderer/stores/session/tools-builder.ts:587` |
| `filetoolset.tools` | 11 | `src/renderer/packages/model-calls/toolsets/file.test.ts:37`, `src/renderer/packages/model-calls/toolsets/file.test.ts:45`, `src/renderer/packages/model-calls/toolsets/file.test.ts:54`, `src/renderer/packages/model-calls/toolsets/file.test.ts:55`, `src/renderer/packages/model-calls/toolsets/file.test.ts:56`, `src/renderer/packages/model-calls/toolsets/file.test.ts:70`, … |
| `finishes.at` | 1 | `src/renderer/packages/token-estimation/__tests__/useTokenEstimation.test.ts:206` |
| `first-site.vibedrop.site` | 4 | `src/renderer/modals/VibedropPublish.test.tsx:113`, `src/renderer/modals/VibedropPublish.test.tsx:130`, `src/renderer/modals/VibedropPublish.test.tsx:134`, `src/renderer/modals/VibedropPublish.test.tsx:139` |
| `first.csv` | 2 | `src/main/built-in-browser/page-downloads.test.ts:266`, `src/main/built-in-browser/page-downloads.test.ts:283` |
| `first.example` | 1 | `src/main/built-in-browser/controller.test.ts:270` |
| `first.png` | 3 | `src/renderer/components/settings/BackupWarnings.test.tsx:30`, `src/renderer/components/settings/BackupWarnings.test.tsx:54`, `src/renderer/components/settings/BackupWarnings.test.tsx:61` |
| `first.txt` | 1 | `src/shared/context/builder.test.ts:940` |
| `fix.patch` | 2 | `src/shared/file-extensions.test.ts:111`, `src/shared/file-extensions.test.ts:177` |
| `fixture.bin` | 2 | `src/renderer/adapters/BrowserAttachmentAdapter.test.ts:6`, `src/renderer/adapters/BrowserAttachmentAdapter.test.ts:17` |
| `fixture.local` | 1 | `scripts/mobile-mcp-fixture.mjs:17` |
| `fork.txt` | 1 | `test/integration/session-attachment-facts.test.ts:54` |
| `forkservice.saveandresend` | 1 | `docs/technical/chat-work-mode-split.md:111` |
| `found.at` | 1 | `packages/chatbox-core/src/persistence/session-row-relations-read.ts:164` |
| `fs.realpathsync` | 1 | `docs/technical/tools-and-integrations.md:218` |
| `fs.statsync` | 1 | `docs/technical/tools-and-integrations.md:218` |
| `fs.writefile` | 1 | `src/main/sandbox/manager.ts:606` |
| `fsf.org` | 3 | `LICENSE:4`, `src/renderer/routes/about.tsx:112`, `src/renderer/routes/about.tsx:113` |
| `future.example.com` | 1 | `src/renderer/packages/mcp/controller.test.ts:841` |
| `g.jpeg` | 1 | `src/shared/services/deepseek-ocr.test.ts:136` |
| `gateway.example` | 2 | `src/shared/models/openai-responses-tool-strict.test.ts:109`, `src/shared/providers/reasoning-replay-source.test.ts:22` |
| `gateway.example.com` | 1 | `src/renderer/components/stories/SettingsManagementReal.stories.tsx:78` |
| `gemini-setting-util.ts` | 1 | `tasks/prd-provider-system-refactor.md:391` |
| `gemini.google.com` | 1 | `src/shared/providers/definitions/gemini.ts:30` |
| `gemini.ts` | 1 | `docs/technical/gemini-stream-error-handling.md:52` |
| `generatedimages.at` | 1 | `src/renderer/routes/image-creator/-components/edit-input.ts:9` |
| `generation.ts` | 3 | `docs/session-module-split-plan.md:220`, `docs/session-module-split-plan.md:222`, `docs/session-module-split-plan.md:333` |
| `generativelanguage.googleapis.com` | 7 | `src/shared/providers/definitions/gemini.ts:33`, `src/shared/utils/llm_utils.test.ts:110`, `src/shared/utils/llm_utils.test.ts:111`, `src/shared/utils/llm_utils.test.ts:116`, `src/shared/utils/llm_utils.test.ts:117`, `test/integration/model-provider/tool-contract-live.test.ts:72`, … |
| `get-docker.sh` | 4 | `team-sharing/README-CN.md:20`, `team-sharing/README-CN.md:21`, `team-sharing/README.md:18`, `team-sharing/README.md:19` |
| `get-key.com` | 2 | `src/renderer/utils/provider-config.test.ts:283`, `src/renderer/utils/provider-config.test.ts:310` |
| `get.docker.com` | 2 | `team-sharing/README-CN.md:20`, `team-sharing/README.md:18` |
| `ghcr.io` | 1 | `src/renderer/components/settings/mcp/registries.ts:108` |
| `ghost.png` | 1 | `src/renderer/components/settings/mcp/registries.ts:560` |
| `git-scm.com` | 2 | `README.md:106`, `src/renderer/components/message-parts/ToolCallPartUI.tsx:99` |
| `git.exe` | 5 | `docs/technical/windows-sandbox.md:97`, `src/main/sandbox/manager.test.ts:151`, `src/main/sandbox/manager.test.ts:162`, `src/main/sandbox/manager.ts:213`, `src/main/sandbox/manager.ts:256` |
| `github.com` | 124 | `.erb/configs/webpack.config.base.ts:61`, `.erb/configs/webpack.config.main.prod.ts:81`, `.erb/configs/webpack.config.preload.dev.ts:61`, `.eslintignore:35`, `.eslintrc.js:26`, `doc/FAQ-CN.md:7`, … |
| `gitlab.com` | 1 | `src/renderer/components/settings/mcp/registries.ts:125` |
| `gitmcp.io` | 1 | `src/renderer/components/settings/mcp/registries.ts:534` |
| `glm.example.com` | 2 | `src/shared/providers/definitions/zhipu-glm-coding-plan.test.ts:97`, `src/shared/providers/definitions/zhipu-glm-coding-plan.test.ts:101` |
| `global.npmrc` | 2 | `scripts/ensure-app-deps.test.mjs:22`, `scripts/ensure-app-deps.test.mjs:45` |
| `globals.css` | 1 | `src/renderer/components/layout/title-bar-overlay.ts:5` |
| `globalthis.dommatrix` | 1 | `docs/technical/build-and-deployment.md:76` |
| `gmail.com` | 1 | `package.json:77` |
| `google.com` | 1 | `src/shared/utils/network_utils.test.ts:43` |
| `google.generative-ai` | 4 | `src/shared/models/abstract-ai-sdk-reasoning-metadata.test.ts:363`, `src/shared/models/abstract-ai-sdk-reasoning-metadata.test.ts:405`, `src/shared/models/abstract-ai-sdk-reasoning-metadata.test.ts:515`, `src/shared/models/cache-read-usage.test.ts:137` |
| `groq.com` | 3 | `docs/adding-new-provider.md:224`, `src/shared/providers/definitions/groq.ts:12`, `tasks/prd-provider-system-refactor.md:128` |
| `group.tools` | 2 | `packages/chatbox-core/src/mcp/controller-naming.test.ts:19`, `packages/chatbox-core/src/mcp/controller.ts:726` |
| `groups.at` | 1 | `src/renderer/components/session/SessionList.tsx:325` |
| `guide.md` | 9 | `packages/chatbox-core/src/generation/legacy-tool-fallback.test.ts:81`, `scripts/check-docs.test.mjs:16`, `scripts/check-docs.test.mjs:69`, `scripts/check-docs.test.mjs:92`, `scripts/check-docs.test.mjs:95`, `scripts/check-docs.test.mjs:98`, … |
| `h.initiallocations.at` | 3 | `src/renderer/components/chat/MessageList.test.tsx:1596`, `src/renderer/components/chat/MessageList.test.tsx:1727`, `src/renderer/components/chat/MessageList.test.tsx:1738` |
| `h.jpg` | 1 | `src/shared/services/deepseek-ocr.test.ts:137` |
| `h.read.mock.calls.at` | 3 | `src/renderer/components/chat/MessageList.test.tsx:582`, `src/renderer/components/chat/MessageList.test.tsx:1457`, `src/renderer/components/chat/MessageList.test.tsx:1554` |
| `h.starts.at` | 3 | `src/renderer/components/chat/MessageList.test.tsx:1612`, `src/renderer/components/chat/MessageList.test.tsx:1672`, `src/renderer/components/chat/MessageList.test.tsx:1712` |
| `handbook.md` | 3 | `src/main/session-attachment-rag/db.test.ts:71`, `src/main/session-attachment-rag/file-loaders.test.ts:92`, `src/main/session-attachment-rag/file-loaders.test.ts:143` |
| `handbook.pdf` | 2 | `src/renderer/components/stories/InputSurfacesReal.stories.tsx:217`, `src/renderer/components/stories/InputSurfacesReal.stories.tsx:333` |
| `handlestat.dev` | 1 | `src/main/workspace-instructions.ts:29` |
| `harmony-node-runner.cjs` | 1 | `src/main/sandbox/manager.ts:854` |
| `harness.persisted.at` | 1 | `packages/chatbox-core/src/generation/GenerationService.test.ts:884` |
| `harness.preparedrequests.at` | 3 | `packages/chatbox-core/src/generation/GenerationService.test.ts:694`, `packages/chatbox-core/src/generation/GenerationService.test.ts:711`, `packages/chatbox-core/src/generation/GenerationService.test.ts:3213` |
| `harness.preparedtargetmessageindexes.at` | 1 | `packages/chatbox-core/src/generation/GenerationService.test.ts:1015` |
| `harness.preparedwebbrowsing.at` | 2 | `packages/chatbox-core/src/generation/GenerationService.test.ts:929`, `packages/chatbox-core/src/generation/GenerationService.test.ts:938` |
| `harness.published.at` | 8 | `packages/chatbox-core/src/application/session/SessionService.test.ts:216`, `packages/chatbox-core/src/application/session/SessionService.test.ts:549`, `packages/chatbox-core/src/application/session/SessionService.test.ts:577`, `packages/chatbox-core/src/application/session/SessionService.test.ts:601`, `packages/chatbox-core/src/application/session/SessionService.test.ts:621`, `packages/chatbox-core/src/application/session/SessionService.test.ts:746`, … |
| `harness.service.run` | 32 | `packages/chatbox-core/src/application/context/CompactionService.test.ts:149`, `packages/chatbox-core/src/application/context/CompactionService.test.ts:170`, `packages/chatbox-core/src/application/context/CompactionService.test.ts:192`, `packages/chatbox-core/src/application/context/CompactionService.test.ts:210`, `packages/chatbox-core/src/application/context/CompactionService.test.ts:211`, `packages/chatbox-core/src/application/context/CompactionService.test.ts:214`, … |
| `harness.session.messages.at` | 3 | `packages/chatbox-core/src/application/context/CompactionService.test.ts:299`, `packages/chatbox-core/src/generation/GenerationService.test.ts:795`, `packages/chatbox-core/src/generation/GenerationService.test.ts:865` |
| `header.tsx` | 1 | `tasks/prd-code-organization-optimization.md:211` |
| `headerreal.stories` | 2 | `docs/ui-inventory.md:2800`, `src/renderer/dev/uiInventory.generated.ts:6215` |
| `help.aliyun.com` | 1 | `src/main/knowledge-base/dashscope-rerank-client.ts:19` |
| `help.github.com` | 1 | `.gitignore:99` |
| `heroku.png` | 1 | `src/renderer/components/settings/mcp/registries.ts:188` |
| `highlight.js` | 1 | `package.json:230` |
| `history.at` | 1 | `src/shared/services/model-message-converter.test.ts:1193` |
| `history.csv` | 1 | `src/renderer/stores/session/agent-harness.test.ts:271` |
| `html.duckduckgo.com` | 1 | `src/renderer/packages/web-search/duckduckgo.ts:12` |
| `huge-file.bin` | 1 | `src/main/skills/installer.test.ts:386` |
| `huge.iso` | 2 | `src/main/built-in-browser/page-downloads.test.ts:340`, `src/main/built-in-browser/page-downloads.test.ts:350` |
| `i.webp` | 1 | `src/shared/services/deepseek-ocr.test.ts:138` |
| `icon-1024.png` | 1 | `docs/assets-icons-inventory.md:50` |
| `icon-background.png` | 1 | `docs/assets-icons-inventory.md:65` |
| `icon-foreground.png` | 1 | `docs/assets-icons-inventory.md:64` |
| `icon-only.png` | 1 | `docs/assets-icons-inventory.md:66` |
| `icon-raw.png` | 1 | `docs/assets-icons-inventory.md:40` |
| `icon.icns` | 1 | `docs/assets-icons-inventory.md:25` |
| `icon.ico` | 3 | `docs/assets-icons-inventory.md:19`, `docs/assets-icons-inventory.md:26`, `src/main/main.ts:378` |
| `icon.png` | 5 | `docs/assets-icons-inventory.md:17`, `docs/assets-icons-inventory.md:27`, `docs/assets-icons-inventory.md:50`, `src/main/main.ts:370`, `src/main/main.ts:493` |
| `icon.svg` | 4 | `docs/assets-icons-inventory.md:39`, `src/renderer/packages/model-calls/toolsets/code-execution.test.ts:498`, `src/renderer/packages/model-calls/toolsets/code-execution.test.ts:500`, `src/renderer/packages/model-calls/toolsets/view-image.test.ts:747` |
| `icon.url` | 1 | `src/renderer/utils/provider-config.test.ts:280` |
| `icontemplate.png` | 3 | `docs/assets-icons-inventory.md:18`, `docs/assets-icons-inventory.md:29`, `src/main/main.ts:376` |
| `icontemplateraw.png` | 1 | `docs/assets-icons-inventory.md:41` |
| `icontemplaterawpreview.png` | 1 | `docs/assets-icons-inventory.md:42` |
| `identity.rs` | 1 | `docs/technical/windows-sandbox.md:72` |
| `ids.at` | 2 | `packages/chatbox-core/src/persistence/session-row-sql-native-read.test.ts:34`, `packages/chatbox-core/src/persistence/session-row-sql.test.ts:813` |
| `ignored.md` | 2 | `src/main/sandbox/manager.windows.test.ts:323`, `src/main/sandbox/manager.windows.test.ts:329` |
| `ignored.ts` | 1 | `src/main/ripgrep-search.test.ts:32` |
| `image-1` | 1 | `src/renderer/packages/chatbox-cli/images.test.ts:165` |
| `image.bin` | 2 | `src/main/sandbox/read-file-base64.test.ts:28`, `src/main/sandbox/read-file-base64.test.ts:37` |
| `image.generate` | 17 | `packages/chatbox-core/src/message-approval.test.ts:22`, `src/renderer/components/InputBox/PendingActionBar.test.tsx:190`, `src/renderer/components/InputBox/PendingActionBar.tsx:95`, `src/renderer/components/stories/PendingActionBar.stories.tsx:65`, `src/renderer/packages/app-action-approval.test.ts:18`, `src/renderer/packages/app-action-approval.test.ts:24`, … |
| `image.png` | 10 | `packages/chatbox-core/src/importers/deepseek/import.test.ts:140`, `src/main/sandbox/read-file-base64.test.ts:47`, `src/renderer/components/message-parts/html-artifact-assets.test.ts:20`, `src/renderer/platform/filter_writer.test.ts:86`, `src/renderer/platform/filter_writer.test.ts:106`, `src/renderer/utils/mobile-request.test.ts:18`, … |
| `image.tsx` | 1 | `scripts/check-privacy.test.mjs:53` |
| `images.test` | 10 | `packages/chatbox-core/src/application/image-generation/ImageGenerationService.test.ts:30`, `packages/chatbox-core/src/application/image-generation/ImageGenerationService.test.ts:31`, `packages/chatbox-core/src/application/image-generation/ImageGenerationService.test.ts:245`, `packages/chatbox-core/src/application/image-generation/ImageGenerationService.test.ts:400`, `packages/chatbox-core/src/application/image-generation/ImageGenerationService.test.ts:405`, `packages/chatbox-core/src/application/image-generation/ImageGenerationService.test.ts:432`, … |
| `img.height` | 1 | `src/renderer/packages/pic_utils.ts:279` |
| `img.shields.io` | 5 | `doc/README-CN.md:89`, `doc/README-CN.md:92`, `doc/README-CN.md:95`, `doc/README-CN.md:98`, `doc/README-CN.md:101` |
| `img.width` | 1 | `src/renderer/packages/pic_utils.ts:279` |
| `import.meta.env.dev` | 1 | `src/renderer/components/NotificationMarkdown.tsx:41` |
| `index.ejs` | 2 | `.erb/configs/webpack.config.renderer.dev.ts:174`, `.erb/configs/webpack.config.renderer.prod.ts:148` |
| `index.html` | 15 | `.erb/configs/webpack.config.renderer.dev.ts:173`, `.erb/configs/webpack.config.renderer.prod.ts:145`, `docs/assets-icons-inventory.md:91`, `docs/assets-icons-inventory.md:93`, `docs/assets-icons-inventory.md:103`, `docs/product/code-execution.md:79`, … |
| `index.js` | 4 | `.erb/scripts/patch-libsql.cjs:109`, `scripts/check-shared-boundaries.mjs:290`, `src/main/sandbox/manager.ts:441`, `src/main/sandbox/manager.ts:450` |
| `index.md` | 2 | `scripts/check-docs.mjs:247`, `scripts/check-docs.mjs:256` |
| `index.ts` | 3 | `scripts/check-shared-boundaries.mjs:289`, `tasks/prd-code-organization-optimization.md:426`, `tasks/prd-provider-system-refactor.md:544` |
| `index.tsx` | 4 | `.erb/configs/webpack.config.renderer.dev.ts:52`, `.erb/configs/webpack.config.renderer.prod.ts:29`, `scripts/check-mobile-boundaries.mjs:68`, `src/renderer/setup/scrollbar-defaults.test.ts:11` |
| `index.web.ejs` | 1 | `.erb/configs/webpack.config.renderer.prod.ts:148` |
| `info.dev` | 1 | `src/main/built-in-browser/page-upload.ts:67` |
| `input.dispatchmouseevent` | 2 | `docs/electron-cdp-automation.md:210`, `docs/electron-cdp-automation.md:302` |
| `input.txt` | 5 | `packages/chatbox-core/src/generation/BasicGenerationPreparation.test.ts:201`, `packages/chatbox-core/src/generation/BasicGenerationPreparation.test.ts:240`, `src/shared/providers/definitions/models/reasoning-request-options.test.ts:156`, `src/shared/providers/definitions/models/reasoning-request-options.test.ts:179`, `src/shared/providers/definitions/models/reasoning-request-options.test.ts:202` |
| `inputbox.handlesubmit` | 1 | `tasks/prd-compaction-ux-improvement.md:137` |
| `inside.bin` | 1 | `src/main/sandbox/read-file-base64.test.ts:64` |
| `installer.exe` | 1 | `src/shared/file-extensions.test.ts:199` |
| `installer.nsh` | 1 | `docs/assets-icons-inventory.md:32` |
| `instrumentation-socket.io` | 3 | `pnpm-lock.yaml:3520`, `pnpm-lock.yaml:17632`, `pnpm-lock.yaml:18077` |
| `interfaces.ts` | 1 | `docs/technical/windows-sandbox.md:222` |
| `internalerror.algo.invalidparameter` | 1 | `src/renderer/packages/context-management/compaction.test.ts:261` |
| `interpolated.example` | 2 | `scripts/ensure-app-deps.test.mjs:100`, `scripts/ensure-app-deps.test.mjs:102` |
| `invalid.run` | 1 | `src/main/built-in-browser/session-pages.test.ts:192` |
| `invalid.test` | 1 | `src/shared/services/native-web-search.test.ts:192` |
| `io.modelcontextprotocol` | 10 | `scripts/mobile-mcp-fixture.mjs:111`, `src/renderer/packages/mcp/controller.test.ts:42`, `src/renderer/packages/mcp/controller.test.ts:126`, `src/renderer/packages/mcp/controller.test.ts:137`, `src/renderer/packages/mcp/controller.test.ts:379`, `src/renderer/packages/mcp/controller.test.ts:429`, … |
| `ipc-handlers.ts` | 1 | `docs/technical/windows-sandbox.md:220` |
| `iterm.png` | 1 | `src/renderer/components/settings/mcp/registries.ts:576` |
| `itunes.apple.com` | 1 | `src/renderer/modals/AppStoreRating.tsx:15` |
| `izs.me` | 3 | `pnpm-lock.yaml:8610`, `pnpm-lock.yaml:8628`, `pnpm-lock.yaml:12788` |
| `j.gif` | 1 | `src/shared/services/deepseek-ocr.test.ts:139` |
| `jitter.pdf` | 1 | `src/main/file-parser.test.ts:165` |
| `json-schema.org` | 8 | `src/renderer/packages/mcp/controller.test.ts:217`, `src/renderer/packages/mcp/controller.test.ts:325`, `src/shared/prompts.ts:76`, `src/shared/prompts.ts:93`, `src/shared/prompts.ts:117`, `src/shared/validated-tool-schema.test.ts:88`, … |
| `json.site` | 1 | `src/renderer/packages/vibedrop.ts:110` |
| `k.bmp` | 1 | `src/shared/services/deepseek-ocr.test.ts:140` |
| `k9m2p8x7.vibedrop.site` | 1 | `src/main/skills/builtin/vibedrop.ts:20` |
| `kbtoolset.tools` | 1 | `src/renderer/stores/session/tools-builder.ts:461` |
| `keep.txt` | 8 | `packages/chatbox-core/src/io/zip.test.ts:66`, `packages/chatbox-core/src/io/zip.test.ts:73`, `packages/chatbox-core/src/io/zip.test.ts:75`, `src/main/built-in-browser/page-downloads.test.ts:213`, `src/main/built-in-browser/page-downloads.test.ts:222`, `src/main/built-in-browser/page-downloads.test.ts:231`, … |
| `kept.example` | 3 | `src/renderer/setup/storage_clear.test.ts:203`, `src/renderer/setup/storage_clear.test.ts:214`, `src/renderer/setup/storage_clear.test.ts:225` |
| `l.tiff` | 1 | `src/shared/services/deepseek-ocr.test.ts:141` |
| `large-app.tsx` | 1 | `src/renderer/stores/sessionHelpers.test.ts:919` |
| `large-archive.txt` | 1 | `src/renderer/components/stories/KnowledgeBaseReal.stories.tsx:142` |
| `large-budget.xlsx` | 1 | `src/renderer/stores/sessionHelpers.test.ts:904` |
| `large-data.csv` | 1 | `src/renderer/stores/sessionHelpers.test.ts:889` |
| `large-dataset.csv` | 1 | `src/renderer/components/stories/InputSurfacesReal.stories.tsx:149` |
| `large-output.txt` | 1 | `src/main/sandbox/manager.windows.test.ts:291` |
| `large-report.pdf` | 1 | `src/renderer/components/stories/ModalsReal.stories.tsx:183` |
| `large.docx` | 1 | `src/shared/mobile-work/worker/document-parser.test.ts:37` |
| `large.pdf` | 6 | `packages/chatbox-core/src/session/message-facts.conversation.test.ts:32`, `src/renderer/packages/model-calls/toolsets/session-attachment-rag.test.ts:47`, `src/renderer/packages/model-calls/toolsets/session-attachment-rag.test.ts:93`, `src/renderer/packages/model-calls/toolsets/session-attachment-rag.test.ts:149`, `src/renderer/packages/model-calls/toolsets/session-attachment-rag.test.ts:170`, `src/renderer/stores/session/agent-harness.test.ts:241` |
| `large.png` | 1 | `src/renderer/packages/model-calls/toolsets/view-image.test.ts:610` |
| `large.pptx` | 1 | `src/shared/mobile-work/worker/document-parser.test.ts:51` |
| `large.txt` | 8 | `packages/chatbox-core/src/io/zip.test.ts:196`, `src/main/sandbox/file-read.test.ts:72`, `src/renderer/components/InputBox/Attachments.test.tsx:62`, `src/renderer/components/InputBox/Attachments.test.tsx:88`, `src/renderer/components/InputBox/Attachments.test.tsx:107`, `src/renderer/components/InputBox/sessionAttachmentState.test.ts:12`, … |
| `lastpage.items.at` | 1 | `packages/chatbox-react/src/query/session-query-bridge.ts:447` |
| `lastpage.messages.at` | 1 | `packages/chatbox-react/src/query/session-transcript-window.ts:861` |
| `late.csv` | 1 | `src/main/built-in-browser/page-downloads.test.ts:145` |
| `late.example` | 1 | `src/main/built-in-browser/controller.test.ts:724` |
| `late.txt` | 1 | `src/renderer/packages/mobile-work-mode/CapacitorWorkspace.test.ts:68` |
| `later.csv` | 2 | `src/main/built-in-browser/page-downloads.test.ts:400`, `src/main/built-in-browser/page-downloads.test.ts:408` |
| `later.txt` | 1 | `src/renderer/stores/session/generation-cancellation.test.ts:524` |
| `latest-mac.yml` | 1 | `docs/technical/auto-updater.md:277` |
| `lazynumberinput.tsx` | 1 | `tasks/prd-code-organization-optimization.md:239` |
| `lazyslider.tsx` | 1 | `tasks/prd-code-organization-optimization.md:241` |
| `learn.microsoft.com` | 2 | `src/renderer/components/message-parts/ToolCallPartUI.tsx:100`, `src/shared/providers/definitions/azure.ts:11` |
| `lecture.pdf` | 10 | `src/renderer/components/InputBox/Attachments.test.tsx:36`, `src/renderer/components/InputBox/Attachments.test.tsx:47`, `src/renderer/components/InputBox/Attachments.test.tsx:51`, `src/renderer/components/knowledge-base/KnowledgeBaseFileErrorButton.test.tsx:24`, `src/renderer/components/knowledge-base/KnowledgeBaseFileErrorButton.test.tsx:42`, `src/renderer/modals/FileParseError.test.tsx:145`, … |
| `legacy-auto.example.com` | 1 | `src/renderer/packages/mcp/controller.test.ts:585` |
| `legacy-site.vibedrop.site` | 1 | `src/renderer/modals/VibedropPublish.test.tsx:351` |
| `legacy.png` | 2 | `src/shared/tool-result-image.test.ts:39`, `src/shared/tool-result-image.test.ts:44` |
| `legacy.xls` | 1 | `src/shared/file-extensions.test.ts:125` |
| `letter.doc` | 1 | `src/renderer/packages/mobile-work-mode/attachments.test.ts:21` |
| `letter.docx` | 1 | `src/renderer/packages/mobile-work-mode/attachments.test.ts:15` |
| `license.vscode-ripgrep` | 2 | `.erb/scripts/copy-ripgrep.cjs:51`, `src/main/copy-ripgrep.test.ts:65` |
| `licensed-large.pdf` | 1 | `src/renderer/stores/sessionHelpers.test.ts:873` |
| `lifecycle.online` | 3 | `packages/chatbox-react/src/query/host-lifecycle.ts:32`, `packages/chatbox-react/src/query/host-lifecycle.ts:33`, `packages/chatbox-react/src/query/host-lifecycle.ts:49` |
| `lifecycle.run` | 3 | `src/shared/mobile-work/workspace-cleanup.test.ts:54`, `src/shared/mobile-work/workspace-cleanup.test.ts:59`, `src/shared/mobile-work/workspace-cleanup.test.ts:61` |
| `lightdash.png` | 1 | `src/renderer/components/settings/mcp/registries.ts:588` |
| `link.tsx` | 1 | `tasks/prd-code-organization-optimization.md:237` |
| `link.txt` | 4 | `src/main/built-in-browser/page-upload.test.ts:20`, `src/main/built-in-browser/page-upload.test.ts:31`, `src/main/built-in-browser/page-upload.test.ts:43`, `src/main/built-in-browser/page-upload.test.ts:46` |
| `local-first.pdf` | 1 | `src/renderer/stores/sessionHelpers.test.ts:828` |
| `local-provider.ts` | 1 | `docs/technical/windows-sandbox.md:223` |
| `local.md` | 1 | `packages/chatbox-core/src/generation/legacy-tool-fallback.test.ts:125` |
| `localhost` | 891 | `.erb/configs/webpack.config.renderer.dev.ts:50`, `docs/technical/auto-updater.md:287`, `docs/technical/auto-updater.md:290`, `docs/technical/auto-updater.md:312`, `docs/ui-inventory.md:511`, `docs/ui-inventory.md:524`, … |
| `localhost.example.com` | 1 | `src/renderer/routes/settings/-modelSource.test.ts:14` |
| `localsandboxprovider.exec` | 1 | `src/renderer/sandbox/local-provider.test.ts:121` |
| `localsandboxprovider.getstatus` | 1 | `src/renderer/sandbox/local-provider.test.ts:101` |
| `localsandboxprovider.init` | 1 | `src/renderer/sandbox/local-provider.test.ts:41` |
| `localsandboxprovider.search` | 1 | `src/renderer/sandbox/local-provider.test.ts:73` |
| `location.directory` | 3 | `src/main/built-in-browser/page-downloads.ts:49`, `src/main/built-in-browser/page-downloads.ts:67`, `src/main/built-in-browser/page-downloads.ts:228` |
| `location.root` | 1 | `src/main/built-in-browser/page-downloads.ts:49` |
| `locked.pdf` | 1 | `src/renderer/platform/web_platform_utils.test.ts:55` |
| `log.info` | 195 | `scripts/ensure-desktop-automation-build.mjs:87`, `scripts/ensure-desktop-automation-build.mjs:93`, `scripts/ensure-desktop-automation-build.mjs:97`, `src/main/deeplinks.ts:13`, `src/main/deeplinks.ts:32`, `src/main/file-parser.ts:234`, … |
| `logger.info` | 14 | `src/main/mcp/ipc-stdio-transport.ts:37`, `src/main/mcp/ipc-stdio-transport.ts:65`, `src/main/mcp/ipc-stdio-transport.ts:75`, `src/main/mcp/ipc-stdio-transport.ts:83`, `src/main/mcp/ipc-stdio-transport.ts:89`, `src/main/mcp/ipc-stdio-transport.ts:95`, … |
| `logo192.png` | 1 | `docs/assets-icons-inventory.md:93` |
| `long-lines.txt` | 1 | `src/main/sandbox/file-read.test.ts:56` |
| `long.txt` | 7 | `src/main/ripgrep-search.test.ts:68`, `src/main/sandbox/file-read.test.ts:20`, `src/renderer/packages/model-calls/toolsets/code-execution.test.ts:391`, `src/renderer/packages/model-calls/toolsets/code-execution.test.ts:426`, `src/renderer/packages/model-calls/toolsets/code-execution.test.ts:439`, `src/renderer/packages/model-calls/toolsets/code-execution.test.ts:467`, … |
| `longcat.chat` | 3 | `src/shared/providers/definitions/longcat.ts:12`, `src/shared/providers/definitions/longcat.ts:13`, `src/shared/providers/definitions/longcat.ts:14` |
| `lost.pdf` | 1 | `test/integration/storage-cleanup-unmigrated-session.test.ts:117` |
| `m.tif` | 1 | `src/shared/services/deepseek-ocr.test.ts:142` |
| `main.go` | 1 | `src/shared/file-extensions.test.ts:145` |
| `main.js` | 3 | `.erb/scripts/check-build-exists.ts:7`, `docs/technical/build-and-deployment.md:71`, `docs/technical/build-and-deployment.md:78` |
| `main.log` | 2 | `src/main/qa-runtime.test.ts:105`, `src/main/qa-runtime.ts:149` |
| `main.sh` | 3 | `team-sharing/Dockerfile:4`, `team-sharing/Dockerfile:6`, `team-sharing/Dockerfile:8` |
| `main.ts` | 3 | `.erb/configs/webpack.config.main.prod.ts:25`, `docs/assets-icons-inventory.md:41`, `docs/assets-icons-inventory.md:101` |
| `manager.ts` | 3 | `docs/technical/windows-sandbox.md:216`, `docs/technical/windows-sandbox.md:228`, `docs/technical/windows-sandbox.md:229` |
| `manager.windows.test.ts` | 1 | `docs/technical/code-execution.md:262` |
| `manifest.json` | 46 | `docs/technical/data-backup.md:102`, `packages/chatbox-core/src/backup-export/archive.test.ts:177`, `packages/chatbox-core/src/backup-export/archive.test.ts:194`, `packages/chatbox-core/src/backup-export/legacy.ts:343`, `packages/chatbox-core/src/backup-host/host.test.ts:565`, `packages/chatbox-core/src/backup-host/host.test.ts:592`, … |
| `manual.md` | 3 | `src/renderer/stores/session/__tests__/tools-builder.test.ts:1558`, `src/renderer/stores/session/__tests__/tools-builder.test.ts:1628`, `src/shared/context/builder.test.ts:605` |
| `manual.pdf` | 16 | `src/renderer/packages/model-calls/toolsets/knowledge-base.test.ts:43`, `src/renderer/packages/model-calls/toolsets/knowledge-base.test.ts:50`, `src/renderer/packages/model-calls/toolsets/knowledge-base.test.ts:60`, `src/renderer/packages/model-calls/toolsets/knowledge-base.test.ts:67`, `src/renderer/packages/model-calls/toolsets/knowledge-base.test.ts:82`, `src/renderer/packages/model-calls/toolsets/knowledge-base.test.ts:97`, … |
| `mark.js` | 2 | `package.json:247`, `src/renderer/components/common/Mark.tsx:2` |
| `markdown.tsx` | 2 | `scripts/check-privacy.test.mjs:53`, `tasks/prd-code-organization-optimization.md:301` |
| `marked.at` | 1 | `src/shared/providers/definitions/models/anthropic-cache-tool-loop.test.ts:292` |
| `mcp` | 1 | `src/main/deeplinks.ts:15` |
| `mcp.chatboxai.app` | 2 | `docs/technical/tools-and-integrations.md:56`, `packages/chatbox-core/src/mcp/builtin.ts:10` |
| `mcp.edgeone.site` | 1 | `docs/technical/vibedrop-publish.md:11` |
| `mcp.example.com` | 2 | `src/renderer/components/stories/AppBaseReal.stories.tsx:623`, `src/renderer/components/stories/SettingsManagementReal.stories.tsx:95` |
| `mcp.sentry.dev` | 2 | `src/renderer/components/settings/mcp/registries.ts:242`, `src/renderer/components/settings/mcp/registries.ts:245` |
| `mcp.squareup.com` | 1 | `src/renderer/components/settings/mcp/registries.ts:273` |
| `mcp.tools` | 3 | `src/renderer/adapters/CurrentGenerationService.ts:137`, `src/renderer/packages/mobile-work-mode/runtime.ts:107`, `src/renderer/stores/session/tools-builder.ts:447` |
| `mcp.wkinfo.com.cn` | 2 | `src/renderer/components/settings/mcp/CustomServersSection.tsx:93`, `src/renderer/components/settings/mcp/CustomServersSection.tsx:94` |
| `meeting-notes.docx` | 1 | `src/renderer/components/stories/InputSurfacesReal.stories.tsx:125` |
| `memories.json` | 2 | `src/shared/agent-persona/memory-import.test.ts:58`, `src/shared/agent-persona/memory-import.test.ts:78` |
| `memory.md` | 2 | `src/main/agent-persona/local-memory-scanner.test.ts:41`, `src/shared/agent-persona/memory-import.test.ts:79` |
| `memory.svg` | 1 | `src/renderer/components/settings/mcp/registries.ts:489` |
| `memory.tools` | 2 | `src/renderer/packages/mobile-work-mode/memory-context.ts:53`, `src/renderer/packages/mobile-work-mode/runtime.ts:107` |
| `memorytoolset.tools` | 1 | `src/renderer/stores/session/tools-builder.ts:655` |
| `message-image.tsx` | 1 | `scripts/check-mobile-boundaries.mjs:69` |
| `message.aiprovider` | 1 | `packages/chatbox-core/src/session/assistant-avatar.ts:24` |
| `message.content.at` | 1 | `src/shared/providers/definitions/models/openrouter.test.ts:108` |
| `message.contentparts` | 2 | `docs/technical/gemini-tool-call-thought-signatures.md:52`, `docs/technical/gemini-tool-call-thought-signatures.md:57` |
| `message.model` | 1 | `packages/chatbox-core/src/session/message-header.ts:26` |
| `message.tsx` | 2 | `tasks/prd-code-organization-optimization.md:185`, `tasks/prd-code-organization-optimization.md:297` |
| `messageactions.tsx` | 1 | `tasks/prd-code-organization-optimization.md:298` |
| `messageerrtips.tsx` | 1 | `tasks/prd-code-organization-optimization.md:186` |
| `messageerrtipsreal.stories` | 2 | `docs/ui-inventory.md:2878`, `src/renderer/dev/uiInventory.generated.ts:7022` |
| `messageids.at` | 1 | `packages/chatbox-react/src/use-row-token-history.test.tsx:32` |
| `messagelist.tsx` | 2 | `tasks/prd-code-organization-optimization.md:185`, `tasks/prd-code-organization-optimization.md:300` |
| `messageloading.tsx` | 1 | `tasks/prd-code-organization-optimization.md:185` |
| `messagenavigation.tsx` | 1 | `tasks/prd-code-organization-optimization.md:186` |
| `messages.at` | 17 | `packages/chatbox-core/src/application/session/row-context.test.ts:43`, `packages/chatbox-core/src/application/session/session-thread-command.ts:189`, `packages/chatbox-core/src/application/session/ThreadService.safety.test.ts:80`, `packages/chatbox-core/src/application/session/ThreadService.test.ts:206`, `packages/chatbox-core/src/application/token-estimation/TokenEstimationService.test.ts:55`, `packages/chatbox-core/src/generation/GenerationService.test.ts:808`, … |
| `messages.ts` | 3 | `docs/session-module-split-plan.md:220`, `docs/session-module-split-plan.md:222`, `docs/session-module-split-plan.md:333` |
| `messagetoolcallpart.providermetadata` | 1 | `docs/technical/gemini-tool-call-thought-signatures.md:111` |
| `microsofttranslator.com` | 3 | `src/renderer/packages/translation/__tests__/service.test.ts:160`, `src/renderer/packages/translation/__tests__/service.test.ts:278`, `src/renderer/packages/translation/__tests__/service.test.ts:312` |
| `mimo.mi.com` | 3 | `src/shared/providers/definitions/xiaomi-mimo.ts:12`, `src/shared/providers/definitions/xiaomi-mimo.ts:13`, `src/shared/providers/definitions/xiaomi-mimo.ts:14` |
| `mine.pdf` | 1 | `src/main/built-in-browser/controller.test.ts:1088` |
| `mineru.net` | 2 | `src/main/knowledge-base/parsers/mineru-parser.ts:19`, `src/renderer/components/settings/DocumentParserSettings.tsx:106` |
| `minibutton.tsx` | 1 | `tasks/prd-code-organization-optimization.md:237` |
| `mirror.example.com` | 5 | `src/renderer/components/settings/provider/importProviderState.test.ts:10`, `src/renderer/components/settings/provider/importProviderState.test.ts:35`, `src/renderer/components/settings/provider/importProviderState.test.ts:155`, `src/renderer/utils/provider-config.test.ts:105`, `src/renderer/utils/provider-config.test.ts:399` |
| `missing.md` | 1 | `src/main/skills/__tests__/github-fetcher.test.ts:316` |
| `missing.pdf` | 1 | `src/renderer/packages/model-calls/toolsets/code-execution.test.ts:683` |
| `missing.png` | 1 | `src/main/built-in-browser/page-upload.test.ts:89` |
| `missing.txt` | 3 | `src/main/sandbox/persist-artifact.test.ts:259`, `src/renderer/packages/model-calls/toolsets/code-execution.test.ts:481`, `src/shared/context/builder.test.ts:535` |
| `mistral.ai` | 1 | `src/shared/providers/definitions/mistral-ai.ts:20` |
| `mistral.chat` | 2 | `src/shared/models/abstract-ai-sdk-reasoning-metadata.test.ts:558`, `src/shared/models/cache-read-usage.test.ts:144` |
| `mnt` | 2 | `src/renderer/components/message-parts/sandbox-link.test.ts:15`, `src/renderer/components/message-parts/sandbox-link.ts:51` |
| `mobile-proxy.test` | 2 | `src/shared/models/index.test.ts:114`, `src/shared/models/index.test.ts:129` |
| `mock.calls.at` | 5 | `packages/chatbox-core/src/application/session/SessionSearchService.test.ts:292`, `packages/chatbox-core/src/application/session/SessionSearchService.test.ts:326`, `src/renderer/adapters/index.test.ts:92`, `src/renderer/packages/context-management/context-tokens.hook.test.ts:32`, `src/renderer/packages/context-management/context-tokens.hook.test.ts:44` |
| `mockdatabase.run` | 12 | `src/renderer/storage/__tests__/SQLiteImageGenerationStorage.test.ts:105`, `src/renderer/storage/__tests__/SQLiteImageGenerationStorage.test.ts:123`, `src/renderer/storage/__tests__/SQLiteImageGenerationStorage.test.ts:161`, `src/renderer/storage/__tests__/SQLiteSessionMetaStorage.test.ts:43`, `src/renderer/storage/__tests__/SQLiteSessionMetaStorage.test.ts:86`, `src/renderer/storage/__tests__/SQLiteSessionMetaStorage.test.ts:96`, … |
| `mockdatabase.run.mock.calls.at` | 2 | `src/renderer/storage/__tests__/SQLiteImageGenerationStorage.test.ts:80`, `src/renderer/storage/__tests__/SQLiteImageGenerationStorage.test.ts:85` |
| `mocks.cloud` | 18 | `src/renderer/packages/mobile-work-mode/document-parser.test.ts:11`, `src/renderer/packages/mobile-work-mode/document-parser.test.ts:27`, `src/renderer/packages/mobile-work-mode/document-parser.test.ts:38`, `src/renderer/packages/mobile-work-mode/document-parser.test.ts:49`, `src/renderer/packages/mobile-work-mode/document-parser.test.ts:61`, `src/renderer/packages/mobile-work-mode/document-parser.test.ts:63`, … |
| `mocks.logger.info` | 3 | `src/main/mcp/ipc-stdio-transport.test.ts:58`, `src/main/mcp/ipc-stdio-transport.test.ts:75`, `src/main/mcp/ipc-stdio-transport.test.ts:76` |
| `mocks.subscribe.mock.calls.at` | 1 | `src/renderer/packages/image-points-billing.test.tsx:305` |
| `mocks.worker.mock.calls.at` | 2 | `src/renderer/packages/token-estimation/__tests__/useTokenEstimation.test.ts:204`, `src/renderer/packages/token-estimation/__tests__/useTokenEstimation.test.ts:351` |
| `mockstorage.setitem.mock.calls.at` | 1 | `src/renderer/stores/settingsStore.persist.test.ts:137` |
| `model-message-converter.ts` | 1 | `src/shared/models/provider-part-metadata.ts:28` |
| `model.apistyle` | 3 | `docs/technical/reasoning-control.md:195`, `src/shared/providers/api-style.ts:11`, `src/shared/providers/index.ts:110` |
| `model.example` | 2 | `src/main/built-in-browser/session-pages.test.ts:110`, `src/main/built-in-browser/session-pages.test.ts:118` |
| `modelcontextprotocol.io` | 2 | `docs/product/tools-and-integrations.md:36`, `docs/technical/tools-and-integrations.md:27` |
| `modeldependencies.storage.getimage` | 1 | `src/shared/services/model-message-converter.ts:27` |
| `modelinfo.contextwindow` | 2 | `tasks/prd-compaction-ux-improvement.md:206`, `tasks/prd-compaction-ux-improvement.md:365` |
| `modelprovidertype.openai` | 1 | `docs/technical/subscription-oauth-research.md:109` |
| `models.com` | 2 | `src/renderer/utils/provider-config.test.ts:285`, `src/renderer/utils/provider-config.test.ts:313` |
| `models.dev` | 66 | `docs/technical/ai-providers.md:54`, `docs/technical/ai-providers.md:93`, `docs/technical/ai-providers.md:105`, `docs/technical/ai-providers.md:106`, `docs/technical/ai-providers.md:119`, `docs/technical/ai-providers.md:121`, … |
| `modern.example.com` | 2 | `src/renderer/packages/mcp/controller.test.ts:359`, `src/renderer/packages/mcp/controller.test.ts:491` |
| `module.exports` | 2 | `scripts/check-shared-boundaries.mjs:876`, `scripts/check-shared-boundaries.mjs:883` |
| `module.exports.services` | 1 | `scripts/check-shared-boundaries.test.mjs:428` |
| `module.require` | 1 | `scripts/check-shared-boundaries.mjs:336` |
| `monday.com` | 1 | `src/renderer/components/settings/mcp/registries.ts:603` |
| `monday.png` | 1 | `src/renderer/components/settings/mcp/registries.ts:604` |
| `movie.mp4` | 1 | `src/shared/file-extensions.test.ts:198` |
| `multiline.pdf` | 1 | `src/main/file-parser.test.ts:151` |
| `mxapi.eastmoney.com` | 1 | `src/renderer/components/settings/mcp/CustomServersSection.tsx:104` |
| `my-custom-api.com` | 1 | `test/cases/provider-config-import-manual-test.md:298` |
| `my-proxy.com` | 11 | `src/shared/utils/llm_utils.test.ts:23`, `src/shared/utils/llm_utils.test.ts:28`, `src/shared/utils/llm_utils.test.ts:33`, `src/shared/utils/llm_utils.test.ts:49`, `src/shared/utils/llm_utils.test.ts:51`, `src/shared/utils/llm_utils.test.ts:74`, … |
| `my-resource.openai.azure.com` | 3 | `src/shared/utils/llm_utils.test.ts:123`, `src/shared/utils/llm_utils.test.ts:127`, `src/shared/utils/llm_utils.test.ts:128` |
| `my.proxy.com` | 1 | `src/shared/utils/llm_utils.ts:39` |
| `named.example` | 1 | `src/main/built-in-browser/session-pages.test.ts:112` |
| `naming.ts` | 1 | `docs/session-module-split-plan.md:282` |
| `native-report.ts` | 1 | `docs/telemetry-removal.md:19` |
| `native.example` | 6 | `src/renderer/packages/mcp/controller.test.ts:1082`, `src/renderer/packages/mcp/controller.test.ts:1127`, `src/renderer/packages/mcp/controller.test.ts:1135`, `src/renderer/packages/mcp/controller.test.ts:1154`, `src/renderer/packages/mcp/controller.test.ts:1170`, `src/renderer/packages/mcp/controller.test.ts:1188` |
| `native.run` | 3 | `src/renderer/platform/storages.initialize.test.ts:46`, `src/renderer/platform/storages.initialize.test.ts:55`, `src/renderer/platform/storages.initialize.test.ts:131` |
| `navigator.online` | 1 | `src/renderer/react-bindings/renderer-query-lifecycle.ts:29` |
| `navigator.vibrate` | 1 | `src/renderer/utils/long-press-haptic.ts:4` |
| `net.fetch` | 2 | `docs/technical/provider-networking.md:15`, `docs/technical/provider-networking.md:62` |
| `new-site.vibedrop.site` | 3 | `src/renderer/modals/VibedropPublish.test.tsx:163`, `src/renderer/modals/VibedropPublish.test.tsx:279`, `src/renderer/modals/VibedropPublish.test.tsx:316` |
| `new.docx` | 1 | `src/shared/file-extensions.test.ts:99` |
| `new.example` | 1 | `src/main/built-in-browser/controller.test.ts:244` |
| `new.txt` | 1 | `src/shared/context/builder.test.ts:444` |
| `newsession.messages.at` | 3 | `src/renderer/stores/session-actions.test.ts:847`, `src/renderer/stores/session-actions.test.ts:848`, `src/renderer/stores/session-actions.test.ts:849` |
| `newsessionstateatom.knowledgebase` | 1 | `docs/new-session-mechanism.md:40` |
| `newtools.tools` | 1 | `src/renderer/stores/session/__tests__/tools-builder.test.ts:537` |
| `next.example` | 2 | `src/main/built-in-browser/session-pages.test.ts:120`, `src/main/built-in-browser/session-pages.test.ts:128` |
| `next.png` | 2 | `src/renderer/packages/model-calls/toolsets/view-image.test.ts:558`, `src/renderer/packages/model-calls/toolsets/view-image.test.ts:604` |
| `next.preprocessedfiles.at` | 1 | `src/renderer/components/InputBox/preprocessState.test.ts:98` |
| `next.rows.messages.at` | 1 | `src/renderer/storage/__tests__/SQLiteSessionRowStorage.staging.test.ts:423` |
| `nextgeneration.tools` | 2 | `src/renderer/stores/session/__tests__/tools-builder.test.ts:439`, `src/renderer/stores/session/__tests__/tools-builder.test.ts:440` |
| `no-license.pdf` | 1 | `src/renderer/stores/sessionHelpers.test.ts:356` |
| `no-parser.pdf` | 1 | `src/renderer/stores/sessionHelpers.test.ts:1088` |
| `no-text.pdf` | 1 | `src/main/file-parser.test.ts:190` |
| `node.js` | 1 | `src/renderer/packages/model-calls/toolsets/code-execution.test.ts:59` |
| `nodejs.org` | 3 | `.gitignore:9`, `.gitignore:32`, `README.md:104` |
| `note.txt` | 3 | `src/renderer/packages/model-calls/toolsets/code-execution.test.ts:322`, `src/renderer/packages/model-calls/toolsets/code-execution.test.ts:324`, `src/renderer/stores/session/agent-harness.test.ts:441` |
| `notes.docx` | 1 | `src/renderer/components/stories/InputSurfacesReal.stories.tsx:268` |
| `notes.md` | 24 | `packages/chatbox-core/src/testing/fixtures/published-backups/v1-released-empty-settings.json:32`, `packages/chatbox-core/src/testing/fixtures/published-backups/v1-released.json:32`, `packages/chatbox-core/src/testing/fixtures/published-backups/v2-released-missing-settings/manifest.json:1`, `packages/chatbox-core/src/testing/fixtures/published-backups/v2-released-missing-settings/sessions/released-v1235-session/session.json:1`, `packages/chatbox-core/src/testing/fixtures/published-backups/v2-released/manifest.json:1`, `packages/chatbox-core/src/testing/fixtures/published-backups/v2-released/sessions/released-v1235-session/session.json:1`, … |
| `notes.pdf` | 1 | `test/integration/downgrade-v1-23/legacy-session-downgrade.test.ts:167` |
| `notes.txt` | 30 | `packages/chatbox-core/src/application/attachments/AttachmentService.test.ts:114`, `packages/chatbox-core/src/application/context/CompactionService.test.ts:620`, `packages/chatbox-core/src/application/context/CompactionService.test.ts:665`, `packages/chatbox-core/src/application/session/message-derived-data.test.ts:31`, `packages/chatbox-core/src/application/session/message-derived-data.test.ts:51`, `packages/chatbox-core/src/application/session/session-derived-writes.test.ts:18`, … |
| `notificationmarkdown.tsx` | 1 | `scripts/check-privacy.test.mjs:53` |
| `novel.epub` | 1 | `src/shared/file-extensions.test.ts:175` |
| `nsis.include` | 1 | `docs/assets-icons-inventory.md:14` |
| `object.assign` | 2 | `scripts/check-shared-boundaries.mjs:780`, `scripts/check-shared-boundaries.mjs:954` |
| `object.defineproperty` | 1 | `scripts/check-shared-boundaries.mjs:960` |
| `ocr.result` | 3 | `src/renderer/stores/sessionHelpers.test.ts:637`, `src/renderer/stores/sessionHelpers.test.ts:700`, `src/shared/services/deepseek-ocr.test.ts:20` |
| `old.doc` | 1 | `src/shared/file-extensions.test.ts:93` |
| `old.txt` | 4 | `packages/chatbox-core/src/backup-export/v1.test.ts:246`, `src/main/command-output-capture.test.ts:120`, `src/shared/context/builder.test.ts:443`, `test/integration/session-attachment-facts.test.ts:35` |
| `older.txt` | 1 | `src/renderer/packages/model-calls/toolsets/file.test.ts:169` |
| `oldtools.tools` | 2 | `src/renderer/stores/session/__tests__/tools-builder.test.ts:534`, `src/renderer/stores/session/__tests__/tools-builder.test.ts:541` |
| `ollama` | 11 | `src/shared/models/utils/ollama-reasoning-fetch.test.ts:44`, `src/shared/models/utils/ollama-reasoning-fetch.test.ts:63`, `src/shared/models/utils/ollama-reasoning-fetch.test.ts:65`, `src/shared/models/utils/ollama-reasoning-fetch.test.ts:80`, `src/shared/models/utils/ollama-reasoning-fetch.test.ts:82`, `src/shared/models/utils/ollama-reasoning-fetch.test.ts:93`, … |
| `ollama-setting-util.ts` | 1 | `tasks/prd-provider-system-refactor.md:437` |
| `one.example.test` | 2 | `packages/chatbox-core/src/backup-import/fixtures/pre-v10-providers.json:11`, `packages/chatbox-core/src/backup-import/import.test.ts:384` |
| `one.test` | 8 | `src/shared/services/native-web-search.test.ts:149`, `src/shared/services/native-web-search.test.ts:157`, `src/shared/services/native-web-search.test.ts:165`, `src/shared/services/native-web-search.test.ts:178`, `src/shared/services/native-web-search.test.ts:191`, `src/shared/services/native-web-search.test.ts:201`, … |
| `one.txt` | 1 | `packages/chatbox-core/src/io/zip.test.ts:314` |
| `open.bigmodel.cn` | 9 | `src/shared/models/index.test.ts:206`, `src/shared/providers/definitions/chatglm.test.ts:63`, `src/shared/providers/definitions/chatglm.test.ts:78`, `src/shared/providers/definitions/chatglm.ts:22`, `src/shared/providers/definitions/cn-openai-compatible-providers.test.ts:36`, `src/shared/providers/definitions/models/chatglm.ts:11`, … |
| `open.bochaai.com` | 1 | `src/renderer/routes/settings/web-search.tsx:151` |
| `openai-responses-setting-util.ts` | 1 | `tasks/prd-provider-system-refactor.md:448` |
| `openai-setting-util.ts` | 1 | `tasks/prd-provider-system-refactor.md:369` |
| `openai.azure.com` | 9 | `docs/ui-inventory.md:379`, `src/renderer/dev/uiInventory.generated.ts:11386`, `src/renderer/routes/settings/provider/$providerId.tsx:851`, `src/shared/providers/definitions/azure.ts:14`, `src/shared/providers/definitions/models/azure.ts:20`, `src/shared/utils/llm_utils.test.ts:143`, … |
| `openai.com` | 7 | `doc/FAQ-CN.md:41`, `doc/FAQ.md:41`, `src/shared/providers/definitions/openai-responses.ts:27`, `src/shared/providers/definitions/openai.ts:34`, `tasks/prd-provider-system-refactor.md:165`, `team-sharing/README-CN.md:13`, … |
| `openai.responses` | 7 | `src/shared/models/abstract-ai-sdk-reasoning-metadata.test.ts:233`, `src/shared/models/abstract-ai-sdk-reasoning-metadata.test.ts:286`, `src/shared/models/abstract-ai-sdk-reasoning-metadata.test.ts:312`, `src/shared/models/abstract-ai-sdk-reasoning-metadata.test.ts:443`, `src/shared/models/abstract-ai-sdk-reasoning-metadata.test.ts:470`, `src/shared/models/abstract-ai-sdk-reasoning-metadata.test.ts:499`, … |
| `openai.test` | 2 | `src/shared/migration/legacy-provider-settings.test.ts:9`, `src/shared/migration/legacy-provider-settings.test.ts:16` |
| `openaicompatible.reasoning` | 1 | `src/shared/utils/reasoning-control.ts:321` |
| `openapi-mcp.example.com` | 2 | `src/renderer/components/settings/mcp/utils.test.ts:113`, `src/renderer/components/settings/mcp/utils.test.ts:120` |
| `opencode.ai` | 22 | `docs/technical/ai-providers.md:314`, `docs/technical/ai-providers.md:315`, `docs/technical/subscription-oauth-research.md:37`, `docs/technical/subscription-oauth-research.md:44`, `docs/technical/subscription-oauth-research.md:47`, `docs/technical/subscription-oauth-research.md:49`, … |
| `opencollective.com` | 1 | `release/app/package-lock.json:391` |
| `openrouter.ai` | 22 | `src/shared/providers/definitions/models/custom-openai-responses.ts:72`, `src/shared/providers/definitions/models/custom-openai.ts:73`, `src/shared/providers/definitions/models/openai-chat-sse-providers.test.ts:147`, `src/shared/providers/definitions/models/openai-compatible-image.test.ts:244`, `src/shared/providers/definitions/models/openai-compatible-image.ts:15`, `src/shared/providers/definitions/models/openai-responses.ts:83`, … |
| `openrouter.chat` | 1 | `src/shared/models/cache-read-usage.test.ts:143` |
| `operations.run` | 14 | `packages/chatbox-core/src/utils/exclusive-operation.test.ts:22`, `packages/chatbox-core/src/utils/exclusive-operation.test.ts:37`, `packages/chatbox-core/src/utils/exclusive-operation.test.ts:38`, `packages/chatbox-core/src/utils/exclusive-operation.test.ts:44`, `packages/chatbox-core/src/utils/exclusive-operation.test.ts:57`, `packages/chatbox-core/src/utils/exclusive-operation.test.ts:82`, … |
| `options.provider` | 1 | `src/renderer/packages/translation/service.ts:407` |
| `options.storage` | 1 | `scripts/check-shared-boundaries.mjs:707` |
| `options.tools` | 12 | `packages/chatbox-core/src/generation/GenerationService.test.ts:204`, `packages/chatbox-core/src/generation/GenerationService.test.ts:205`, `packages/chatbox-core/src/generation/GenerationService.test.ts:904`, `packages/chatbox-core/src/generation/request-overhead.ts:33`, `packages/chatbox-core/src/headless/generation-host.ts:106`, `packages/chatbox-core/src/headless/generation-host.ts:114`, … |
| `order.placed` | 2 | `test/cases/file-conversation/sample.md:166`, `test/cases/file-conversation/sample.md:174` |
| `order.shipped` | 1 | `test/cases/file-conversation/sample.md:167` |
| `original.dev` | 1 | `src/main/sandbox/attachment-seed-store.ts:60` |
| `orphan.example` | 2 | `src/renderer/setup/storage_clear.test.ts:204`, `src/renderer/setup/storage_clear.test.ts:227` |
| `other.csv` | 1 | `src/main/built-in-browser/controller.test.ts:1178` |
| `other.example` | 7 | `src/main/built-in-browser/controller.test.ts:271`, `src/main/built-in-browser/controller.test.ts:275`, `src/main/built-in-browser/controller.test.ts:461`, `src/main/built-in-browser/controller.test.ts:704`, `src/main/built-in-browser/script-run.test.ts:22`, `src/renderer/packages/mcp/platform.test.ts:46`, … |
| `other.txt` | 2 | `packages/chatbox-core/src/application/session/message-derived-data.test.ts:40`, `src/shared/mobile-work/filesystem-tools.test.ts:9` |
| `other.xml` | 1 | `src/shared/mobile-work/worker/office-text.test.ts:40` |
| `out.csv` | 3 | `src/renderer/components/message-parts/sandbox-link.test.ts:15`, `src/renderer/components/message-parts/sandbox-link.test.ts:16`, `src/renderer/components/message-parts/sandbox-link.test.ts:18` |
| `out.json` | 3 | `src/renderer/components/message-parts/sandbox-link.test.ts:29`, `src/renderer/components/message-parts/sandbox-link.test.ts:30`, `src/renderer/packages/model-calls/toolsets/sandbox-paths.test.ts:13` |
| `out.png` | 1 | `src/renderer/packages/model-calls/toolsets/view-image.test.ts:131` |
| `out.txt` | 8 | `src/main/sandbox/manager.test.ts:555`, `src/main/sandbox/manager.test.ts:557`, `src/main/sandbox/manager.test.ts:562`, `src/main/sandbox/manager.test.ts:618`, `src/main/sandbox/manager.test.ts:625`, `src/main/sandbox/manager.test.ts:756`, … |
| `out.xlsx` | 1 | `src/shared/mobile-work/worker/runtime.test.ts:142` |
| `outline.odt` | 1 | `src/shared/file-extensions.test.ts:134` |
| `output.at` | 3 | `src/shared/services/model-message-converter.test.ts:1246`, `src/shared/services/model-message-converter.test.ts:1269`, `src/shared/services/model-message-converter.test.ts:1290` |
| `output.html` | 4 | `src/main/sandbox/copy-blob.test.ts:102`, `src/main/sandbox/copy-blob.test.ts:104`, `src/main/sandbox/copy-blob.test.ts:105`, `src/main/sandbox/copy-blob.test.ts:107` |
| `output.txt` | 11 | `src/main/command-output-capture.test.ts:31`, `src/main/command-output-capture.test.ts:51`, `src/main/command-output-capture.test.ts:77`, `src/main/command-output-capture.test.ts:91`, `src/main/command-output-capture.test.ts:105`, `src/renderer/packages/mobile-work-mode/CapacitorWorkspace.test.ts:62`, … |
| `outside-plan.md` | 1 | `scripts/check-docs.test.mjs:313` |
| `outside.bin` | 1 | `src/main/sandbox/read-file-base64.test.ts:57` |
| `outside.txt` | 1 | `src/main/sandbox/manager.test.ts:580` |
| `overlay.tsx` | 1 | `tasks/prd-code-organization-optimization.md:213` |
| `owner.run` | 3 | `packages/chatbox-core/src/application/session/SessionWriteCoordinator.test.ts:32`, `packages/chatbox-core/src/application/session/SessionWriteCoordinator.test.ts:33`, `packages/chatbox-core/src/application/session/SessionWriteCoordinator.test.ts:73` |
| `package-lock.json` | 3 | `.erb/scripts/ensure-app-deps.cjs:167`, `docs/technical/build-and-deployment.md:46`, `scripts/ensure-app-deps.test.mjs:133` |
| `package.json` | 18 | `.claude/skills/cherry-pick-pro/SKILL.md:67`, `.claude/skills/cherry-pick-pro/SKILL.md:118`, `.erb/configs/webpack.paths.ts:13`, `.erb/scripts/ensure-app-deps.cjs:144`, `.erb/scripts/runtime-deps.cjs:20`, `.erb/scripts/runtime-deps.cjs:41`, … |
| `paddle.png` | 1 | `src/renderer/components/settings/mcp/registries.ts:215` |
| `page.at` | 3 | `packages/chatbox-core/src/application/session/session-compaction-command.ts:30`, `packages/chatbox-core/src/application/session/session-generation-segment-command.ts:56`, `packages/chatbox-core/src/persistence/session-row-relations-sql.ts:176` |
| `page.capturescreenshot` | 3 | `docs/electron-cdp-automation.md:28`, `docs/electron-cdp-automation.md:265`, `docs/electron-cdp-automation.md:270` |
| `page.disable` | 1 | `src/main/built-in-browser/page-upload.ts:221` |
| `page.enable` | 6 | `docs/electron-cdp-automation.md:77`, `docs/electron-cdp-automation.md:286`, `src/main/built-in-browser/page-debugger.test.ts:29`, `src/main/built-in-browser/page-debugger.test.ts:46`, `src/main/built-in-browser/page-debugger.test.ts:52`, `src/main/built-in-browser/page-upload.ts:222` |
| `page.filechooseropened` | 1 | `src/main/built-in-browser/page-upload.ts:226` |
| `page.getlayoutmetrics` | 1 | `docs/electron-cdp-automation.md:251` |
| `page.messages.at` | 4 | `packages/chatbox-react/src/query/session-transcript-window.ts:843`, `packages/chatbox-react/src/query/session-transcript-window.ts:953`, `packages/chatbox-react/src/query/session-transcript-window.ts:1083`, `packages/chatbox-react/src/query/session-transcript-window.ts:1292` |
| `page.png` | 1 | `packages/chatbox-core/src/generation/stream-chunk-processor.test.ts:1175` |
| `page.reload` | 3 | `docs/electron-cdp-automation.md:135`, `docs/electron-cdp-automation.md:274`, `docs/electron-cdp-automation.md:277` |
| `page.rows.at` | 2 | `packages/chatbox-core/src/application/session/RowBackedSessionRepository.ts:318`, `packages/chatbox-core/src/application/session/RowBackedSessionRepository.ts:1051` |
| `page.run` | 1 | `src/renderer/packages/model-calls/toolsets/built-in-browser.ts:294` |
| `page.setinterceptfilechooserdialog` | 9 | `src/main/built-in-browser/page-upload.test.ts:162`, `src/main/built-in-browser/page-upload.test.ts:265`, `src/main/built-in-browser/page-upload.test.ts:268`, `src/main/built-in-browser/page-upload.test.ts:368`, `src/main/built-in-browser/page-upload.test.ts:378`, `src/main/built-in-browser/page-upload.test.ts:386`, … |
| `page.startscreencast` | 1 | `docs/electron-cdp-automation.md:246` |
| `page.tsx` | 1 | `tasks/prd-code-organization-optimization.md:211` |
| `pages.at` | 11 | `packages/chatbox-react/src/image-generation-hooks.test.ts:159`, `packages/chatbox-react/src/image-generation-hooks.test.ts:164`, `packages/chatbox-react/src/image-generation-hooks.test.ts:166`, `packages/chatbox-react/src/query/session-transcript-window.test.ts:675`, `packages/chatbox-react/src/query/session-transcript-window.test.ts:676`, `packages/chatbox-react/src/query/session-transcript-window.test.ts:809`, … |
| `paper.docx` | 1 | `src/renderer/platform/web_platform_utils.test.ts:44` |
| `paper.pdf` | 1 | `src/renderer/platform/web_platform_utils.test.ts:34` |
| `paper.typ` | 2 | `src/shared/file-extensions.test.ts:110`, `src/shared/file-extensions.test.ts:176` |
| `params.at` | 1 | `packages/chatbox-core/src/persistence/session-row-sql.test.ts:733` |
| `params.tools` | 2 | `src/shared/models/openai-responses-tool-strict.ts:18`, `src/shared/models/openai-responses-tool-strict.ts:21` |
| `parceljs.org` | 1 | `.gitignore:65` |
| `parse-link-consistency.test.ts` | 1 | `docs/technical/tools-and-integrations.md:88` |
| `parselinktool.execute` | 1 | `src/renderer/packages/web-search/chatbox-search.ts:10` |
| `parts.at` | 2 | `src/main/session-attachment-rag/chunking.ts:55`, `src/shared/work-timeline.ts:134` |
| `passwordtextfield.tsx` | 1 | `tasks/prd-code-organization-optimization.md:239` |
| `path.at` | 1 | `packages/chatbox-core/src/session/thread-links.ts:138` |
| `pathstat.dev` | 1 | `src/main/workspace-instructions.ts:29` |
| `pausedmessageids.at` | 1 | `src/renderer/storage/__tests__/SessionRowStorage.local-mutation.test.ts:338` |
| `payload.at` | 2 | `packages/chatbox-core/src/persistence/session-row-sql-read-budget.test.ts:310`, `packages/chatbox-core/src/persistence/session-row-sql-read-budget.test.ts:330` |
| `payload.bin` | 3 | `packages/chatbox-core/src/io/zip-range-read.test.ts:18`, `packages/chatbox-core/src/io/zip-range-read.test.ts:90`, `packages/chatbox-core/src/io/zip.test.ts:87` |
| `payment.completed` | 1 | `test/cases/file-conversation/sample.md:168` |
| `paypal.me` | 2 | `release/app/package-lock.json:326`, `release/app/package-lock.json:368` |
| `photo.jpg` | 2 | `src/renderer/packages/mobile-work-mode/CapacitorWorkspace.ts:153`, `src/shared/tools/view-image.test.ts:46` |
| `photo.png` | 9 | `src/renderer/packages/mobile-work-mode/CapacitorWorkspace.ts:162`, `src/renderer/packages/model-calls/toolsets/view-image.test.ts:767`, `src/renderer/packages/model-calls/toolsets/view-image.test.ts:770`, `src/renderer/packages/model-calls/toolsets/view-image.test.ts:778`, `src/renderer/packages/model-calls/toolsets/view-image.test.ts:789`, `src/renderer/packages/model-calls/toolsets/view-image.test.ts:814`, … |
| `php-sdk.example.com` | 1 | `src/renderer/packages/mcp/controller.test.ts:252` |
| `pic` | 2 | `packages/chatbox-core/src/session/assistant-avatar.test.ts:41`, `packages/chatbox-core/src/session/assistant-avatar.test.ts:45` |
| `plain.txt` | 1 | `src/shared/session-attachment-rag/ownership.test.ts:69` |
| `platform.claude.com` | 1 | `src/shared/models/anthropic-cache.ts:37` |
| `platform.minimax.io` | 2 | `src/main/oauth/providers/minimax.test.ts:123`, `src/main/oauth/providers/minimax.test.ts:165` |
| `platform.openai.com` | 3 | `src/shared/providers/definitions/openai-responses.ts:28`, `src/shared/providers/definitions/openai-responses.ts:33`, `src/shared/providers/definitions/openai.ts:38` |
| `plausible.invalid` | 1 | `src/renderer/analytics/plausible.ts:115` |
| `plausible.midway.run` | 1 | `docs/telemetry-removal.md:8` |
| `play.google.com` | 1 | `doc/README-CN.md:63` |
| `playwright.dev` | 1 | `src/renderer/components/settings/mcp/registries.ts:351` |
| `plot.py` | 5 | `src/renderer/components/Markdown.test.tsx:474`, `src/renderer/components/Markdown.test.tsx:476`, `src/renderer/components/Markdown.test.tsx:478`, `src/renderer/packages/model-calls/toolsets/sandbox-paths.test.ts:71`, `src/renderer/packages/model-calls/toolsets/sandbox-paths.test.ts:88` |
| `pnpm-lock.yaml` | 5 | `.claude/skills/cherry-pick-pro/SKILL.md:74`, `.claude/skills/cherry-pick-pro/SKILL.md:84`, `scripts/check-privacy.test.mjs:23`, `scripts/ensure-desktop-automation-build.mjs:25`, `scripts/ensure-desktop-automation-build.test.mjs:21` |
| `pnpm-workspace.yaml` | 1 | `docs/technical/build-and-deployment.md:44` |
| `polar.png` | 1 | `src/renderer/components/settings/mcp/registries.ts:409` |
| `popoverconfirm.tsx` | 1 | `tasks/prd-code-organization-optimization.md:238` |
| `portal.qwen.ai` | 3 | `src/shared/models/index.test.ts:188`, `src/shared/providers/definitions/models/openai.list-models.test.ts:48`, `src/shared/providers/definitions/qwen-portal.ts:6` |
| `postcss.config.js` | 2 | `scripts/ensure-desktop-automation-build.mjs:27`, `scripts/ensure-desktop-automation-build.test.mjs:22` |
| `powershell.exe` | 8 | `docs/technical/windows-sandbox.md:94`, `src/main/sandbox/manager.windows.test.ts:153`, `src/main/skills/user-exec-runner.windows.test.ts:262`, `src/main/windows-powershell.ts:73`, `src/main/windows-powershell.ts:110`, `src/main/windows-powershell.ts:147`, … |
| `preload.js` | 1 | `.erb/configs/webpack.config.preload.dev.ts:26` |
| `preload.ts` | 2 | `.erb/configs/webpack.config.main.prod.ts:26`, `.erb/configs/webpack.config.preload.dev.ts:22` |
| `prepared.chatoptions.tools` | 2 | `src/renderer/stores/session/agent-harness.test.ts:386`, `src/renderer/stores/session/agent-harness.test.ts:533` |
| `prepared.coremessages.at` | 3 | `src/renderer/stores/session/agent-harness.test.ts:676`, `src/renderer/stores/session/agent-harness.test.ts:976`, `src/renderer/stores/session/agent-harness.test.ts:1421` |
| `prepared.promptmessages.at` | 1 | `packages/chatbox-core/src/generation/GenerationService.test.ts:3229` |
| `prepared.promptmsgs.at` | 1 | `src/renderer/stores/session/agent-harness.test.ts:369` |
| `prepared.tools` | 38 | `packages/chatbox-core/src/application/memory/paused-memory-tools.ts:35`, `packages/chatbox-core/src/generation/GenerationService.ts:840`, `packages/chatbox-core/src/generation/GenerationService.ts:858`, `packages/chatbox-core/src/generation/GenerationService.ts:937`, `packages/chatbox-core/src/generation/GenerationService.ts:939`, `packages/chatbox-core/src/generation/GenerationService.ts:940`, … |
| `preparestep.activetools` | 1 | `docs/technical/mobile-work-mode.md:35` |
| `pricing-strategy.pdf` | 1 | `src/renderer/components/stories/KnowledgeBaseReal.stories.tsx:82` |
| `primary.main` | 1 | `src/renderer/pages/ClientNotificationWindow.tsx:352` |
| `print-tree.cjs` | 1 | `scripts/electron-builder-collector.test.mjs:54` |
| `private.md` | 1 | `src/main/session-attachment-rag/db.test.ts:42` |
| `private.txt` | 3 | `packages/chatbox-core/src/application/context/compaction-summary.test.ts:27`, `src/main/sandbox/persist-artifact.test.ts:212`, `src/main/sandbox/persist-artifact.test.ts:223` |
| `probe-401.example.com` | 1 | `src/renderer/packages/mcp/controller.test.ts:716` |
| `probe-500.example.com` | 1 | `src/renderer/packages/mcp/controller.test.ts:655` |
| `process.env` | 3 | `electron.vite.config.ts:108`, `patches/app-builder-lib@26.8.1.patch:15`, `src/main/qa-runtime.ts:6` |
| `process.platform` | 1 | `docs/technical/windows-sandbox.md:26` |
| `process.resourcespath` | 1 | `docs/assets-icons-inventory.md:13` |
| `process.type` | 6 | `.erb/configs/webpack.config.main.prod.ts:67`, `.erb/configs/webpack.config.renderer.prod.ts:161`, `.storybook/main.ts:41`, `electron.vite.config.ts:176`, `electron.vite.config.ts:304`, `vite.config.web.ts:47` |
| `progress.at` | 1 | `src/renderer/stores/sessionHelpers.test.ts:1144` |
| `progress.mock.calls.at` | 2 | `packages/chatbox-core/src/application/session/SessionSearchService.test.ts:143`, `packages/chatbox-core/src/application/token-estimation/TokenEstimationService.test.ts:151` |
| `promise.js` | 1 | `.erb/scripts/patch-libsql.cjs:109` |
| `promptmsgs.at` | 1 | `src/renderer/stores/session/agent-harness.ts:481` |
| `provider` | 4 | `src/main/deeplinks.ts:21`, `src/renderer/platform/mobile_platform.ts:51`, `test/cases/provider-config-import-manual-test.md:186`, `test/cases/provider-config-import-manual-test.md:333` |
| `provider-mapping.ts` | 1 | `docs/technical/ai-providers.md:119` |
| `provider.example` | 24 | `src/main/desktop-direct-request.test.ts:33`, `src/main/desktop-direct-request.test.ts:39`, `src/main/desktop-direct-request.test.ts:74`, `src/main/desktop-direct-request.test.ts:117`, `src/main/main-fetch.test.ts:84`, `src/main/main-fetch.test.ts:86`, … |
| `provider.test` | 19 | `src/renderer/utils/provider-config.test.ts:15`, `src/shared/models/abstract-ai-sdk-steps.test.ts:106`, `src/shared/providers/definitions/models/gemini-image-edit.test.ts:21`, `src/shared/providers/definitions/models/gemini-image-edit.test.ts:22`, `src/shared/providers/definitions/models/image-edit-api.test.ts:24`, `src/shared/providers/definitions/models/image-edit-api.test.ts:48`, … |
| `provider.tools` | 1 | `src/shared/providers/definitions/models/openai-responses-image.ts:42` |
| `proxy.chatbox.run` | 2 | `team-sharing/README-CN.md:67`, `team-sharing/README.md:65` |
| `proxy.ensure` | 1 | `src/main/proxy.test.ts:14` |
| `proxy.example.com` | 1 | `src/renderer/components/settings/proxy-address.test.ts:8` |
| `proxy.local` | 3 | `src/renderer/components/settings/proxy-address.test.ts:7`, `src/renderer/components/settings/proxy-address.test.ts:10`, `src/renderer/components/settings/proxy-address.test.ts:27` |
| `proxy.test` | 5 | `src/shared/migration/legacy-provider-settings.test.ts:31`, `src/shared/migration/legacy-provider-settings.test.ts:37`, `src/shared/providers/definitions/models/openai-compatible-image.test.ts:124`, `src/shared/providers/definitions/models/openai-compatible-image.test.ts:162`, `src/shared/providers/definitions/models/openai-compatible-image.test.ts:197` |
| `public.app` | 1 | `electron-builder.yml:66` |
| `publish.sh` | 1 | `.gitignore:95` |
| `purl.org` | 1 | `src/main/file-parser.test.ts:83` |
| `pwsh.exe` | 8 | `docs/technical/windows-sandbox.md:93`, `src/main/sandbox/manager.test.ts:250`, `src/main/windows-powershell.ts:73`, `src/main/windows-powershell.ts:103`, `src/main/windows-powershell.ts:122`, `src/main/windows-powershell.ts:133`, … |
| `pydantic.png` | 2 | `src/renderer/components/settings/mcp/registries.ts:378`, `src/renderer/components/settings/mcp/registries.ts:398` |
| `q3-deck.pptx` | 1 | `src/renderer/components/stories/InputSurfacesReal.stories.tsx:192` |
| `querit.ai` | 2 | `src/renderer/i18n/changelogs/changelog_en.ts:133`, `src/renderer/i18n/changelogs/changelog_zh_Hans.ts:133` |
| `querit.ts` | 1 | `docs/technical/tools-and-integrations.md:78` |
| `query.sql` | 1 | `src/shared/file-extensions.test.ts:147` |
| `qwenlm.github.io` | 2 | `src/shared/providers/definitions/qwen-portal.ts:16`, `src/shared/providers/definitions/qwen.ts:28` |
| `raw.githubusercontent.com` | 4 | `src/main/skills/__tests__/github-fetcher.test.ts:43`, `src/main/skills/__tests__/github-fetcher.test.ts:308`, `src/main/skills/github-fetcher.ts:132`, `src/main/skills/github-fetcher.ts:314` |
| `react-hotkeys-hook.vercel.app` | 1 | `src/main/main.ts:287` |
| `readme-cn.md` | 2 | `doc/README-CN.md:3`, `scripts/check-docs.test.mjs:38` |
| `readme.md` | 11 | `scripts/check-docs.mjs:273`, `scripts/check-docs.mjs:279`, `src/main/skills/__tests__/discovery.test.ts:85`, `src/main/skills/__tests__/discovery.test.ts:308`, `src/main/skills/__tests__/github-fetcher.test.ts:63`, `src/main/skills/__tests__/github-fetcher.test.ts:91`, … |
| `readme.txt` | 1 | `src/renderer/stores/sessionHelpers.test.ts:319` |
| `real-lines.pdf` | 1 | `src/main/file-parser.test.ts:179` |
| `reasoning-control.test.ts` | 1 | `docs/technical/reasoning-control.md:207` |
| `reasoning-control.ts` | 2 | `docs/technical/reasoning-control.md:72`, `docs/technical/reasoning-control.md:204` |
| `reasoning-request-options.test.ts` | 1 | `docs/technical/reasoning-control.md:207` |
| `reasoning.effort` | 1 | `src/shared/utils/reasoning-control.ts:875` |
| `reasoning.text` | 1 | `src/shared/providers/definitions/models/anthropic-cache-tool-loop.test.ts:307` |
| `reasoningcontentreal.stories` | 2 | `docs/ui-inventory.md:2917`, `src/renderer/dev/uiInventory.generated.ts:7482` |
| `recent.txt` | 1 | `src/main/command-output-capture.test.ts:121` |
| `records.at` | 1 | `packages/chatbox-core/src/persistence/session-row-relations-sql.ts:210` |
| `recovery.md` | 1 | `src/main/session-attachment-rag/file-loaders.test.ts:264` |
| `rediscommander.d.ts` | 1 | `biome.json:22` |
| `ref.png` | 2 | `src/renderer/routes/image-creator/-hooks/useReferenceImageDraft.test.ts:25`, `src/renderer/routes/image-creator/-hooks/useReferenceImageDraft.test.ts:102` |
| `refactor-plan.md` | 1 | `scripts/check-docs.mjs:279` |
| `reference.md` | 1 | `src/shared/skills/catalog.test.ts:11` |
| `refused.run` | 2 | `src/main/built-in-browser/controller.test.ts:322`, `src/main/built-in-browser/session-pages.test.ts:185` |
| `registry.npmjs.org` | 39 | `release/app/package-lock.json:18`, `release/app/package-lock.json:37`, `release/app/package-lock.json:50`, `release/app/package-lock.json:63`, `release/app/package-lock.json:76`, `release/app/package-lock.json:89`, … |
| `registry.npmmirror.com` | 2 | `src/main/ensure-app-deps.test.ts:20`, `src/main/ensure-app-deps.test.ts:36` |
| `relative.png` | 1 | `src/main/built-in-browser/controller.test.ts:367` |
| `relative.txt` | 3 | `src/main/sandbox/persist-artifact.test.ts:198`, `src/main/sandbox/persist-artifact.test.ts:200`, `src/renderer/packages/model-calls/toolsets/filesystem.test.ts:250` |
| `release-checklist.docx` | 1 | `src/renderer/components/stories/KnowledgeBaseReal.stories.tsx:97` |
| `release-plan.pdf` | 1 | `src/renderer/components/stories/InputSurfacesReal.stories.tsx:116` |
| `released-provenance.json` | 1 | `packages/chatbox-core/src/testing/fixtures/published-backups/README.md:7` |
| `releases.chatboxai.app` | 1 | `src/renderer/packages/remote.ts:109` |
| `remote.example` | 4 | `src/renderer/components/OnDemandImage.test.tsx:8`, `src/renderer/components/OnDemandImage.test.tsx:11`, `src/renderer/components/OnDemandImage.test.tsx:19`, `src/renderer/packages/mcp/on-demand.test.ts:9` |
| `remote.parseuserlinkpro` | 2 | `docs/technical/tools-and-integrations.md:141`, `docs/technical/tools-and-integrations.md:147` |
| `remote.recordadvancedmodellistclick` | 1 | `docs/telemetry-removal.md:18` |
| `renamed.txt` | 1 | `packages/chatbox-core/src/application/session/message-derived-data.test.ts:113` |
| `renderer.dev` | 1 | `.erb/configs/webpack.config.renderer.dev.ts:58` |
| `renderer.dev.js` | 1 | `.erb/configs/webpack.config.renderer.dev.ts:58` |
| `renderer.js` | 1 | `.erb/scripts/check-build-exists.ts:8` |
| `renderer.json` | 1 | `.erb/configs/webpack.config.renderer.dev.ts:23` |
| `replacement.txt` | 2 | `packages/chatbox-core/src/application/session/message-derived-data.test.ts:88`, `packages/chatbox-core/src/application/session/session-message-source.test.ts:86` |
| `report.bin` | 1 | `packages/chatbox-core/src/application/attachments/AttachmentService.test.ts:21` |
| `report.csv` | 43 | `packages/chatbox-core/src/application/context/CompactionService.test.ts:613`, `packages/chatbox-core/src/application/context/CompactionService.test.ts:664`, `packages/chatbox-core/src/application/context/CompactionService.test.ts:689`, `packages/chatbox-core/src/generation/GenerationService.test.ts:45`, `packages/chatbox-core/src/generation/GenerationService.test.ts:1969`, `packages/chatbox-core/src/generation/GenerationService.test.ts:2050`, … |
| `report.doc` | 13 | `src/renderer/packages/mobile-work-mode/document-parser.test.ts:53`, `src/renderer/packages/mobile-work-mode/document-parser.test.ts:94`, `src/renderer/packages/mobile-work-mode/document-parser.test.ts:110`, `src/renderer/packages/mobile-work-mode/document-parser.test.ts:117`, `src/renderer/packages/mobile-work-mode/document-parser.test.ts:146`, `src/renderer/packages/remote.test.ts:166`, … |
| `report.docx` | 5 | `src/renderer/packages/mobile-work-mode/document-parser.test.ts:32`, `src/renderer/packages/mobile-work-mode/document-parser.test.ts:70`, `src/renderer/packages/mobile-work-mode/document-parser.test.ts:76`, `src/renderer/stores/sessionHelpers.test.ts:242`, `src/shared/mobile-work/worker/document-parser.test.ts:21` |
| `report.html` | 62 | `src/main/sandbox/attachment-seed.test.ts:14`, `src/main/sandbox/attachment-seed.test.ts:21`, `src/main/sandbox/attachment-seed.test.ts:27`, `src/main/sandbox/copy-blob.test.ts:53`, `src/main/sandbox/copy-blob.test.ts:64`, `src/main/sandbox/copy-blob.test.ts:66`, … |
| `report.md` | 2 | `src/renderer/components/message-parts/MobileWorkArtifactsUI.test.tsx:42`, `src/renderer/components/message-parts/MobileWorkArtifactsUI.test.tsx:46` |
| `report.pdf` | 44 | `packages/chatbox-core/src/backup-v3/archive.test.ts:1033`, `packages/chatbox-core/src/backup-v3/archive.test.ts:1072`, `src/main/built-in-browser/page-downloads.test.ts:486`, `src/main/built-in-browser/page-downloads.test.ts:487`, `src/renderer/components/message-parts/local-file-url.test.ts:10`, `src/renderer/components/stories/AppBaseReal.stories.tsx:336`, … |
| `report.pptx` | 3 | `src/renderer/packages/mobile-work-mode/attachments.test.ts:17`, `src/shared/mobile-work/worker/runtime.test.ts:45`, `src/shared/mobile-work/worker/runtime.test.ts:46` |
| `report.txt` | 15 | `src/main/built-in-browser/controller.test.ts:520`, `src/main/built-in-browser/controller.test.ts:546`, `src/main/built-in-browser/page-upload.test.ts:53`, `src/main/built-in-browser/page-upload.test.ts:61`, `src/main/sandbox/attachment-seed.test.ts:43`, `src/main/sandbox/attachment-seed.test.ts:44`, … |
| `report.xls` | 2 | `src/renderer/packages/mobile-work-mode/document-parser.test.ts:139`, `src/renderer/packages/mobile-work-mode/document-parser.test.ts:141` |
| `report.xlsx` | 1 | `src/shared/services/native-document-parser.test.ts:40` |
| `reports.at` | 1 | `scripts/mobile-mcp-fixture.mjs:26` |
| `reportwebvitals.ts` | 1 | `docs/telemetry-removal.md:22` |
| `request.at` | 1 | `packages/chatbox-core/src/application/context/CompactionService.test.ts:691` |
| `request.mock.calls.at` | 2 | `src/main/built-in-browser/session-pages.test.ts:101`, `src/main/built-in-browser/session-pages.test.ts:206` |
| `requestfilemutationapproval.mock.calls.at` | 1 | `src/renderer/packages/model-calls/toolsets/filesystem.test.ts:442` |
| `requestinit.signal` | 1 | `docs/technical/tools-and-integrations.md:147` |
| `research.pdf` | 1 | `src/renderer/components/stories/AppBaseReal.stories.tsx:674` |
| `resource.bin` | 2 | `packages/chatbox-core/src/io/zip.test.ts:203`, `packages/chatbox-core/src/io/zip.test.ts:219` |
| `resource.cognitiveservices.azure.com` | 2 | `src/shared/providers/definitions/models/azure.test.ts:113`, `src/shared/providers/definitions/models/azure.test.ts:118` |
| `resource.openai.azure.com` | 2 | `src/shared/providers/definitions/models/azure.test.ts:94`, `src/shared/providers/definitions/models/azure.test.ts:96` |
| `resources.jsonl` | 14 | `docs/technical/data-backup.md:5`, `packages/chatbox-core/src/backup-host/host.test.ts:566`, `packages/chatbox-core/src/backup-host/host.test.ts:593`, `packages/chatbox-core/src/backup-host/host.test.ts:802`, `packages/chatbox-core/src/backup-host/host.test.ts:871`, `packages/chatbox-core/src/backup-import/readers.ts:99`, … |
| `response.completed` | 3 | `src/shared/models/openai-responses-tool-strict.test.ts:57`, `src/shared/oauth/openai-oauth-fetch.test.ts:9`, `src/shared/oauth/openai-oauth-fetch.ts:80` |
| `response.done` | 1 | `src/shared/oauth/openai-oauth-fetch.ts:80` |
| `restored.tools` | 2 | `src/renderer/packages/mobile-work-mode/runtime-memory.test.ts:201`, `src/renderer/packages/mobile-work-mode/runtime-memory.test.ts:212` |
| `result.at` | 3 | `src/shared/prompts.test.ts:12`, `src/shared/prompts.test.ts:20`, `src/shared/utils/system-reminder.test.ts:141` |
| `result.current.run` | 10 | `src/renderer/components/chat/useReplyBelowAction.test.ts:44`, `src/renderer/components/chat/useReplyBelowAction.test.ts:59`, `src/renderer/components/chat/useSingleFlightAction.test.ts:26`, `src/renderer/components/chat/useSingleFlightAction.test.ts:29`, `src/renderer/components/chat/useSingleFlightAction.test.ts:39`, `src/renderer/components/chat/useSingleFlightAction.test.ts:50`, … |
| `result.messages.at` | 1 | `packages/chatbox-core/src/session/session-tree/decode.ts:237` |
| `result.run` | 4 | `src/main/built-in-browser/controller.test.ts:315`, `src/main/built-in-browser/controller.test.ts:511`, `src/main/built-in-browser/controller.test.ts:717`, `src/main/built-in-browser/controller.test.ts:1479` |
| `result.site` | 1 | `src/renderer/components/message-parts/ToolCallPartUI.tsx:1306` |
| `result.tools` | 122 | `src/renderer/components/settings/mcp/ConfigModal.tsx:68`, `src/renderer/packages/mcp/mobile-tools.test.ts:41`, `src/renderer/packages/mcp/mobile-tools.test.ts:83`, `src/renderer/packages/model-calls/toolsets/code-execution.test.ts:49`, `src/renderer/packages/model-calls/toolsets/filesystem.test.ts:875`, `src/renderer/stores/session/__tests__/tools-builder.test.ts:344`, … |
| `result.txt` | 5 | `src/renderer/packages/mcp/controller.test.ts:391`, `src/renderer/packages/mcp/controller.test.ts:402`, `src/renderer/packages/mobile-work-mode/CapacitorWorkspace.test.ts:107`, `src/renderer/packages/mobile-work-mode/CapacitorWorkspace.test.ts:108`, `src/renderer/packages/mobile-work-mode/CapacitorWorkspace.test.ts:111` |
| `results.at` | 1 | `src/renderer/setup/session_attachment_rag_maintenance.ts:135` |
| `resumed.tools` | 1 | `src/renderer/stores/session/__tests__/tools-builder.test.ts:428` |
| `retained.at` | 1 | `packages/chatbox-react/src/query/session-transcript-window.ts:531` |
| `retryerror.lasterror` | 1 | `docs/technical/gemini-stream-error-handling.md:57` |
| `returned.run` | 2 | `src/main/built-in-browser/controller.test.ts:869`, `src/main/built-in-browser/controller.test.ts:870` |
| `reverseids.at` | 1 | `packages/chatbox-core/src/application/session/row-artifact.ts:46` |
| `rg.exe` | 3 | `.erb/scripts/copy-ripgrep.cjs:14`, `src/main/ripgrep-search.test.ts:16`, `src/main/ripgrep-search.ts:53` |
| `ripgrep-search.ts` | 1 | `docs/technical/windows-sandbox.md:229` |
| `roadmap.md` | 2 | `src/renderer/components/stories/InputSurfacesReal.stories.tsx:176`, `src/renderer/components/stories/InputSurfacesReal.stories.tsx:301` |
| `routed.pdf` | 1 | `src/main/file-parser.test.ts:199` |
| `rows.at` | 57 | `packages/chatbox-core/src/application/session/RowBackedSessionRepository.ts:482`, `packages/chatbox-core/src/application/session/RowBackedSessionRepository.ts:676`, `packages/chatbox-core/src/backup-v3/archive.test.ts:657`, `packages/chatbox-core/src/backup-v3/archive.test.ts:732`, `packages/chatbox-core/src/persistence/session-row-relations-read.ts:170`, `packages/chatbox-core/src/persistence/session-row-relations-read.ts:195`, … |
| `run.sh` | 3 | `src/main/skills/__tests__/github-fetcher.test.ts:330`, `src/main/skills/__tests__/github-fetcher.test.ts:340`, `src/main/skills/__tests__/github-fetcher.test.ts:350` |
| `runner.run` | 14 | `src/main/skills/user-exec-runner.test.ts:29`, `src/main/skills/user-exec-runner.test.ts:30`, `src/main/skills/user-exec-runner.test.ts:32`, `src/main/skills/user-exec-runner.test.ts:40`, `src/main/skills/user-exec-runner.test.ts:42`, `src/main/skills/user-exec-runner.test.ts:51`, … |
| `runtime.callfunctionon` | 18 | `src/main/built-in-browser/controller.test.ts:51`, `src/main/built-in-browser/controller.test.ts:382`, `src/main/built-in-browser/page-upload.test.ts:125`, `src/main/built-in-browser/page-upload.test.ts:151`, `src/main/built-in-browser/page-upload.test.ts:170`, `src/main/built-in-browser/page-upload.test.ts:217`, … |
| `runtime.enable` | 2 | `docs/electron-cdp-automation.md:78`, `docs/electron-cdp-automation.md:287` |
| `runtime.evaluate` | 20 | `docs/electron-cdp-automation.md:67`, `src/main/built-in-browser/controller.test.ts:50`, `src/main/built-in-browser/page-debugger.test.ts:38`, `src/main/built-in-browser/page-upload.test.ts:150`, `src/main/built-in-browser/page-upload.test.ts:169`, `src/main/built-in-browser/page-upload.test.ts:190`, … |
| `runtime.releaseobjectgroup` | 2 | `src/main/built-in-browser/page-upload.test.ts:241`, `src/main/built-in-browser/page-upload.ts:165` |
| `s.api.tools` | 1 | `src/shared/mobile-work/view-image.test.ts:157` |
| `s3.example` | 2 | `src/main/built-in-browser/script-run.test.ts:94`, `src/main/built-in-browser/script-run.test.ts:95` |
| `sales.csv` | 1 | `src/renderer/packages/mobile-work-mode/attachments.test.ts:19` |
| `sales.xlsx` | 2 | `src/renderer/stores/session/agent-harness.test.ts:321`, `src/renderer/stores/session/agent-harness.test.ts:374` |
| `sample-large.txt` | 1 | `test/integration/file-conversation/file-conversation.test.ts:171` |
| `sample.json` | 2 | `test/integration/file-conversation/file-conversation.test.ts:146`, `test/integration/file-conversation/file-conversation.test.ts:185` |
| `sample.md` | 1 | `test/integration/file-conversation/file-conversation.test.ts:158` |
| `sample.ts` | 1 | `test/integration/file-conversation/file-conversation.test.ts:134` |
| `sample.txt` | 2 | `test/integration/file-conversation/file-conversation.test.ts:120`, `test/integration/file-conversation/file-conversation.test.ts:185` |
| `saved-export` | 5 | `src/renderer/platform/filter_writer.test.ts:71`, `src/renderer/platform/filter_writer.test.ts:75`, `src/renderer/platform/filter_writer.test.ts:161`, `src/renderer/platform/filter_writer.test.ts:164`, `src/renderer/platform/filter_writer.test.ts:168` |
| `saved.zip` | 2 | `src/main/file-transfers.test.ts:29`, `src/main/file-transfers.test.ts:44` |
| `scan.docx` | 1 | `src/renderer/components/stories/AppBaseReal.stories.tsx:684` |
| `scan.pdf` | 2 | `src/renderer/components/stories/InputSurfacesReal.stories.tsx:276`, `src/renderer/modals/FileParseError.test.tsx:187` |
| `scanned-contract.pdf` | 1 | `src/renderer/components/stories/InputSurfacesReal.stories.tsx:133` |
| `scanned-contract.png` | 1 | `src/renderer/components/stories/KnowledgeBaseReal.stories.tsx:127` |
| `scheduler.run` | 64 | `src/renderer/setup/session-migration-trickle.test.ts:85`, `src/renderer/setup/session-migration-trickle.test.ts:87`, `src/renderer/setup/session-migration-trickle.test.ts:92`, `src/renderer/setup/session-migration-trickle.test.ts:118`, `src/renderer/setup/session-migration-trickle.test.ts:124`, `src/renderer/setup/session-migration-trickle.test.ts:148`, … |
| `schemas.openxmlformats.org` | 1 | `src/shared/mobile-work/worker/office-text.test.ts:19` |
| `screenshot.png` | 2 | `docs/electron-cdp-automation.md:267`, `src/renderer/components/message-parts/local-file-url.test.ts:6` |
| `script.exe` | 1 | `src/renderer/packages/mobile-work-mode/attachments.test.ts:34` |
| `script.py` | 1 | `src/shared/file-extensions.test.ts:144` |
| `script.sh` | 1 | `src/renderer/packages/user-exec-ai-policy.test.ts:18` |
| `script.ts` | 1 | `src/renderer/components/stories/AppBaseReal.stories.tsx:336` |
| `sculpted.appiconset` | 1 | `docs/assets-icons-inventory.md:77` |
| `search.png` | 1 | `src/main/built-in-browser/page-snapshot.test.ts:156` |
| `search.test` | 3 | `src/shared/services/native-web-search.test.ts:111`, `src/shared/services/native-web-search.test.ts:197`, `src/shared/services/native-web-search.test.ts:203` |
| `searx-a.example.com` | 2 | `src/renderer/packages/web-search/index.test.ts:136`, `src/renderer/packages/web-search/index.test.ts:140` |
| `searx-b.example.com` | 2 | `src/renderer/packages/web-search/index.test.ts:143`, `src/renderer/packages/web-search/index.test.ts:147` |
| `searx-cache.example.com` | 2 | `src/renderer/packages/web-search/index.test.ts:152`, `src/renderer/packages/web-search/index.test.ts:158` |
| `searx.example.com` | 10 | `src/renderer/packages/web-search/index.test.ts:125`, `src/renderer/packages/web-search/index.test.ts:131`, `src/renderer/packages/web-search/parse-link-consistency.test.ts:38`, `src/renderer/packages/web-search/searxng.test.ts:6`, `src/renderer/packages/web-search/searxng.test.ts:16`, `src/renderer/packages/web-search/searxng.test.ts:38`, … |
| `second-site.vibedrop.site` | 2 | `src/renderer/modals/VibedropPublish.test.tsx:118`, `src/renderer/modals/VibedropPublish.test.tsx:142` |
| `second.csv` | 2 | `src/main/built-in-browser/page-downloads.test.ts:276`, `src/main/built-in-browser/page-downloads.test.ts:284` |
| `second.png` | 2 | `src/renderer/components/settings/BackupWarnings.test.tsx:53`, `src/renderer/components/settings/BackupWarnings.test.tsx:55` |
| `second.txt` | 1 | `src/shared/context/builder.test.ts:941` |
| `secret.txt` | 13 | `src/main/built-in-browser/page-upload.test.ts:19`, `src/main/built-in-browser/page-upload.test.ts:20`, `src/main/built-in-browser/page-upload.test.ts:31`, `src/main/built-in-browser/page-upload.test.ts:37`, `src/main/built-in-browser/page-upload.test.ts:38`, `src/main/built-in-browser/page-upload.test.ts:44`, … |
| `segments.at` | 2 | `packages/chatbox-core/src/application/session/working-directory-folders.ts:32`, `packages/chatbox-core/src/application/session/working-directory-folders.ts:34` |
| `segmenttransitions.run` | 1 | `packages/chatbox-core/src/generation/GenerationService.ts:797` |
| `selected.at` | 2 | `packages/chatbox-core/src/persistence/session-branch-reader.ts:92`, `src/shared/context/message-eligibility.ts:27` |
| `sentry.captureexception` | 1 | `src/shared/token-estimation/tokenizer.ts:20` |
| `sentry.midway.run` | 1 | `docs/telemetry-removal.md:10` |
| `sentry.png` | 1 | `src/renderer/components/settings/mcp/registries.ts:241` |
| `server` | 1 | `src/renderer/components/message-parts/local-file-url.test.ts:33` |
| `service.run` | 5 | `packages/chatbox-core/src/application/context/targeted-compaction.test.ts:82`, `packages/chatbox-core/src/generation/GenerationService.test.ts:1822`, `packages/chatbox-core/src/generation/GenerationService.test.ts:1920`, `packages/chatbox-core/src/generation/GenerationService.test.ts:1997`, `packages/chatbox-core/src/generation/GenerationService.test.ts:2105` |
| `session-attachment-rag-cases.json` | 1 | `scripts/session-rag-eval/run-session-rag-eval.mjs:38` |
| `session-settings.json` | 15 | `docs/technical/data-backup.md:5`, `docs/technical/data-backup.md:39`, `packages/chatbox-core/src/backup-export/archive.test.ts:260`, `packages/chatbox-core/src/backup-host/host.test.ts:947`, `packages/chatbox-core/src/backup-host/host.test.ts:994`, `packages/chatbox-core/src/backup-host/host.test.ts:1010`, … |
| `session.compactionpoints` | 1 | `tasks/prd-compaction-ux-improvement.md:111` |
| `session.json` | 5 | `docs/technical/data-backup.md:106`, `docs/technical/data-backup.md:120`, `packages/chatbox-core/src/io/zip.test.ts:203`, `packages/chatbox-core/src/io/zip.test.ts:214`, `packages/chatbox-core/src/io/zip.test.ts:217` |
| `session.messages.at` | 1 | `packages/chatbox-core/src/application/session/ForkService.test.ts:57` |
| `session.name` | 1 | `src/renderer/routes/-newChatSession.ts:16` |
| `session.settings.agentmode.value` | 1 | `docs/technical/chat-work-mode-split.md:47` |
| `session.settings.provideroptions` | 1 | `docs/technical/reasoning-control.md:157` |
| `session.settings.provideroptionsbymodel` | 1 | `docs/technical/reasoning-control.md:150` |
| `session.settings.sessionpromptcontextsnapshot` | 1 | `docs/technical/agent-soul-memories.md:31` |
| `session.tailmessages.at` | 4 | `src/renderer/stores/session/message-queue.ts:265`, `src/renderer/stores/session/message-queue.ts:272`, `src/renderer/stores/session/message-queue.ts:275`, `src/renderer/stores/session/message-queue.ts:566` |
| `session.threads` | 1 | `packages/chatbox-core/src/session/session-tree/types.ts:97` |
| `sessionactioncontext.sessionmode` | 1 | `packages/chatbox-core/src/session/mode-policy.ts:12` |
| `sessionactions.ts` | 4 | `docs/session-module-split-plan.md:7`, `docs/session-module-split-plan.md:337`, `tasks/prd-code-organization-optimization.md:7`, `tasks/prd-code-organization-optimization.md:14` |
| `sessionattachmentragtoolset.tools` | 1 | `src/renderer/stores/session/tools-builder.ts:465` |
| `sessionitem.tsx` | 1 | `tasks/prd-code-organization-optimization.md:199` |
| `sessionlist.tsx` | 1 | `tasks/prd-code-organization-optimization.md:199` |
| `sessionpromptcontextsnapshot.copilotpersona` | 1 | `docs/technical/agent-soul-memories.md:27` |
| `sessions.at` | 1 | `src/renderer/components/session/SessionList.tsx:101` |
| `sessions.tsx` | 1 | `scripts/check-mobile-boundaries.mjs:89` |
| `sessionservice.executestructurecommand` | 1 | `docs/technical/mid-run-compaction.md:46` |
| `sessionsettings.tsx` | 1 | `docs/technical/code-execution.md:215` |
| `sessionstructureresult.applied` | 1 | `docs/technical/mid-run-compaction.md:50` |
| `settings` | 1 | `src/main/installer-command.test.ts:11` |
| `settings.agentmode` | 1 | `docs/technical/mobile-work-mode.md:5` |
| `settings.defaultchatmodel` | 2 | `docs/technical/session-attachment-rag-eval.md:79`, `scripts/session-rag-eval/README.md:56` |
| `settings.favoritedmodels` | 1 | `docs/technical/storage-map.md:47` |
| `settings.json` | 16 | `docs/technical/data-backup.md:5`, `packages/chatbox-core/src/backup-export/archive.test.ts:256`, `packages/chatbox-core/src/backup-export/legacy.ts:270`, `packages/chatbox-core/src/backup-host/host.test.ts:882`, `packages/chatbox-core/src/backup-host/host.test.ts:888`, `packages/chatbox-core/src/backup-host/host.test.ts:906`, … |
| `settings.licensekey` | 5 | `src/main/knowledge-base/model-providers.ts:224`, `src/main/knowledge-base/remote-file-parser.ts:43`, `src/main/session-attachment-rag/model-providers.test.ts:35`, `src/main/session-attachment-rag/model-providers.ts:27`, `src/main/session-attachment-rag/model-providers.ts:95` |
| `settings.localworkcapabilities` | 1 | `docs/technical/mobile-work-mode.md:33` |
| `settings.memoryenabled` | 1 | `docs/technical/agent-soul-memories.md:58` |
| `settings.messagelayout` | 1 | `docs/electron-cdp-automation.md:297` |
| `settings.modelid` | 1 | `src/shared/types/session.ts:399` |
| `settings.providers` | 1 | `docs/technical/storage-map.md:55` |
| `setup.rs` | 1 | `docs/technical/windows-sandbox.md:73` |
| `shared.txt` | 1 | `test/integration/session-fork-command.test.ts:178` |
| `sheet.numbers` | 1 | `src/shared/file-extensions.test.ts:128` |
| `sheet.xls` | 1 | `src/shared/file-extensions.test.ts:94` |
| `sheet.xlsx` | 1 | `src/renderer/stores/sessionHelpers.test.ts:713` |
| `shim-marker.txt` | 2 | `src/main/skills/user-exec-runner.windows.test.ts:106`, `src/main/skills/user-exec-runner.windows.test.ts:110` |
| `short.txt` | 1 | `src/shared/context/builder.test.ts:818` |
| `shot.png` | 17 | `src/main/built-in-browser/controller.test.ts:377`, `src/main/built-in-browser/controller.test.ts:395`, `src/main/built-in-browser/controller.test.ts:406`, `src/main/built-in-browser/controller.test.ts:418`, `src/main/built-in-browser/controller.test.ts:429`, `src/main/built-in-browser/controller.test.ts:436`, … |
| `signedtexts.at` | 1 | `src/shared/models/text-replay-metadata.ts:81` |
| `siliconflow.cn` | 1 | `src/shared/providers/definitions/siliconflow.ts:27` |
| `site-1.vibedrop.site` | 7 | `src/renderer/packages/vibedrop-publications.test.ts:53`, `src/renderer/packages/vibedrop-publications.test.ts:70`, `src/renderer/packages/vibedrop-publications.test.ts:80`, `src/renderer/packages/vibedrop-publications.test.ts:99`, `src/renderer/packages/vibedrop-publications.test.ts:104`, `src/shared/types/settings.test.ts:219`, … |
| `site-2.vibedrop.site` | 1 | `src/renderer/packages/vibedrop-publications.test.ts:75` |
| `site.html` | 1 | `src/main/sandbox/persist-artifact.test.ts:129` |
| `skill.md` | 48 | `docs/technical/agent-skills.md:13`, `docs/technical/agent-skills.md:21`, `docs/technical/agent-skills.md:46`, `docs/technical/agent-skills.md:76`, `docs/technical/agent-skills.md:86`, `src/main/skills/__tests__/github-fetcher.test.ts:63`, … |
| `skills.enabledskillnames` | 3 | `docs/technical/agent-skills.md:14`, `docs/technical/agent-skills.md:39`, `docs/technical/agent-skills.md:54` |
| `skills.sh` | 23 | `docs/technical/agent-skills.md:95`, `src/renderer/components/settings/skills/registries.ts:19`, `src/renderer/components/settings/skills/registries.ts:30`, `src/renderer/components/settings/skills/registries.ts:39`, `src/renderer/components/settings/skills/registries.ts:47`, `src/renderer/components/settings/skills/registries.ts:57`, … |
| `skip.txt` | 1 | `packages/chatbox-core/src/io/zip.test.ts:66` |
| `sliderwithinput.tsx` | 1 | `tasks/prd-code-organization-optimization.md:241` |
| `slides.pages` | 1 | `src/shared/file-extensions.test.ts:196` |
| `slides.pptx` | 2 | `src/renderer/stores/sessionHelpers.test.ts:1031`, `src/shared/file-extensions.test.ts:133` |
| `slow.csv` | 2 | `src/renderer/packages/model-calls/toolsets/built-in-browser.test.ts:328`, `src/renderer/packages/model-calls/toolsets/built-in-browser.test.ts:631` |
| `slow.zip` | 3 | `src/main/built-in-browser/page-downloads.test.ts:339`, `src/main/built-in-browser/page-downloads.test.ts:349`, `src/main/built-in-browser/page-downloads.test.ts:357` |
| `small.tsx` | 2 | `script/lib/i18n-context.mjs:222`, `script/lib/i18n-context.mjs:228` |
| `small.txt` | 1 | `src/main/sandbox/file-read.test.ts:98` |
| `snapshot.generated.ts` | 1 | `docs/technical/ai-providers.md:161` |
| `snapshot.rows.messages.at` | 1 | `packages/chatbox-core/src/ports/testing/session-row-store-contract.ts:197` |
| `something.customext` | 1 | `src/shared/file-extensions.test.ts:206` |
| `song.mp3` | 1 | `src/shared/file-extensions.test.ts:187` |
| `soul.md` | 3 | `docs/technical/agent-soul-memories.md:50`, `src/renderer/packages/model-calls/toolsets/soul-file.ts:8`, `src/shared/types/agent-persona.ts:172` |
| `source.json` | 19 | `docs/technical/agent-skills.md:96`, `src/main/skills/builtin-sync.ts:159`, `src/main/skills/discovery.test.ts:49`, `src/main/skills/discovery.test.ts:74`, `src/main/skills/discovery.test.ts:93`, `src/main/skills/discovery.test.ts:97`, … |
| `source.rows.messages.at` | 2 | `packages/chatbox-core/src/persistence/session-row-import-sql.test.ts:898`, `src/renderer/storage/__tests__/SessionRowStorage.import.test.ts:630` |
| `source.type` | 1 | `docs/technical/tools-and-integrations.md:221` |
| `splash-dark.png` | 1 | `docs/assets-icons-inventory.md:68` |
| `splash.png` | 1 | `docs/assets-icons-inventory.md:67` |
| `sqlite.db` | 1 | `patches/@capacitor-community__sqlite@7.0.3.patch:90` |
| `square.png` | 1 | `src/renderer/components/settings/mcp/registries.ts:269` |
| `srt-win.exe` | 2 | `docs/technical/windows-sandbox.md:44`, `docs/technical/windows-sandbox.md:127` |
| `stackoverflow.com` | 2 | `src/main/main.ts:243`, `src/renderer/components/Mermaid.tsx:264` |
| `stale-login-large.pdf` | 1 | `src/renderer/stores/sessionHelpers.test.ts:992` |
| `star-history.dera.page` | 1 | `doc/README-CN.md:227` |
| `state.cloud` | 2 | `src/renderer/packages/token-estimation/policy.test.ts:13`, `src/renderer/packages/token-estimation/policy.test.ts:25` |
| `state.live` | 1 | `src/renderer/components/chat/ForkGroup.test.tsx:172` |
| `state.pages.at` | 1 | `packages/chatbox-react/src/query/session-transcript-window.test.ts:568` |
| `state.pro` | 3 | `src/renderer/packages/token-estimation/policy.test.ts:10`, `src/renderer/packages/token-estimation/policy.test.ts:26`, `src/renderer/packages/token-estimation/policy.test.ts:28` |
| `state.rows.at` | 8 | `packages/chatbox-react/src/query/session-transcript-window.test.ts:371`, `packages/chatbox-react/src/query/session-transcript-window.test.ts:372`, `packages/chatbox-react/src/query/session-transcript-window.test.ts:373`, `packages/chatbox-react/src/query/session-transcript-window.test.ts:1037`, `packages/chatbox-react/src/query/session-transcript-window.test.ts:1612`, `packages/chatbox-react/src/query/session-transcript-window.ts:228`, … |
| `state.threads.at` | 1 | `packages/chatbox-react/src/query/use-session-transcript-window.ts:38` |
| `status.example.com` | 1 | `test/cases/file-conversation/sample.md:195` |
| `stencil.so` | 1 | `docs/technical/agent-file-editing-research.md:257` |
| `steps.at` | 1 | `src/shared/models/persistent-tool-call-pause.ts:27` |
| `storagekeygenerator.fileuniqkey` | 1 | `src/renderer/storage/__tests__/StoreStorage.test.ts:16` |
| `storagekeygenerator.session` | 1 | `scripts/check-shared-boundaries.mjs:656` |
| `stored.at` | 1 | `packages/chatbox-core/src/application/session/working-directory-folders.test.ts:151` |
| `stored.xlsx` | 2 | `src/shared/services/native-document-parser.test.ts:19`, `src/shared/services/native-document-parser.test.ts:24` |
| `streamingwritecoordinator.persistterminal` | 1 | `docs/technical/mid-run-compaction.md:46` |
| `style.css` | 4 | `src/renderer/components/message-parts/html-artifact-assets.test.ts:18`, `src/renderer/components/message-parts/html-artifact-assets.test.ts:34`, `src/renderer/packages/mobile-work-mode/CapacitorWorkspace.test.ts:141`, `src/shared/file-extensions.test.ts:146` |
| `style.js` | 1 | `scripts/generate-provider-avatars.mjs:117` |
| `summary.pdf` | 1 | `src/renderer/components/message-parts/sandbox-link.test.ts:35` |
| `summaryinput.messages.at` | 1 | `packages/chatbox-core/src/application/context/CompactionService.test.ts:381` |
| `summarymessage.tsx` | 1 | `tasks/prd-code-organization-optimization.md:187` |
| `supabase.com` | 1 | `src/renderer/components/settings/mcp/registries.ts:294` |
| `supportedlevels.at` | 2 | `src/shared/utils/google-thinking.ts:61`, `src/shared/utils/google-thinking.ts:108` |
| `svgl.app` | 15 | `src/renderer/components/settings/mcp/registries.ts:42`, `src/renderer/components/settings/mcp/registries.ts:91`, `src/renderer/components/settings/mcp/registries.ts:103`, `src/renderer/components/settings/mcp/registries.ts:118`, `src/renderer/components/settings/mcp/registries.ts:162`, `src/renderer/components/settings/mcp/registries.ts:176`, … |
| `t1.old` | 1 | `src/main/built-in-browser/session-pages.test.ts:184` |
| `t1.ref` | 3 | `src/main/built-in-browser/session-pages.test.ts:81`, `src/main/built-in-browser/session-pages.test.ts:177`, `src/main/built-in-browser/session-pages.test.ts:191` |
| `t2.p-1` | 2 | `src/renderer/packages/model-calls/toolsets/built-in-browser.test.ts:176`, `src/renderer/packages/model-calls/toolsets/built-in-browser.test.ts:197` |
| `t9.ref` | 1 | `src/main/built-in-browser/session-pages.test.ts:265` |
| `table.tsv` | 1 | `src/shared/file-extensions.test.ts:127` |
| `table.xls` | 3 | `src/renderer/packages/mobile-work-mode/attachments.test.ts:22`, `src/renderer/packages/mobile-work-mode/document-parser.test.ts:54`, `src/renderer/stores/sessionHelpers.test.ts:1031` |
| `table.xlsx` | 5 | `src/renderer/components/stories/AppBaseReal.stories.tsx:336`, `src/renderer/packages/mobile-work-mode/attachments.test.ts:7`, `src/renderer/packages/mobile-work-mode/attachments.test.ts:8`, `src/renderer/packages/mobile-work-mode/attachments.test.ts:16`, `src/renderer/packages/mobile-work-mode/document-parser.test.ts:32` |
| `tailwind.config.js` | 1 | `src/renderer/static/raised-surface.test.ts:7` |
| `target.run` | 1 | `src/renderer/components/InputBox/useThreadCreation.ts:72` |
| `target.tab` | 1 | `src/main/built-in-browser/page-tracker.ts:75` |
| `task.js` | 1 | `src/shared/mobile-work/worker/runtime.ts:176` |
| `task.run` | 2 | `src/renderer/setup/session_attachment_rag_maintenance.ts:113`, `src/renderer/setup/session_attachment_rag_maintenance.ts:133` |
| `tavily.png` | 1 | `src/renderer/components/settings/mcp/registries.ts:305` |
| `tavily.ts` | 1 | `docs/technical/tools-and-integrations.md:76` |
| `temperatureslider.tsx` | 1 | `tasks/prd-code-organization-optimization.md:241` |
| `template.md` | 1 | `scripts/check-docs.mjs:273` |
| `temporary-export` | 2 | `src/renderer/platform/filter_writer.test.ts:68`, `src/renderer/platform/filter_writer.test.ts:136` |
| `test.docx` | 2 | `src/shared/mobile-work/parse-file.test.ts:48`, `src/shared/mobile-work/parse-file.test.ts:52` |
| `test.run` | 5 | `packages/chatbox-core/src/persistence/session-branch-preview.test.ts:33`, `packages/chatbox-core/src/persistence/session-row-relations-sql.test.ts:25`, `packages/chatbox-core/src/persistence/session-transcript-sql.test.ts:19`, `src/renderer/storage/__tests__/SessionRowStorage.preview.test.ts:28`, `src/renderer/storage/__tests__/SessionRowStorage.relations.test.ts:26` |
| `test.txt` | 5 | `src/renderer/packages/token-estimation/__tests__/cache-keys.test.ts:79`, `src/shared/context/builder.test.ts:496`, `src/shared/context/builder.test.ts:505`, `src/shared/context/builder.test.ts:908`, `src/shared/context/builder.test.ts:920` |
| `text.length` | 1 | `src/main/session-attachment-rag/chunking.ts:3` |
| `text.txt` | 1 | `src/main/file-mutations.test.ts:13` |
| `textfieldreset.tsx` | 1 | `tasks/prd-code-organization-optimization.md:225` |
| `this.database.run` | 12 | `src/renderer/platform/storages.ts:365`, `src/renderer/platform/storages.ts:374`, `src/renderer/platform/storages.ts:408`, `src/renderer/platform/storages.ts:432`, `src/renderer/platform/storages.ts:572`, `src/renderer/storage/SQLiteImageGenerationStorage.ts:117`, … |
| `this.dependencies.tools` | 2 | `packages/chatbox-core/src/generation/GenerationService.ts:1372`, `packages/chatbox-core/src/generation/GenerationService.ts:1526` |
| `this.fetch` | 1 | `src/renderer/packages/web-search/base.ts:55` |
| `this.info` | 1 | `patches/app-builder-lib@26.8.1.patch:40` |
| `this.lifecycle.run` | 2 | `src/renderer/packages/mobile-work-mode/CapacitorWorkspace.ts:87`, `src/renderer/packages/mobile-work-mode/CapacitorWorkspace.ts:114` |
| `this.run` | 24 | `packages/chatbox-core/src/persistence/session-row-sql.ts:686`, `packages/chatbox-core/src/persistence/session-row-sql.ts:703`, `packages/chatbox-core/src/persistence/session-row-sql.ts:756`, `packages/chatbox-core/src/persistence/session-row-sql.ts:781`, `packages/chatbox-core/src/persistence/session-row-sql.ts:817`, `packages/chatbox-core/src/persistence/session-row-sql.ts:829`, … |
| `this.state.pages.at` | 2 | `packages/chatbox-react/src/query/session-transcript-window.ts:1468`, `packages/chatbox-react/src/query/session-transcript-window.ts:1477` |
| `this.tools` | 5 | `packages/chatbox-core/src/mcp/controller.ts:505`, `packages/chatbox-core/src/mcp/controller.ts:531`, `packages/chatbox-core/src/mcp/controller.ts:553`, `packages/chatbox-core/src/mcp/controller.ts:562`, `packages/chatbox-core/src/mcp/controller.ts:575` |
| `this.writes.run` | 6 | `packages/chatbox-core/src/application/session/RowBackedSessionRepository.ts:197`, `packages/chatbox-core/src/application/session/RowBackedSessionRepository.ts:205`, `packages/chatbox-core/src/application/session/RowBackedSessionRepository.ts:219`, `packages/chatbox-core/src/application/session/RowBackedSessionRepository.ts:516`, `packages/chatbox-core/src/application/session/RowBackedSessionRepository.ts:870`, `packages/chatbox-core/src/application/session/SessionRowMigration.ts:46` |
| `thread.messages.at` | 1 | `src/renderer/components/stories/ModalsReal.stories.tsx:475` |
| `threadhistorydrawer.tsx` | 1 | `tasks/prd-code-organization-optimization.md:200` |
| `threads.at` | 1 | `packages/chatbox-react/src/query/session-transcript-window.test.ts:81` |
| `three-pages.pdf` | 1 | `src/main/file-parser.test.ts:127` |
| `timedout.run` | 5 | `src/main/built-in-browser/controller.test.ts:745`, `src/main/built-in-browser/controller.test.ts:750`, `src/main/built-in-browser/controller.test.ts:1082`, `src/main/built-in-browser/controller.test.ts:1115`, `src/main/built-in-browser/controller.test.ts:1164` |
| `timestamp.globalsign.com` | 2 | `docs/technical/build-and-deployment.md:158`, `docs/technical/build-and-deployment.md:162` |
| `toast.info` | 1 | `src/renderer/components/settings/skills/SkillsSection.tsx:364` |
| `toasts.tsx` | 1 | `tasks/prd-code-organization-optimization.md:240` |
| `toc.ncx` | 1 | `src/main/file-parser.test.ts:89` |
| `token-heavy.pdf` | 1 | `src/renderer/stores/sessionHelpers.test.ts:858` |
| `token.rs` | 1 | `docs/technical/windows-sandbox.md:71` |
| `token.ts` | 1 | `tasks/prd-context-management.md:257` |
| `toolbar.tsx` | 1 | `tasks/prd-code-organization-optimization.md:212` |
| `toolcallpartreal.stories` | 2 | `docs/ui-inventory.md:2969`, `src/renderer/dev/uiInventory.generated.ts:8036` |
| `tools-builder.test.ts` | 1 | `docs/technical/code-execution.md:258` |
| `tools-builder.ts` | 1 | `docs/technical/tools-and-integrations.md:86` |
| `tools.tools` | 2 | `packages/chatbox-core/src/generation/BasicGenerationPreparation.ts:84`, `packages/chatbox-core/src/generation/BasicGenerationPreparation.ts:116` |
| `toolset.tools` | 16 | `src/renderer/packages/model-calls/toolsets/built-in-browser.test.ts:65`, `src/renderer/packages/model-calls/toolsets/session-attachment-rag.test.ts:66`, `src/renderer/packages/model-calls/toolsets/session-attachment-rag.test.ts:118`, `src/renderer/packages/model-calls/toolsets/session-attachment-rag.test.ts:147`, `src/renderer/packages/model-calls/toolsets/session-attachment-rag.test.ts:168`, `src/renderer/packages/model-calls/toolsets/view-image.test.ts:236`, … |
| `toppslider.tsx` | 1 | `tasks/prd-code-organization-optimization.md:241` |
| `track.mp3` | 1 | `src/shared/file-extensions.test.ts:197` |
| `tracker.example` | 1 | `src/renderer/components/Artifact.network.test.tsx:26` |
| `transcript.rows.at` | 1 | `src/renderer/components/chat/MessageList.tsx:845` |
| `transcript.txt` | 1 | `src/renderer/components/stories/InputSurfacesReal.stories.tsx:236` |
| `transitions.run` | 5 | `packages/chatbox-core/src/application/session/generation-segment-split.test.ts:126`, `packages/chatbox-core/src/generation/GenerationSegmentTransitions.test.ts:21`, `packages/chatbox-core/src/generation/GenerationSegmentTransitions.test.ts:45`, `packages/chatbox-core/src/generation/GenerationSegmentTransitions.test.ts:60`, `packages/chatbox-core/src/generation/GenerationSegmentTransitions.test.ts:77` |
| `translate.googleapis.com` | 7 | `src/renderer/packages/translation/__tests__/service.test.ts:147`, `src/renderer/packages/translation/__tests__/service.test.ts:177`, `src/renderer/packages/translation/__tests__/service.test.ts:191`, `src/renderer/packages/translation/__tests__/service.test.ts:218`, `src/renderer/packages/translation/__tests__/service.test.ts:255`, `src/renderer/packages/translation/__tests__/service.test.ts:273`, … |
| `translation.json` | 3 | `.claude/skills/i18n-translate/scripts/check-chatbox-i18n.mjs:91`, `.claude/skills/i18n-translate/scripts/check-chatbox-i18n.mjs:99`, `.claude/skills/i18n-translate/SKILL.md:42` |
| `transport.command` | 1 | `src/renderer/components/settings/mcp/ConfigModal.tsx:218` |
| `transport.env` | 1 | `src/renderer/components/settings/mcp/ConfigModal.tsx:225` |
| `transport.headers` | 1 | `src/renderer/components/settings/mcp/ConfigModal.tsx:237` |
| `transport.type` | 1 | `src/renderer/components/settings/mcp/ConfigModal.tsx:173` |
| `transport.url` | 1 | `src/renderer/components/settings/mcp/ConfigModal.tsx:231` |
| `tsconfig.json` | 2 | `scripts/ensure-desktop-automation-build.mjs:28`, `scripts/ensure-desktop-automation-build.test.mjs:23` |
| `twitter.com` | 1 | `doc/README-CN.md:100` |
| `two.example.test` | 2 | `packages/chatbox-core/src/backup-import/fixtures/pre-v10-providers.json:22`, `packages/chatbox-core/src/backup-import/import.test.ts:391` |
| `two.test` | 4 | `src/shared/services/native-web-search.test.ts:149`, `src/shared/services/native-web-search.test.ts:158`, `src/shared/services/native-web-search.test.ts:166`, `src/shared/services/native-web-search.test.ts:179` |
| `two.txt` | 1 | `packages/chatbox-core/src/io/zip.test.ts:314` |
| `types.ts` | 2 | `docs/technical/ai-providers.md:391`, `tasks/prd-code-organization-optimization.md:16` |
| `unavailable-site.vibedrop.site` | 1 | `src/renderer/modals/VibedropPublish.test.tsx:308` |
| `undefined.length` | 1 | `src/renderer/platform/storages.ts:532` |
| `unexpected.example` | 1 | `src/shared/request/chatboxai_pool.test.ts:30` |
| `unknown.txt` | 1 | `src/shared/context/builder.test.ts:820` |
| `unreachable.example` | 1 | `src/main/built-in-browser/session-pages.test.ts:126` |
| `unrelated.md` | 3 | `src/main/skills/__tests__/github-fetcher.test.ts:170`, `src/main/skills/__tests__/github-fetcher.test.ts:236`, `src/main/skills/__tests__/github-fetcher.test.ts:252` |
| `unused.xml` | 1 | `src/shared/mobile-work/worker/office-text.test.ts:46` |
| `updated.messages.at` | 2 | `src/renderer/stores/session-actions.test.ts:564`, `src/renderer/stores/session-actions.test.ts:584` |
| `updatestore.ts` | 1 | `docs/technical/auto-updater.md:347` |
| `upload.example` | 2 | `src/shared/services/native-document-parser.test.ts:19`, `src/shared/services/native-document-parser.test.ts:32` |
| `upload.test` | 5 | `src/renderer/packages/remote.test.ts:166`, `src/renderer/packages/remote.test.ts:177`, `src/shared/request/request.test.ts:190`, `src/shared/request/request.test.ts:204`, `src/shared/request/request.test.ts:212` |
| `url.run` | 1 | `src/main/built-in-browser/session-pages.test.ts:229` |
| `us.amazon.nova-2-lite-v1` | 1 | `src/shared/providers/definitions/bedrock.ts:49` |
| `us.amazon.nova-lite-v1` | 1 | `src/shared/providers/definitions/bedrock.ts:63` |
| `us.amazon.nova-pro-v1` | 1 | `src/shared/providers/definitions/bedrock.ts:55` |
| `us.anthropic.claude-haiku-4-5-20251001-v1` | 1 | `src/shared/providers/definitions/bedrock.ts:41` |
| `us.anthropic.claude-opus-5` | 1 | `src/shared/providers/definitions/bedrock.ts:17` |
| `us.anthropic.claude-sonnet-4-5-20250929-v1` | 3 | `src/renderer/stores/session/agent-harness.test.ts:1463`, `src/renderer/stores/session/agent-harness.test.ts:1469`, `src/shared/providers/definitions/bedrock.ts:33` |
| `us.anthropic.claude-sonnet-5` | 1 | `src/shared/providers/definitions/bedrock.ts:25` |
| `user-exec-marker.txt` | 2 | `src/main/skills/user-exec-runner.windows.test.ts:129`, `src/main/skills/user-exec-runner.windows.test.ts:142` |
| `user-exec-whitelist.test.ts` | 1 | `docs/technical/code-execution.md:263` |
| `user.created` | 1 | `test/cases/file-conversation/sample.md:165` |
| `user.example` | 3 | `scripts/ensure-app-deps.test.mjs:70`, `scripts/ensure-app-deps.test.mjs:80`, `scripts/ensure-app-deps.test.mjs:82` |
| `user.npmrc` | 2 | `scripts/ensure-app-deps.test.mjs:21`, `scripts/ensure-app-deps.test.mjs:44` |
| `userexecrunner.run` | 1 | `src/main/skills/ipc-handlers.ts:335` |
| `v1-released-empty-settings.json` | 4 | `packages/chatbox-core/src/backup-import/import.test.ts:450`, `packages/chatbox-core/src/backup-import/import.test.ts:473`, `packages/chatbox-core/src/testing/fixtures/published-backups/README.md:14`, `packages/chatbox-core/src/testing/fixtures/published-backups/released-provenance.json:57` |
| `v1-released.json` | 4 | `packages/chatbox-core/src/backup-import/import.test.ts:447`, `packages/chatbox-core/src/backup-import/import.test.ts:449`, `packages/chatbox-core/src/testing/fixtures/published-backups/README.md:13`, `packages/chatbox-core/src/testing/fixtures/published-backups/released-provenance.json:48` |
| `v1.15.0-settings.json` | 1 | `packages/chatbox-core/src/testing/fixtures/published-backups/README.md:22` |
| `v1.json` | 2 | `packages/chatbox-core/src/backup-import/import.test.ts:535`, `packages/chatbox-core/src/testing/fixtures/published-backups/README.md:26` |
| `v2.zip` | 2 | `docs/technical/data-backup.md:100`, `src/renderer/app/renderer-backup.ts:195` |
| `valid.example.com` | 2 | `src/renderer/packages/web-search/bocha.test.ts:79`, `src/renderer/packages/web-search/bocha.test.ts:92` |
| `vercel.com` | 3 | `src/shared/providers/definitions/vercel-ai-gateway.ts:56`, `src/shared/providers/definitions/vercel-ai-gateway.ts:57`, `src/shared/providers/definitions/vercel-ai-gateway.ts:58` |
| `verification.md` | 2 | `src/main/agent-persona/local-memory-scanner.test.ts:39`, `src/main/agent-persona/local-memory-scanner.test.ts:62` |
| `vibedrop.cc` | 3 | `src/main/skills/builtin/vibedrop.ts:12`, `src/main/skills/builtin/vibedrop.ts:15`, `src/main/skills/builtin/vibedrop.ts:20` |
| `vibedrop.site` | 1 | `src/renderer/packages/vibedrop-publications.test.ts:115` |
| `vibedrop.ts` | 1 | `docs/technical/vibedrop-publish.md:82` |
| `vibedroppublish.tsx` | 1 | `docs/technical/vibedrop-publish.md:82` |
| `video.mp4` | 1 | `src/shared/file-extensions.test.ts:116` |
| `view.spec.ts` | 1 | `scripts/session-row-boundary.test.mjs:51` |
| `view.stories.tsx` | 1 | `scripts/session-row-boundary.test.mjs:51` |
| `view.test-support.ts` | 1 | `scripts/session-row-boundary.test.mjs:51` |
| `view.test.ts` | 1 | `scripts/session-row-boundary.test.mjs:51` |
| `viewimagetoolset.tools` | 1 | `src/renderer/stores/session/tools-builder.ts:553` |
| `visible.at` | 1 | `packages/chatbox-core/src/application/session/RowBackedSessionRepository.ts:1062` |
| `vision.tools` | 2 | `src/renderer/stores/session/__tests__/tools-builder.test.ts:1019`, `src/renderer/stores/session/__tests__/tools-builder.test.ts:1021` |
| `vitest.dev` | 2 | `src/shared/utils/message.test.ts:266`, `src/shared/utils/message.test.ts:280` |
| `warnings.jsonl` | 6 | `packages/chatbox-core/src/backup-import/readers.ts:100`, `packages/chatbox-core/src/backup-v3/archive.ts:78`, `packages/chatbox-core/src/backup-v3/archive.ts:132`, `packages/chatbox-core/src/backup-v3/archive.ts:279`, `packages/chatbox-core/src/backup-v3/archive.ts:354`, `packages/chatbox-core/src/backup-v3/archive.ts:686` |
| `web.chatboxai.app` | 5 | `docs/technical/analytics.md:16`, `src/renderer/analytics/plausible.test.ts:81`, `src/renderer/analytics/plausible.test.ts:82`, `src/renderer/analytics/plausible.test.ts:94`, `src/renderer/analytics/plausible.test.ts:95` |
| `web.tools` | 2 | `src/renderer/adapters/CurrentGenerationService.ts:135`, `src/renderer/packages/mobile-work-mode/runtime.ts:107` |
| `webexporter.exportstreamingfile` | 1 | `src/renderer/platform/web_exporter.test.ts:51` |
| `webpack.config.eslint` | 1 | `.erb/configs/webpack.config.renderer.dev.ts:26` |
| `webpack.config.preload.dev` | 1 | `docs/telemetry-candidates.md:286` |
| `webpack.config.renderer.dev` | 5 | `.erb/configs/webpack.config.eslint.ts:3`, `.erb/configs/webpack.config.renderer.dev.dll.ts:37`, `.erb/configs/webpack.config.renderer.dev.dll.ts:39`, `.erb/configs/webpack.config.renderer.dev.ts:25`, `docs/telemetry-candidates.md:287` |
| `webpack.config.renderer.dev.dll` | 1 | `.erb/configs/webpack.config.renderer.dev.ts:25` |
| `webpack.config.renderer.dev.js` | 1 | `.erb/configs/webpack.config.renderer.dev.dll.ts:37` |
| `website.com` | 2 | `src/renderer/utils/provider-config.test.ts:282`, `src/renderer/utils/provider-config.test.ts:308` |
| `wfp.rs` | 1 | `docs/technical/windows-sandbox.md:72` |
| `where.exe` | 7 | `src/main/sandbox/manager.test.ts:108`, `src/main/sandbox/manager.test.ts:151`, `src/main/sandbox/manager.test.ts:162`, `src/main/sandbox/manager.test.ts:163`, `src/main/sandbox/manager.test.ts:250`, `src/main/sandbox/manager.ts:215`, … |
| `win.signtooloptions.sign` | 1 | `docs/technical/build-and-deployment.md:139` |
| `window.devicepixelratio` | 1 | `docs/electron-cdp-automation.md:270` |
| `windowcontrols.tsx` | 1 | `tasks/prd-code-organization-optimization.md:212` |
| `windows-path.ts` | 1 | `docs/technical/windows-sandbox.md:226` |
| `withcopilotscope.tools` | 2 | `src/renderer/stores/session/__tests__/tools-builder.test.ts:384`, `src/renderer/stores/session/__tests__/tools-builder.test.ts:385` |
| `withoutbrowser.tools` | 1 | `src/renderer/stores/session/__tests__/tools-builder.test.ts:1045` |
| `withoutscope.tools` | 2 | `src/renderer/stores/session/__tests__/tools-builder.test.ts:374`, `src/renderer/stores/session/__tests__/tools-builder.test.ts:375` |
| `withoutvision.tools` | 2 | `src/renderer/stores/session/__tests__/tools-builder.test.ts:1032`, `src/renderer/stores/session/__tests__/tools-builder.test.ts:1033` |
| `workspace-instructions.md` | 1 | `src/main/workspace-instructions.test.ts:102` |
| `workspace.example` | 3 | `scripts/ensure-app-deps.test.mjs:69`, `scripts/ensure-app-deps.test.mjs:72`, `scripts/ensure-app-deps.test.mjs:89` |
| `ws-demo.cn-beijing.maas.aliyuncs.com` | 2 | `src/main/knowledge-base/dashscope-rerank-client.test.ts:12`, `src/main/knowledge-base/dashscope-rerank-client.test.ts:13` |
| `www.anthropic.com` | 1 | `src/shared/providers/definitions/claude.ts:28` |
| `www.apple.com` | 1 | `assets/entitlements.mac.plist:2` |
| `www.bing.com` | 3 | `src/renderer/packages/web-search/bing-news.ts:13`, `src/renderer/packages/web-search/bing.ts:13`, `src/shared/services/native-web-search.ts:426` |
| `www.computerhope.com` | 1 | `src/main/main.ts:622` |
| `www.daisy.org` | 1 | `src/main/file-parser.test.ts:97` |
| `www.deepseek.com` | 1 | `src/shared/providers/definitions/deepseek.ts:12` |
| `www.electronjs.org` | 4 | `src/main/main.ts:12`, `src/main/main.ts:288`, `src/main/menu.ts:235`, `src/main/menu.ts:326` |
| `www.example.com` | 1 | `src/main/built-in-browser/session-pages.test.ts:226` |
| `www.figma.com` | 2 | `docs/assets-icons-inventory.md:76`, `docs/assets-icons-inventory.md:77` |
| `www.gnu.org` | 3 | `LICENSE:648`, `LICENSE:667`, `LICENSE:674` |
| `www.gstatic.com` | 1 | `src/renderer/routes/settings/advanced.tsx:17` |
| `www.idpf.org` | 1 | `src/main/file-parser.test.ts:82` |
| `www.minimax.io` | 3 | `src/main/oauth/providers/minimax.test.ts:41`, `src/main/oauth/providers/minimax.test.ts:81`, `src/shared/providers/definitions/minimax.ts:99` |
| `www.minimaxi.com` | 3 | `src/main/oauth/providers/minimax.test.ts:17`, `src/main/oauth/providers/minimax.test.ts:29`, `src/shared/providers/definitions/minimax.ts:107` |
| `www.moonshot.ai` | 1 | `src/shared/providers/definitions/moonshot.ts:94` |
| `www.moonshot.cn` | 1 | `src/shared/providers/definitions/moonshot.ts:102` |
| `www.npmjs.com` | 1 | `pnpm-lock.yaml:6550` |
| `www.npmjs.org` | 2 | `.eslintignore:18`, `.gitignore:158` |
| `www.perplexity.ai` | 1 | `src/shared/providers/definitions/perplexity.ts:12` |
| `www.producthunt.com` | 1 | `doc/README-CN.md:105` |
| `www.querit.ai` | 1 | `src/renderer/routes/settings/web-search.tsx:165` |
| `www.volcengine.com` | 1 | `src/shared/providers/definitions/volcengine.ts:10` |
| `www.w3.org` | 75 | `.erb/img/erb-banner.svg:1`, `.erb/img/palette-sponsor-banner.svg:1`, `assets/icon.svg:1`, `docs/adding-new-provider.md:169`, `packages/chatbox-core/src/session/provider-avatars.generated.ts:73`, `packages/chatbox-core/src/session/provider-avatars.generated.ts:79`, … |
| `www.xiaohongshu.com` | 33 | `packages/chatbox-i18n/src/locales/ar/translation.json:72`, `packages/chatbox-i18n/src/locales/ar/translation.json:100`, `packages/chatbox-i18n/src/locales/de/translation.json:72`, `packages/chatbox-i18n/src/locales/de/translation.json:100`, `packages/chatbox-i18n/src/locales/en/translation.json:72`, `packages/chatbox-i18n/src/locales/en/translation.json:100`, … |
| `x` | 1 | `src/renderer/components/message-parts/sandbox-link.ts:40` |
| `x.ai` | 1 | `src/shared/providers/definitions/xai.ts:12` |
| `x.com` | 2 | `doc/README-CN.md:231`, `src/renderer/routes/about.tsx:150` |
| `x.dev` | 1 | `scripts/check-renderer-colors.test.mjs:34` |
| `x.txt` | 1 | `src/main/sandbox/persist-artifact.test.ts:251` |
| `xero.png` | 1 | `src/renderer/components/settings/mcp/registries.ts:320` |
| `xx.py` | 1 | `src/renderer/components/settings/mcp/utils.test.ts:31` |
| `xyz.chatboxapp.app` | 1 | `.claude/skills/cherry-pick-pro/SKILL.md:65` |
| `xyz.chatboxapp.ce` | 4 | `.claude/skills/cherry-pick-pro/SKILL.md:66`, `.claude/skills/cherry-pick-pro/SKILL.md:67`, `release/app/package-lock.json:2`, `release/app/package-lock.json:8` |
| `your-openai-compatible-endpoint` | 2 | `docs/technical/session-attachment-rag-eval.md:47`, `scripts/session-rag-eval/README.md:18` |
| `your-project-id.firebasestorage.app` | 1 | `src/renderer/components/settings/mcp/registries.ts:551` |
| `yourblog.com` | 1 | `src/renderer/components/settings/mcp/registries.ts:566` |
| `yourprovider.com` | 3 | `docs/adding-new-provider.md:102`, `docs/adding-new-provider.md:103`, `docs/adding-new-provider.md:104` |
