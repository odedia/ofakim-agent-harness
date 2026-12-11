# How does it actually work? Building an AI agent from scratch

**English** | [עברית](README.he.md)

A slide deck with live demos from a talk at the Ofakim meetup. Each slide adds one building block to the agent, and an "under the hood" panel shows exactly what happens inside: the context window, every turn of the agent loop, the JSON sent to the model, and the raw MCP traffic.

The building blocks, in order: LLM → Reasoning → session memory → long-term memory → Tools → the agent loop → MCP → RAG → AGENTS.md → Skills → Skills served by an MCP server → human in the loop. In the finale, the agent plans the next meetup from topics the audience sent from their phones, and publishes a page.

Written in Java with Spring Boot and Spring AI, against OpenAI. The deck itself is plain HTML, CSS and JavaScript, with no build step. The slides are in Hebrew (right-to-left).

## What you need

- **JDK 21 or newer.** On a Mac: `brew install openjdk`. On Windows and Linux: any JDK 21+ distribution.
- **An OpenAI API key** ([platform.openai.com](https://platform.openai.com/api-keys)). A full run of the finale uses about 25 thousand tokens, which is a few cents.
- **git.**

You don't need to install Maven: the project ships with `mvnw`, which downloads it for you.

## Running it

```bash
git clone https://github.com/odedia/ofakim-agent-harness.git
cd ofakim-agent-harness
export OPENAI_API_KEY=sk-...
./run.sh
```

On Windows (PowerShell):

```powershell
$env:OPENAI_API_KEY = "sk-..."
.\mvnw.cmd spring-boot:run
```

The first run takes a minute or two (downloading dependencies). When you see `Started App`, open:

**http://localhost:8090**

No password is needed on your own machine. The first time you run the RAG slide, the documents are embedded once and cached.

## How to use it

| Key | Action |
|---|---|
| ← / PageDown / Space | Next slide (presentation clickers work even while typing) |
| → / PageUp | Previous slide |
| N | Speaker notes: what to say and do on each slide |
| A | Admin panel: MCP connection, sample submissions, reset |
| F | Full screen |

The arrow keys follow the right-to-left layout: ← moves forward.

- **Explainer videos** (🎬) advance step by step: each click moves one part forward, and PageUp goes back. The ⏯ button switches to continuous playback.
- **Demo slides** have "chips" at the top that turn building blocks on and off (memory, Tools, MCP, RAG…). The side panel has tabs: the context window, the loop, what was sent to the model, and MCP on the wire.
- **The finale needs submissions.** Open http://localhost:8090/join and send a few topics, or press A → "sample submissions" (הגשות לדוגמה).
- **Reset:** A → "reset" (איפוס) clears memory, conversations and published pages.

## Sharing with phones (optional)

For other people to scan a QR code and submit from their phones, you need a public address. The quickest way is a Cloudflare quick tunnel, free and with no account:

```bash
brew install cloudflared      # or from https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/
export DEMO_USER=presenter
export DEMO_PASSWORD='a-good-password'
./run.sh                      # in one terminal
./tunnel.sh                   # in a second terminal: prints an https://xxxx.trycloudflare.com address
```

Through the public address, the deck asks for a username and password, because every model call costs money on your key. Without a password, the QR code only leads to what is open to everyone: `/join` (the submission form) and `/p/...` (pages the agent published). If you don't set `DEMO_PASSWORD`, the password is the key the app prints at startup.

## Telegram (optional)

In the finale, the agent can post a message to a Telegram channel or group, always only after manual approval.

1. In Telegram: @BotFather → `/newbot` → copy the token.
2. Add the bot to the channel or group, with permission to send messages.
3. Create the file `workspace/data/telegram.properties` (it is not tracked by git):
   ```
   token=<the token from BotFather>
   chat=@your_channel
   channelUrl=https://t.me/your_channel
   ```

The default is **rehearsal mode**: nothing is actually sent, you only see the message. To send for real: A → "Telegram: LIVE".

## Environment variables

| Variable | Default | What it is |
|---|---|---|
| `OPENAI_API_KEY` | (required) | Your OpenAI key |
| `AGENT_MODEL` | `gpt-5.4-mini` | The agent's model |
| `BASICS_MODEL` | `gpt-4.1-mini` | The model for the token game (needs logprobs) |
| `EMBEDDING_MODEL` | `text-embedding-3-large` | For RAG. The large one is much better in Hebrew |
| `REASONING_EFFORT` | `none` | How much the agent "thinks". `none` is fast on stage |
| `PUBLIC_URL` | learned from the first request through the tunnel | The address shown in the QR code |
| `DEMO_USER` / `DEMO_PASSWORD` | `presenter` / the printed key | Login through a public address |

## Where each idea lives in the code

Everything is under `src/main/java/dev/ofakim/harness/`:

| Idea | File |
|---|---|
| The agent loop: building the context, Tools, the `while` loop, approvals | `core/Harness.java` |
| Tools (`@Tool`): weather, holidays, time | `tools/LocalTools.java` |
| Session memory / long-term memory | `memory/SessionStore.java`, `memory/LongTermMemory.java` |
| RAG: chunking, embeddings, cosine similarity, the meaning map | `rag/KnowledgeBase.java` |
| Skills and `load_skill` | `skills/SkillRegistry.java`, `skills/SkillTools.java` |
| MCP server (`@McpTool`) | `community/CommunityTools.java` |
| Skills over MCP, server side (SEP-2640) | `community/CommunitySkills.java`, `community/McpGatewayFilter.java` |
| Skills over MCP, client side, with sha256 check | `mcp/McpSkillsClient.java` |
| MCP client → Spring AI Tools | `mcp/McpConnection.java` |
| Human in the loop (`ask_user`, approval) | `core/AskUserTool.java`, `core/Approvals.java` |
| Telegram, with the safeguards in code | `community/Telegram.java` |
| The "what is an LLM" slides | `web/LlmBasicsController.java` |

The agent's own files live in `workspace/`: `AGENTS.md`, `memory/MEMORY.md`, `skills/` (local Skills), `community-skills/` (Skills served by the MCP server), and `docs/` (the RAG knowledge base). The documents in `docs/` are demo data: change them for your own community.

A few notes:
- The MCP server runs in the same app, on `/mcp` (stateless streamable HTTP). The harness connects to it over real HTTP, like any remote server. You can also connect Claude Desktop or any other MCP client to it.
- The MCP Java SDK doesn't support the Skills extension yet, so `McpGatewayFilter` adds `skills/list` and `skills/get` itself.
- Everything created at runtime (submissions, passwords, the Telegram token, caches) is stored in `workspace/data/`, which is not tracked by git.

## 🤖 A prompt for your AI agent

Don't feel like doing it yourself? Copy this into Claude Code, Codex, Cursor or any other coding agent:

```text
I want to run a demo project on this computer: a Hebrew slide deck with a live AI agent,
written in Java (Spring Boot + Spring AI). Repo: https://github.com/odedia/ofakim-agent-harness

Please:
1. Clone the repo into a folder of your choice and read README.md.
2. Check that JDK 21 or newer is installed (java -version). If it isn't, tell me which
   command you'd use to install it for my OS, and ask me before installing anything.
3. Check that OPENAI_API_KEY is set in my environment. If it isn't, ask me to set it
   myself in my terminal. Never ask me to paste the key into the chat, and never write
   it into a file in the repo.
4. Start the app with ./run.sh (on Windows: mvnw.cmd spring-boot:run), in the background,
   and wait until the log says "Started App".
5. Open http://localhost:8090 for me, or tell me to open it.
6. Explain briefly how to move between slides (PageDown / arrows, N for speaker notes,
   A for the admin panel), and that the finale needs a few submissions from
   http://localhost:8090/join or the "sample submissions" button in the admin panel.
7. Then give me a short tour of the code: where the agent loop is (core/Harness.java),
   and how Tools, memory, RAG, MCP and Skills are added on top of it.

Don't change any code unless I ask. If something fails, show me the error and
suggest a fix before applying it.
```

## License and credits

Built for the talk "How does it actually work? Building an AI agent from scratch" at the Ofakim meetup, by Oded. Licensed under [Apache 2.0](LICENSE).
