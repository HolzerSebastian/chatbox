# KID / Chatbox 产品说明

> Last updated: 2026-12

## 产品简介

KID 基于 Chatbox Community Edition。用户可在同一个应用中接入多家 AI 模型服务商，管理多轮对话，并通过知识库、网页搜索和工具扩展增强 AI 的能力。KID 桌面版的安装和平台要求见 [README](../../README.md#system-requirements)。

## 核心功能

| 功能 | 说明 | 详情 |
|------|------|------|
| 多模型支持 | 同时接入 OpenAI、Claude、Gemini、DeepSeek 等 30+ AI 服务商，并支持部分官方 OAuth 登录 | [AI 模型与服务商](../technical/ai-providers.md) |
| 会话管理 | 多会话并行、线程分支、消息分叉、自动命名 | [会话与对话](../technical/session-management.md) |
| 发送后滚动 | 阅读历史时发送：移动端跳到底部，桌面端保持位置 | [发送消息后的滚动位置](./send-scroll-behavior.md) |
| 知识库 | 上传文档让 AI 检索回答，支持 PDF / Word / Markdown 等格式 | [文档与检索设置](../technical/rag-settings.md) |
| 工具与集成 | MCP 工具扩展、网页搜索、文件读取 | [工具与集成](./tools-and-integrations.md) |
| Agent Skills | 遵循 agentskills.io 规范的技能系统，支持全局与会话级启用 | [Agent Skills](../technical/agent-skills.md) |
| Chat 代码执行 | 在聊天对话中执行代码、解析文档、生成可下载文件（桌面端） | [Chat 代码执行](./code-execution.md) |
| 桌面平台 | Windows、macOS 和 Linux 的运行要求 | [系统要求](../../README.md#system-requirements) |
| 智能上下文 | 自动压缩长对话、Token 用量实时估算 | [上下文压缩](../technical/mid-run-compaction.md) · [Token 估算](../token-estimation.md) |

## 目标用户

- **个人用户**：日常使用 AI 助手进行写作、编程、学习、翻译等任务
- **知识工作者**：需要将自有文档与 AI 结合，实现基于文档的问答和分析
- **开发者**：需要灵活切换不同 AI 模型，并通过 MCP 协议扩展 AI 能力
- **团队**：需要在多端使用统一的 AI 工具

## 文档导航

- **本目录**（`docs/product/`）：产品功能说明，面向产品经理、设计师和非技术人员
- **技术文档**（[`docs/technical/`](../technical/index.md)）：系统架构与技术决策，面向工程师
