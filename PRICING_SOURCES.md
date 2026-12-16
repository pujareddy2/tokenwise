# PRICING_SOURCES.md — Official API Pricing Provenance

**Last Checked:** 2026-12-16  
**Research Policy:** Official provider documentation is the single source of truth. Third-party aggregators are never accepted as final pricing evidence. Unavailable or conflicting figures are explicitly tagged `[REQUIRES MANUAL VERIFICATION]`.

---

## OpenAI
- `gpt-6.3-astra` (GPT-6.3 Astra, Flagship, GA): input $8.00 / output $40.00 per 1M tokens (short context ≤272K input); >272K input cliff doubles input to $16.00 and scales output to $60.00–$80.00 `[REQUIRES MANUAL VERIFICATION on exact >272K output rate]`; Fast Mode 2× — https://platform.openai.com/docs/pricing — checked 2026-12-16
  - Prompt caching: write $10.00 (30m) or $20.00 (12h) / read $0.40 per 1M tokens (≤272K); >272K read $0.80 / write $20.00 (30m) — https://platform.openai.com/docs/pricing — checked 2026-12-16
  - Batch API: 50% off standard ($4.00 input / $20.00 output / $0.20 cached read / $5.00 30m write / $10.00 12h write per 1M tokens, 24h window) — https://platform.openai.com/docs/pricing — checked 2026-12-16
- `gpt-6.2-sol` (GPT-6.2 Sol, Mid-tier, GA): input $2.00 / output $10.00 per 1M tokens (≤272K); >272K input $4.00 / output $15.00; Fast Mode 2× — https://platform.openai.com/docs/pricing — checked 2026-12-16
  - Prompt caching: write $2.50 (30m) or $5.00 (12h) / read $0.10 per 1M tokens (≤272K); >272K read $0.20 — https://platform.openai.com/docs/pricing — checked 2026-12-16
  - Batch API: 50% off standard ($1.00 input / $5.00 output / $0.05 cached read / $1.25 30m write / $2.50 12h write per 1M tokens) — https://platform.openai.com/docs/pricing — checked 2026-12-16
- `gpt-6.1-terra` (GPT-6.1 Terra, Mid-tier, GA): batch $0.50 input / $2.50 output per 1M tokens (implied standard $1.00 input / $5.00 output `[REQUIRES MANUAL VERIFICATION on synchronous rate card]`) — https://platform.openai.com/docs/pricing — checked 2026-12-16
  - Prompt caching (Batch table): batch write $0.625 (30m) or $1.25 (12h) / batch read $0.025 per 1M tokens — https://platform.openai.com/docs/pricing — checked 2026-12-16
- `gpt-6-luna` (GPT-6 Luna, Smallest, GA): input $0.10 / output $0.50 per 1M tokens (≤272K); >272K scales 2× input and 1.5× output — https://platform.openai.com/docs/pricing — checked 2026-12-16
  - Prompt caching: read $0.01 per 1M tokens (batch read $0.005); write $0.125 (30m from 2× batch $0.0625) / $0.25 (12h from 2× batch $0.125; one snippet cited $0.25 for 30m `[REQUIRES MANUAL VERIFICATION]`) — https://platform.openai.com/docs/pricing — checked 2026-12-16
  - Batch API: 50% off standard ($0.05 input / $0.25 output / $0.005 cached read per 1M tokens) — https://platform.openai.com/docs/pricing — checked 2026-12-16

---

## Anthropic
- `claude-fable-5-2` (Claude Fable 5.2, Ultra-Flagship, GA): input $8.00 / output $40.00 per 1M tokens (1M context / 128K max output) — https://platform.claude.com/docs/en/about-claude/pricing — checked 2026-12-16
  - Prompt caching: write/read rates for Fable 5.2 not directly observed `[REQUIRES MANUAL VERIFICATION]` — https://platform.claude.com/docs/en/about-claude/pricing — checked 2026-12-16
  - Batch API: 50% off standard input and output (Message Batches API) — https://platform.claude.com/docs/en/about-claude/pricing — checked 2026-12-16
- `claude-opus-5-5` (Claude Opus 5.5, Flagship, GA): input $4.00 / output $20.00 per 1M tokens (1M context / 128K max output; Fast Mode $8.00/$40.00; US-only `inference_geo` adds 1.1×) — https://platform.claude.com/docs/en/about-claude/pricing — checked 2026-12-16
  - Prompt caching: write $5.00 (5m) or $8.00 (1h) / read $0.20 (0.05×) per 1M tokens — https://platform.claude.com/docs/en/about-claude/pricing — checked 2026-12-16
  - Batch API: 50% off standard input ($2.00) and output ($10.00) per 1M tokens; stacks with prompt caching — https://platform.claude.com/docs/en/about-claude/pricing — checked 2026-12-16
