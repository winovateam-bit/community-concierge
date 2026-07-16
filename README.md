# Community Concierge

A conversational onboarding bot for Telegram communities, powered by Claude. It welcomes new members, answers their questions in a consistent voice, and remembers the conversation — all running serverless on Cloudflare's free tier.

Unlike a scripted FAQ bot, it holds a real back-and-forth: ask a follow-up and it knows what you meant.

## What it does

- Greets new members and orients them (where to start, how things work)
- Answers common questions in a warm, on-brand voice
- Remembers each user's recent conversation, so replies stay in context
- Knows its limits — for anything it shouldn't guess (billing, refunds, another member's situation), it points to a moderator instead of inventing an answer

## Commands

| Command | Does |
|---|---|
| `/start` | Meet the concierge |
| `/reset` | Clear your conversation history |

## How it works

- **grammY** handles the Telegram Bot API over a webhook — the worker only runs when a message arrives
- **Cloudflare Workers** hosts it serverless, with no server to maintain
- **Workers KV** stores each user's last several messages, keyed per chat, so the bot has memory between turns
- **Claude** (Anthropic Messages API) generates the replies, guided by an editable system prompt that defines the community's voice and knowledge

The persona lives in a single `SYSTEM_PROMPT` constant at the top of `src/index.ts` — swapping in a different community's details is a one-block edit, no logic changes.

## Running your own

```bash
npm install
npx wrangler kv namespace create CHAT_HISTORY   # add the id to wrangler.jsonc
npx wrangler secret put BOT_TOKEN               # token from @BotFather
npx wrangler secret put ANTHROPIC_API_KEY       # key from console.anthropic.com
npx wrangler deploy
```

Then point Telegram at your worker: