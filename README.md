<h1 align="center">
<img src='./doc/statics/icon.png' width='30'>
<span>
    Chatbox
    <span style="font-size:8px; font-weight: normal;">(Community Edition Fork)</span>
</span>
</h1>
<p align="center">
    Your Ultimate AI Copilot on the Desktop. <br />Chatbox is a desktop client for ChatGPT, Claude and other LLMs, available on Windows, Mac, Linux
</p>

---

<p align="center">
  <span style="font-size:18px;"><strong>This is a fork of <a style="text-decoration: none; color: inherit;" href="https://github.com/chatboxai/chatbox" target="_blank">Chatbox</a></strong></span><br/>
  <em>We regularly sync the latest Chatbox version into this repository, but we highly recommend to use and contribute the original repository directly.</em>
</p>
<p align="center">
  <span style="font-size:18px;">
    <a href="https://github.com/chatboxai/chatbox" target="_blank">
      Chatbox Official Repository
    </a>
  </span>
</p>

---
<br/>
<p align="center">
  <a href="./doc/statics/snapshot_light.png">
    <img src="./doc/statics/snapshot_light.png" width="400"/>
  </a>
  <a href="./doc/statics/snapshot_dark.png">
    <img src="./doc/statics/snapshot_dark.png" width="400"/>
  </a>
</p>

---

## Features

Please refer to the upstream Chatbox project for a list of the features: [Chatbox Repository #Features](https://github.com/chatboxai/chatbox#features)

### Features of this Fork repository

**🖼️ Image Editing**
- In addition to Image Generation of the upstream project, you can edit images!
- Usage in the "Image Creator" / "Create Image" tab:
  - After generating an image, simply continue to chat with the LLM to make edits
  - If you attach an image in a new chat, you can edit the attached image right away
  - Chatbox will automatically switch from text-to-image models to image-to-image models when needed
- *Requires an image-to-image model*

**🔒 Removed all Telemetry, while keeping Chatbox AI features as opt-in**
- Privacy and Data-Protection is our first and most important feature!
  - This project has removed ALL telemetry, not limited to Chatbox
  - We also improved security and data-protection (see docs/security-privacy-final-audit-2026-12-05.md and docs/security-assessment.md)
- However, we also think you are the one who should be able to choose
  - That is why Chatbox AI features from the upstream project remain available
  - Other forks have decided to rip out those features entirely, but the Chatbox project is the reason this fork even exists.
  - Thus, all Chatbox features are opt-in. If you create a Chatbox account and login, you opt-in to those features.
  - If you do not login to chatbox, this project will not communicate with Chatbox servers at all
- This project is "Local-first, Online only if you want to". If you want to support this project, please consider creating a Chatbox account. They do a tremendous amount of work and we want to support that, while keeping users protected by default.

**📋 Usability Improvements**
- Added Model Provider configuration Export options
  - Right-click a configured model provider to copy or export the settings (without API keys)
  - Import the model providers again via the Add button
  - This allows you to quickly copy the configuration between your devices!
- Added an "Admin Settings Export" option in the Advanced settings page
  - With this option you can choose which settings you want to export, then import only the selected settings on your other devices without changing the other settings!
  - There is a `import-admin-settings.ps1` script to import the exported settings on other devices
  - This allows you to quickly carry over changed/new settings to your other devices, without having to fully replace the entire configuration on the other device.

**📄 RAG / Document Retrieval**
- Fixed the Embedding and Rerank Model-Integration
- Improved retrieval performance (from 53.9 seconds to 0.85 seconds in my live benchmarks!)
  - This makes retrieval on attached files drastically faster with the default settings
  - Further improvements can be achieved per provider and model by configuring the RAG settings
- Introduced dedicated "Documents / RAG" settings page
  - The settings page allows complete and custom configuration freedom, including configuring: chunk size, chunk overlap, chunk min size target, reranking toggle, search candidate count, attachment and knowledge-base result limits, retrieval size threshold, restore retrieval defaults, embedding batches, parallel processing and concurrency, character threshold, hybrid search and enrichment, rerank batches, candidate/result limits, and answer instructions, and always use full text.
  - Suitable default values were chosen to "just work" with almost every provider.

**📰 Built-In OCR**
- Implemented three built-in OCR tools as an alternative to Chatbox AI
- Local OCR tools:
  - Tesseract OCR (Default)
  - RapidOCR
- Remote OCR tools:
  - Docling Serve (You can setup docling serve on the local machine or on a computer in the network to use this)
- OCR can be configured in the settings page.

## Download / Installation

To build installers locally, clone the repository and run `pnpm run package` or `pnpm run package:all`. Installers for
tagged builds are available as artifacts in the corresponding Actions run. See [Build a fork release in GitHub Actions](#build-a-fork-release-in-github-actions).

Alternatively, the upstream Chatbox repository provides already built installers for all platforms: [Downloads (Chatbox Repository, not this fork!)](https://github.com/chatboxai/chatbox#download)<br/>
For more information for the Chatbox app: [chatboxai.app](https://chatboxai.app/)

## Development / How to Contribute

We welcome contributions from the community! Here's how you can help make Chatbox better:

### KID Fork - "Kingdom of Intelligence for Desktop"

We highly encourage you to contribute directly to the upstream project. If you wish to contribute to this fork, please create any PR towards the branch [`kid/main`](https://github.com/HolzerSebastian/chatbox/tree/kid/main).

### 🐛 Reporting Issues

- Use [GitHub Issues](https://github.com/HolzerSebastian/chatbox/issues) to report bugs or request features
- Before creating a new issue, please search existing issues to avoid duplicates
- Provide detailed information including steps to reproduce, expected behavior, and screenshots if applicable

### 🔧 Pull Requests

1. Fork the repository and create your branch from `kid/main` or `main` (upstream project main branch)
2. Make your changes and ensure the code follows our coding standards
3. Test your changes thoroughly
4. Update documentation if needed
5. Submit a pull request with a clear description of the changes

### 📖 Documentation

- Browse the [KID documentation](docs/index.md).
- Improve README, API documentation, or user guides
- Fix typos or clarify unclear instructions
- Add examples and tutorials

### 🌟 Other Ways to Contribute

- Star the repository to show your support
- Share Chatbox with others
- Answer questions in [GitHub Issues](https://github.com/HolzerSebastian/chatbox/discussions)
- Answer questions in [GitHub Discussions in upstream Chatbox Repository](https://github.com/chatboxai/chatbox/discussions)
- Provide feedback and suggestions

**Thank you for contributing! 🙏**

## Development

### Prerequisites

Before you begin, ensure you have the following installed:

- **Node.js** (v20.x – v22.x) - [Download here](https://nodejs.org/)
- **pnpm** (v10.x or later) - Install via `corepack enable && corepack prepare pnpm@latest --activate`
- **Git** - [Download here](https://git-scm.com/)

### Quick Setup

1. **Clone the repository**
   ```bash
   git clone https://github.com/HolzerSebastian/chatbox.git
   cd chatbox
   ```

2. **Install dependencies**
   ```bash
   pnpm install
   ```

3. **Start development server**
   ```bash
   pnpm run dev
   ```
   The application will start in development mode with hot-reload enabled.

### Build Commands

| Command | Description |
|---------|-------------|
| `pnpm run dev` | Start development server with hot-reload |
| `pnpm run package` | Build and package for current platform |
| `pnpm run package:all` | Build and package for all platforms |
| `pnpm run build` | Build for production without packaging |
| `pnpm run lint` | Run Biome to check code quality |
| `pnpm run test` | Run Vitest test suite |

### Build a fork release in GitHub Actions

The tagged commit's [desktop package manifest](release/app/package.json) sets the upstream base version. Choose the next
hotfix number for that base and push a tag pointing to the commit you want to build. Start at `1` for each new upstream base.

```sh
git tag release/1.25.1/4
git push origin release/1.25.1/4
```

The [Package desktop app workflow](.github/workflows/package-desktop.yml) builds version `1.25.1.4` and uploads the
installers as Actions artifacts. The full tag form `release/1.25.1/1.25.1.4` also works. You can list the tags for a
base with `git tag --list 'release/1.25.1/*'`. Use one tag per release version.

### Development Tips

- Use `pnpm run lint` before committing to ensure code quality
- Follow the existing code style and patterns
- Test your changes on both light and dark themes
- Ensure cross-platform compatibility when making UI changes

### Development launch options

Skip onboarding and open a page with `CHATBOX_SKIP_GUIDE=1 CHATBOX_START_PAGE=/settings pnpm dev`, or pass `--skip-guide --start-page=/settings` after `pnpm exec electron-vite dev --`. Web development also accepts `?skipGuide=1`.

## FAQ

-   [Frequently Asked Questions](./doc/FAQ.md)

### System Requirements

| Platform | Minimum Version | Architecture |
|----------|----------------|--------------|
| Windows | Windows 10 | x64 |
| macOS | macOS 11 (Big Sur) | Intel/Apple Silicon |
| Linux | Ubuntu 20.04+ / AppImage supported distros | x64 |

<!-- <table>
<tr>
<td>
<img src="./dec/../doc/demo_mobile_1.png" alt="App Screenshot" style="box-shadow: 2px 2px 10px rgba(0,0,0,0.1); border: 1px solid #ddd; border-radius: 8px; height: 300px" />
</td>
<td>
<img src="./dec/../doc/demo_mobile_2.png" alt="App Screenshot" style="box-shadow: 2px 2px 10px rgba(0,0,0,0.1); border: 1px solid #ddd; border-radius: 8px; height: 300px" />
</td>
</tr>
</table> -->

### Troubleshooting

**Issue**: `pnpm install` fails
- **Solution**: Ensure you're using pnpm (not npm or yarn) and Node.js version is within the required range. Run `corepack enable` if pnpm is not found.

**Issue**: Build fails on Windows
- **Solution**: Run `pnpm config set script-shell "C:\\Program Files\\git\\bin\\bash.exe"` if using Git Bash

**Issue**: Changes not reflecting in development
- **Solution**: Stop the dev server, delete `node_modules/.vite`, and restart

## License

[LICENSE](./LICENSE)

### Fork

This is a fork of the repository for the Chatbox Community Edition, open-sourced under the GPLv3 license.

The fork is maintained by [sebastianholzer](https://github.com/sebastianholzer). We recommend to use and contribute to the upstream project [Chatbox](https://github.com/chatboxai/chatbox) directly.

## Contact

### For the official Chatbox:
[Email](mailto:hi@chatboxai.com)

### For this fork:
Please use the Github Issues or contact [sebastianholzer](https://github.com/sebastianholzer)