- `claude-sonnet-5-5` (Claude Sonnet 5.5, Mid-tier, GA): input $2.00 / output $10.00 per 1M tokens (1M context / 128K max output; US-only `inference_geo` adds 1.1×) — https://platform.claude.com/docs/en/about-claude/pricing — checked 2026-12-16
  - Prompt caching: write $2.50 (5m) or $4.00 (1h) / read $0.10 (0.05×) per 1M tokens — https://platform.claude.com/docs/en/about-claude/pricing — checked 2026-12-16
  - Batch API: 50% off standard input ($1.00) and output ($5.00) per 1M tokens; stacks with prompt caching — https://platform.claude.com/docs/en/about-claude/pricing — checked 2026-12-16
- `claude-haiku-5-5` (Claude Haiku 5.5, Smallest, GA): input $0.10 / output $0.50 per 1M tokens for prompts ≤100K tokens; input $0.50 / output $2.50 per 1M tokens for prompts >100K tokens (1M context / 128K max output) — https://platform.claude.com/docs/en/about-claude/pricing — checked 2026-12-16
  - Prompt caching (≤100K): write $0.125 (5m) or $0.20 (1h) / read $0.01 (0.10×) per 1M tokens; (>100K): write $0.625 (5m) or $1.00 (1h) / read $0.05 per 1M tokens — https://platform.claude.com/docs/en/about-claude/pricing — checked 2026-12-16
  - Batch API: 50% off standard input and output; stacks with prompt caching — https://platform.claude.com/docs/en/about-claude/pricing — checked 2026-12-16

---

## Google Gemini
- `gemini-4-carbon` (Gemini 4 Carbon, Flagship, GA — replaces deprecated `gemini-4-argon`): input $4.00 / output $20.00 per 1M tokens (1,048,576 shared context; output includes thinking tokens; Paid tier) — https://ai.google.dev/gemini-api/docs/pricing — checked 2026-12-16
  - Context caching: Gemini 4 implicit caching provides up to 95% discount on cached tokens above token floor (explicit storage/read exact rate `[REQUIRES MANUAL VERIFICATION]`) — https://ai.google.dev/gemini-api/docs/pricing — checked 2026-12-16
  - Batch API: 50% off standard input and output — https://ai.google.dev/gemini-api/docs/pricing — checked 2026-12-16
- `gemini-4-neon` (Gemini 4 Neon, Flagship, GA): input $3.00 / output $15.00 per 1M tokens (1,048,576 shared context) — https://ai.google.dev/gemini-api/docs/pricing — checked 2026-12-16
  - Context caching: up to 95% implicit discount `[exact read/write rate REQUIRES MANUAL VERIFICATION]` — https://ai.google.dev/gemini-api/docs/pricing — checked 2026-12-16
  - Batch API: 50% off standard input and output — https://ai.google.dev/gemini-api/docs/pricing — checked 2026-12-16
- `gemini-4-hydrogen` (Gemini 4 Hydrogen, Mid-tier, GA): input $1.50 / output $7.50 per 1M tokens (1,048,576 shared context) — https://ai.google.dev/gemini-api/docs/pricing — checked 2026-12-16
  - Context caching: up to 95% implicit discount `[exact read/write rate REQUIRES MANUAL VERIFICATION]` — https://ai.google.dev/gemini-api/docs/pricing — checked 2026-12-16
  - Batch API: 50% off standard input and output — https://ai.google.dev/gemini-api/docs/pricing — checked 2026-12-16
- `gemini-3.8-flash` (Gemini 3.8 Flash, Mid-tier, GA): input $0.75 / output $3.75 per 1M tokens introductory through 2026-12-31; standard $1.50 input / $7.50 output effective 2027-01-01 (1,048,576 context) — https://ai.google.dev/gemini-api/docs/pricing — checked 2026-12-16
  - Context caching: read 0.10× active input rate ($0.075 intro / $0.15 standard); explicit storage fee per hour if explicit TTL used — https://ai.google.dev/gemini-api/docs/pricing — checked 2026-12-16
  - Batch API: 50% off standard input and output — https://ai.google.dev/gemini-api/docs/pricing — checked 2026-12-16
