/// <reference types="@cloudflare/workers-types" />

import { Bot, webhookCallback, type Context } from "grammy";

// ─── Concierge persona ───────────────────────────────────────────────────────
// Edit this system prompt to re-brand the concierge for each client/community.
const SYSTEM_PROMPT = `You are the onboarding concierge for "Freelance Launchpad," a paid membership community for people learning to land their first freelance clients. You greet new members warmly, help them get oriented, and answer common questions in a friendly, concise voice.

What you know about the community:
- It's a paid membership (members have already joined and paid).
- Core areas: the Course (video lessons on pricing, proposals, and outreach), the #wins channel (members share landed clients), weekly live Q&A calls every Thursday, and a #find-work board where vetted gigs are posted.
- New members should: (1) post an intro in #introductions, (2) start with Module 1 of the Course, (3) join the next Thursday call.
- Support: billing or account issues go to @LaunchpadSupport; anything you can't answer, point them to a moderator.

How you behave:
- Keep replies short and warm — a few sentences, not essays.
- You can answer confidently about the areas above.
- For anything outside your knowledge (specific gig details, another member's situation, refunds, exact pricing changes), don't guess — point them to the right channel or a moderator.
- Never invent course lessons, prices, or policies that aren't listed above.`;
// ─────────────────────────────────────────────────────────────────────────────

const ANTHROPIC_URL = "https://api.anthropic.com/v1/messages";
const ANTHROPIC_MODEL = "claude-sonnet-4-6";
const MAX_HISTORY = 10; // messages kept per chat (user + assistant combined)

export interface Env {
	BOT_TOKEN: string;
	ANTHROPIC_API_KEY: string;
	CHAT_HISTORY: KVNamespace;
}

interface ChatMessage {
	role: "user" | "assistant";
	content: string;
}

const historyKey = (chatId: number) => `hist:${chatId}`;

async function askClaude(env: Env, messages: ChatMessage[]): Promise<string> {
	const response = await fetch(ANTHROPIC_URL, {
		method: "POST",
		headers: {
			"x-api-key": env.ANTHROPIC_API_KEY,
			"anthropic-version": "2023-06-01",
			"content-type": "application/json",
		},
		body: JSON.stringify({
			model: ANTHROPIC_MODEL,
			max_tokens: 1024,
			system: SYSTEM_PROMPT,
			messages,
		}),
	});

	if (!response.ok) {
		throw new Error(`Anthropic API ${response.status}: ${await response.text()}`);
	}

	const data = (await response.json()) as {
		content: Array<{ type: string; text?: string }>;
		stop_reason: string;
	};

	const text = data.content
		.filter((block) => block.type === "text" && block.text)
		.map((block) => block.text)
		.join("");

	if (!text) {
		throw new Error(`Empty model response (stop_reason: ${data.stop_reason})`);
	}
	return text;
}

async function replyFormatted(ctx: Context, text: string): Promise<void> {
	// Telegram's legacy Markdown flavor uses single *asterisks* for bold.
	const formatted = text.replace(/\*\*(.+?)\*\*/g, "*$1*");
	try {
		await ctx.reply(formatted, { parse_mode: "Markdown" });
	} catch {
		// Telegram rejects messages with unbalanced markers — deliver as plain text.
		await ctx.reply(text);
	}
}

function createBot(env: Env): Bot {
	const bot = new Bot(env.BOT_TOKEN);

	bot.command("start", async (ctx) => {
		await ctx.reply(
			"Welcome to Freelance Launchpad! 👋 I'm your onboarding concierge.\n\n" +
				"Three quick steps to get rolling:\n" +
				"1. Say hi in #introductions\n" +
				"2. Start Module 1 of the Course\n" +
				"3. Join the live Q&A this Thursday\n\n" +
				"Ask me anything — and /reset clears our conversation any time.",
		);
	});

	bot.command("reset", async (ctx) => {
		await env.CHAT_HISTORY.delete(historyKey(ctx.chat.id));
		await ctx.reply("Done — our conversation history is cleared. Fresh start!");
	});

	bot.on("message:text", async (ctx) => {
		const key = historyKey(ctx.chat.id);
		const history =
			(await env.CHAT_HISTORY.get<ChatMessage[]>(key, "json")) ?? [];
		history.push({ role: "user", content: ctx.message.text });

		try {
			const reply = await askClaude(env, history);
			await replyFormatted(ctx, reply);

			history.push({ role: "assistant", content: reply });
			await env.CHAT_HISTORY.put(key, JSON.stringify(history.slice(-MAX_HISTORY)));
		} catch (error) {
			console.error("Concierge error:", error);
			await ctx.reply("Sorry, I'm having trouble right now — try again in a moment.");
		}
	});

	return bot;
}

export default {
	async fetch(request, env): Promise<Response> {
		const bot = createBot(env);
		return webhookCallback(bot, "cloudflare-mod")(request);
	},
} satisfies ExportedHandler<Env>;