- `gemini-3.1-flash-lite` (Gemini 3.1 Flash-Lite, Smallest, GA): input $0.25 (text/image/video; $0.50 audio) / output $1.50 per 1M tokens (1,048,576 context; output includes thinking tokens) — https://ai.google.dev/gemini-api/docs/pricing — checked 2026-12-16
  - Context caching & Batch API: Gemini 3 family supports 90% cache read discount and 50% Batch discount `[exact Flash-Lite caching & batch table entry REQUIRES MANUAL VERIFICATION]` — https://ai.google.dev/gemini-api/docs/pricing — checked 2026-12-16

---

## Mistral
- `mistral-large-4-0` (`mistral-large-latest`, Mistral Large 4, Flagship, GA): input $0.70 / output $2.10 per 1M tokens (1,000,000 context; EU/US regional endpoints +10%; Priority ~1.75×) `[Note: third-party source listed $1.36/$4.18 — REQUIRES MANUAL VERIFICATION on live Mistral rate card]` — https://mistral.ai/pricing — checked 2026-12-16
  - Prompt caching: write $0 surcharge / read $0.07 (0.10× input) per 1M tokens (64-token block minimum) — https://docs.mistral.ai/ — checked 2026-12-16
  - Batch API: 50% off standard (`POST /v1/batch/jobs`) — https://docs.mistral.ai/ — checked 2026-12-16
- `mistral-small-4-0-26-03` (`mistral-small-latest`, Mistral Small 4, Mid-tier, GA): input $0.15 / output $0.60 per 1M tokens (256,000 context; `$0.60` output seen via secondary corroboration `[REQUIRES MANUAL VERIFICATION]`) — https://mistral.ai/pricing — checked 2026-12-16
  - Prompt caching: `[REQUIRES MANUAL VERIFICATION]` (secondary snippet cited $0.015 read) — https://docs.mistral.ai/ — checked 2026-12-16
  - Batch API: 50% off standard (`POST /v1/batch/jobs`) — https://docs.mistral.ai/ — checked 2026-12-16
- `ministral-3-3b-25-12` (`ministral-3b-latest`, Ministral 3 3B, Smallest, GA): input $0.10 / output $0.10 per 1M tokens (256,000 context) — https://mistral.ai/pricing — checked 2026-12-16
  - Prompt caching & Batch API: `[REQUIRES MANUAL VERIFICATION for Ministral 3 3B specifically]` — https://docs.mistral.ai/ — checked 2026-12-16

---

## DeepSeek
*(Note: DeepSeek retired `deepseek-chat` and `deepseek-reasoner`. Only two active text/multimodal API models exist officially as of 2026-12-16; a separate 3rd smaller DeepSeek API model is unavailable and NOT fabricated.)*
- `deepseek-v4-pro` (DeepSeek-V4-Pro-0813, Flagship, GA): Off-Peak input (cache miss) $0.66 / output $1.98 per 1M tokens; Peak input (cache miss) $1.32 / output $3.96 per 1M tokens (Peak = Mon–Fri 01:00–04:00 & 06:00–10:00 UTC excl. Chinese public holidays; 1,000,000 context / 384K max output) — https://api-docs.deepseek.com/quick_start/pricing — checked 2026-12-16
  - Prompt caching: automatic; write $0 surcharge / cache hit $0.022 (Off-Peak) or $0.044 (Peak) per 1M tokens — https://api-docs.deepseek.com/quick_start/pricing — checked 2026-12-16
  - Batch API: Not supported as a separate Batch API endpoint; DeepSeek recommends scheduling async jobs during Off-Peak hours for a 50% cost reduction — https://api-docs.deepseek.com/quick_start/pricing — checked 2026-12-16
- `deepseek-flash` (DeepSeek-V4.1-Flash-1214, Mid-tier / Fast — serves smallest DeepSeek slot, GA): Off-Peak input (cache miss) $0.15 / output $0.60 per 1M tokens; Peak input (cache miss) $0.30 / output $1.20 per 1M tokens (1,000,000 context / 384K max output) — https://api-docs.deepseek.com/quick_start/pricing — checked 2026-12-16
  - Prompt caching: automatic; write $0 surcharge / cache hit $0.003 (Off-Peak) or $0.006 (Peak) per 1M tokens — https://api-docs.deepseek.com/quick_start/pricing — checked 2026-12-16
  - Batch API: Not supported (use Off-Peak hours for 50% reduction) — https://api-docs.deepseek.com/quick_start/pricing — checked 2026-12-16

---

## Groq (Hosted Open-Weight Models)
*(Note: On Groq's official `console.groq.com/docs/models`, `llama-3.3-70b-versatile` and `llama-3.1-8b-instant` are currently listed as Enterprise/Contact Sales without public list rates, while `openai/gpt-oss-120b` and `openai/gpt-oss-20b` display console rates. Llama 4 Maverick and Scout rates surfaced only via third-party trackers and are marked `[REQUIRES MANUAL VERIFICATION]` rather than treated as official evidence.)*
- `openai/gpt-oss-120b` (OpenAI GPT-OSS 120B on Groq, Flagship Open-Weight, GA): input $0.33 / output $0.71 per 1M tokens per Groq console snippet `[developer-tier vs console rate ($0.15/$0.60) and context window REQUIRE MANUAL VERIFICATION]` — https://console.groq.com/docs/models — checked 2026-12-16
  - Prompt caching: `[REQUIRES MANUAL VERIFICATION]` — https://groq.com/pricing — checked 2026-12-16
  - Batch API: 50% off standard (24h–7d window; **does NOT stack with prompt caching**) — https://console.groq.com/docs/batch — checked 2026-12-16
- `meta-llama/llama-4-maverick-17b-128e-instruct` (Llama 4 Maverick on Groq/Together, Mid-tier Open-Weight, GA): `[OFFICIAL RATE REQUIRES MANUAL VERIFICATION — unverified third-party tracker cited $0.20 in / $0.60 out on Groq]` — https://groq.com/pricing — checked 2026-12-16
  - Batch API: 50% off standard where model is batch-enabled `[verify eligibility]` — https://console.groq.com/docs/batch — checked 2026-12-16
- `openai/gpt-oss-20b` (OpenAI GPT-OSS 20B on Groq, Smallest Open-Weight, GA): input $0.17 / output $0.36 per 1M tokens per Groq console snippet `[developer-tier vs console rate ($0.075/$0.30) and context window REQUIRE MANUAL VERIFICATION]` — https://console.groq.com/docs/models — checked 2026-12-16
  - Batch API: 50% off standard (does NOT stack with prompt caching) — https://console.groq.com/docs/batch — checked 2026-12-16
- `meta-llama/llama-4-scout-17b-16e-instruct` (Llama 4 Scout on Groq/Together, Smallest Llama 4 Open-Weight, GA): `[OFFICIAL RATE REQUIRES MANUAL VERIFICATION — unverified third-party tracker cited $0.11 in / $0.34 out on Groq]` — https://groq.com/pricing — checked 2026-12-16

---

## TODO — Manual Pricing Verification & Sign-Off Table

| Provider | Model (`api_model_id`) | Unverified / Conflicting Field | Official URL to Check | Status |
|---|---|---|---|---|
| OpenAI | `gpt-6.3-astra` | Exact `>272K` long-context output rate (`$60` vs `$80`) | https://platform.openai.com/docs/pricing | `TODO` |
| OpenAI | `gpt-6.1-terra` | Confirm synchronous list rate (`$1.00 / $5.00`) vs 2× batch | https://platform.openai.com/docs/pricing | `TODO` |
| OpenAI | `gpt-6-luna` | Confirm 30m cache write (`$0.125` vs `$0.25`) | https://platform.openai.com/docs/pricing | `TODO` |
| Anthropic | `claude-fable-5-2` | Prompt caching write/read multipliers | https://platform.claude.com/docs/en/about-claude/pricing | `TODO` |
| Google Gemini | `gemini-4-carbon`, `gemini-4-neon`, `gemini-4-hydrogen` | Exact explicit context-cache read & hourly storage fees | https://ai.google.dev/gemini-api/docs/pricing | `TODO` |
| Google Gemini | `gemini-3.1-flash-lite` | Exact cache read/storage & Batch API eligibility | https://ai.google.dev/gemini-api/docs/pricing | `TODO` |
| Mistral | `mistral-large-4-0` | Reconcile `$0.70/$2.10` official snippet vs `$1.36/$4.18` | https://mistral.ai/pricing | `TODO` |
| Mistral | `mistral-small-4-0-26-03`, `ministral-3-3b-25-12` | Confirm Small 4 output/caching & Ministral 3B caching/batch | https://mistral.ai/pricing | `TODO` |
| DeepSeek | *(3rd smaller tier decision)* | Confirm mapping since `deepseek-chat`/`reasoner` are retired | https://api-docs.deepseek.com/quick_start/pricing | `TODO` |
| Groq (Open-Weight) | `openai/gpt-oss-120b`, `openai/gpt-oss-20b`, `llama-4-maverick`, `llama-4-scout` | Confirm official Groq/Together list rates, context windows, and caching | https://console.groq.com/docs/models | `TODO` |
