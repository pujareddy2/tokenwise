# MODEL_TIERS.md — Quality Tiers by Task Type

**Last Checked:** 2026-12-16  
**Companion Research:** [research/benchmark-research.md](./research/benchmark-research.md) and [PRICING_SOURCES.md](./PRICING_SOURCES.md)

### Tier Definitions (Mapped to TokenWise Quality Requirements)
- **`frontier`:** Satisfies `"must stay frontier"`, `"good enough is fine"`, and `"cheapest that works"`. Reserved for models backed by top-tier reasoning, coding, or agentic leaderboard performance.
- **`mid`:** Satisfies `"good enough is fine"` and `"cheapest that works"`. Suitable for balanced production workloads where marginal frontier reasoning gains do not justify 2×–8× higher token cost.
- **`small`:** Satisfies `"cheapest that works"` only. Optimized for high-volume, simple, or latency-sensitive tasks; not recommended when the user demands frontier or balanced production quality unless task-specific benchmarks prove parity.

> **Evaluation Rule:** Placements are **not** assigned automatically from price or parameter count. Where retrieved public benchmarks lacked direct task-specific scores for a model, the placement is explicitly marked **`Requires Human Review`**.

---

## 1. Chat

**Primary Evidence:** LMArena blind human preference ([lmarena.ai](https://lmarena.ai/)), Artificial Analysis Intelligence Index ([artificialanalysis.ai](https://artificialanalysis.ai/)), and LiveBench 2.0 ([livebench.ai](https://livebench.ai/)).

| Model (`api_model_id`) | Quality Tier | Evidence / Citation | Judgment & Review Notes |
|---|---|---|---|
| `gpt-6.3-astra` | `frontier` | Artificial Analysis & LiveBench 2.0; OpenAI flagship docs ([platform.openai.com](https://platform.openai.com/docs/models)) | Top-tier conversational reasoning & steerability. |
| `claude-fable-5-2` | `frontier` | Anthropic flagship positioning ([platform.claude.com](https://platform.claude.com/docs/en/about-claude/models/overview)) | Ultra-frontier reasoning tier; `Requires Human Review` on exact LMArena Elo vs. Opus 5.5. |
| `claude-opus-5-5` | `frontier` | Artificial Analysis (~57.6 Intelligence Index); Anthropic docs | Leading intelligence; note high output verbosity increases real cost-per-turn. |
| `gemini-4-carbon` | `frontier` | LiveBench 2.0 & Artificial Analysis; Google Gemini 4 docs ([ai.google.dev](https://ai.google.dev/gemini-api/docs/models)) | Google's highest-capability reasoning/chat tier. |
| `gemini-4-neon` | `frontier` | LiveBench 2.0 & Gemini 4 docs | Frontier-level steerability and fast chat execution. |
| `mistral-large-4-0` | `frontier` | Mistral Large 4 MoE release & Artificial Analysis tracking ([mistral.ai](https://mistral.ai/)) | `Requires Human Review` on exact LMArena gap vs. GPT-6.3/Opus 5.5; placed `frontier` for 1T-param MoE general capability. |
| `deepseek-v4-pro` | `frontier` | DeepSeek-V4 series docs ([api-docs.deepseek.com](https://api-docs.deepseek.com/)) | `Requires Human Review` for exact LMArena chat rank; placed `frontier` on flagship reasoning architecture. |
| `gpt-6.2-sol` | `mid` | OpenAI everyday professional positioning & Artificial Analysis cost-per-task | Strong speed/cost/quality balance for general chat. |
| `gpt-6.1-terra` | `mid` | OpenAI platform model tiering | `Requires Human Review` on independent LMArena placement. |
| `claude-sonnet-5-5` | `mid` | Anthropic docs ("best combination of speed and intelligence") | Strong default production chat tier (watch output verbosity). |
| `gemini-4-hydrogen` | `mid` | Google Gemini 4 docs (speed/efficiency optimized) | Placed `mid` based on official everyday execution positioning. |
| `gemini-3.8-flash` | `mid` | Google Gemini docs | `Requires Human Review` on LMArena parity vs. `gemini-4-hydrogen`. |
| `deepseek-flash` | `mid` | DeepSeek-V4.1-Flash docs (hybrid attention, multimodal) | Placed `mid` rather than `small` due to long-horizon reasoning capabilities; `Requires Human Review`. |
| `mistral-small-4-0-26-03` | `mid` | Mistral docs ("cost-efficient generalist") | `Requires Human Review` against LMArena scores. |
| `meta-llama/llama-4-maverick-17b-128e-instruct` | `mid` | Together/Groq catalog & MoE instruct capability | `Requires Human Review` for direct LMArena Elo score. |
| `gpt-6-luna` | `small` | OpenAI high-volume/lightweight docs | High-volume chat; not for frontier nuance. |
| `claude-haiku-5-5` | `small` | Anthropic docs (latency-sensitive tasks) | Fast/cheap chat; placed `small` pending conversational Elo check. |
| `gemini-3.1-flash-lite` | `small` | Google AI Studio lightweight tier docs | Intended for simple, high-throughput chat. |
| `ministral-3-3b-25-12` | `small` | Mistral edge-model docs | Edge-sized conversational capability. |
| `openai/gpt-oss-120b` | `Requires Human Review` | Groq console model list ([console.groq.com](https://console.groq.com/docs/models)) | Lacks retrieved LMArena/Artificial Analysis chat score (`mid` candidate). |
| `openai/gpt-oss-20b` | `small` (provisional) | Groq console model list | `Requires Human Review` on chat quality threshold. |
| `meta-llama/llama-4-scout-17b-16e-instruct` | `Requires Human Review` | Groq/Together catalog | `Requires Human Review` on chat preference benchmarks. |

---

## 2. Classification / Extraction

**Primary Evidence:** BFCL structured function-calling reliability ([gorilla.cs.berkeley.edu](https://gorilla.cs.berkeley.edu/leaderboard.html)), OpenAI/Anthropic/Mistral structured JSON docs, and Anthropic explicit Haiku 5.5 positioning for *"classification and routing"*.

> **Judgment Note:** Structured classification and schema extraction saturate much earlier than open-ended reasoning. However, unified public F1 leaderboards across all 2026 models were **not** available in retrieved sources; smaller models marked below should be validated with a 50-sample eval before production migration.

| Model (`api_model_id`) | Quality Tier | Evidence / Citation | Judgment & Review Notes |
|---|---|---|---|
| `gpt-6.3-astra`, `claude-fable-5-2`, `claude-opus-5-5`, `gemini-4-carbon`, `gemini-4-neon`, `mistral-large-4-0`, `deepseek-v4-pro` | `frontier` | BFCL tool/schema benchmarks & flagship docs | Frontier-grade accuracy, typically over-provisioned for simple classification. |
| `gpt-6.2-sol`, `gpt-6.1-terra`, `claude-sonnet-5-5`, `gemini-4-hydrogen`, `gemini-3.8-flash`, `mistral-small-4-0-26-03`, `deepseek-flash`, `llama-4-maverick` | `mid` | BFCL & vendor JSON/structured output docs | Strong structured JSON adherence at mid-tier cost; `Requires Human Review` on domain-specific edge cases. |
| `claude-haiku-5-5` | `mid` *(provisional)* | Anthropic docs explicitly cite `"classification, routing"` as primary use case | Elevated to `mid` for classification/extraction based on vendor specialization; `Requires Human Review` via user eval. |
| `gpt-6-luna`, `gemini-3.1-flash-lite` | `small` *(provisional)* | OpenAI high-volume & Google Flash-Lite extraction docs | Strong candidates for `"cheapest that works"` on classification; `Requires Human Review` before recommending for `"good enough"` multi-field extraction. |
| `ministral-3-3b-25-12`, `openai/gpt-oss-120b`, `openai/gpt-oss-20b`, `llama-4-scout` | `Requires Human Review` | Catalog & BFCL overview | No retrieved schema-extraction accuracy scores. |

---

## 3. Summarisation

**Primary Evidence:** Long-context window specs (256K–1M tokens across [platform.openai.com](https://platform.openai.com/docs/models), [platform.claude.com](https://platform.claude.com/docs/en/about-claude/models/overview), [ai.google.dev](https://ai.google.dev/gemini-api/docs/models), [docs.mistral.ai](https://docs.mistral.ai/), [api-docs.deepseek.com](https://api-docs.deepseek.com/)), plus LiveBench language/reasoning evaluations.

> **Judgment Note:** Public summarisation faithfulness benchmarks (e.g., SummEval / HHEM) for late-2026 model releases were **not** retrieved directly. All non-flagship summarisation placements below carry `Requires Human Review` flags.

| Model (`api_model_id`) | Quality Tier | Evidence / Citation | Judgment & Review Notes |
|---|---|---|---|
| `gpt-6.3-astra`, `claude-fable-5-2`, `claude-opus-5-5`, `gemini-4-carbon`, `gemini-4-neon`, `mistral-large-4-0`, `deepseek-v4-pro` | `frontier` | 1M context specs + LiveBench 2.0 / Artificial Analysis | High instruction fidelity for dense, multi-document or compliance-sensitive summarisation. |
| `gpt-6.2-sol`, `claude-sonnet-5-5`, `gemini-4-hydrogen`, `gemini-3.8-flash`, `deepseek-flash` | `mid` | 1M context specs + everyday knowledge-work positioning | Balanced cost/fidelity for standard meeting, ticket, or document summaries; `Requires Human Review` for hallucination rates. |
| `mistral-small-4-0-26-03`, `gpt-6.1-terra`, `llama-4-maverick` | `Requires Human Review` | 256K–1M context specs | Candidate `mid` tier for summarisation, pending factual-consistency benchmark verification. |
| `gpt-6-luna`, `claude-haiku-5-5`, `gemini-3.1-flash-lite`, `ministral-3-3b-25-12`, `openai/gpt-oss-120b`, `openai/gpt-oss-20b`, `llama-4-scout` | `Requires Human Review` | High-volume / edge docs | `small` tier provisionally for short-doc drafts; verify factual faithfulness before replacing mid/frontier summarizers. |

---

## 4. Code Generation

**Primary Evidence:** SWE-bench Verified ([swebench.com](https://www.swebench.com/)), LiveCodeBench ([livecodebench.github.io](https://livecodebench.github.io/)), Terminal-Bench / Artificial Analysis ([artificialanalysis.ai](https://artificialanalysis.ai/)), and official coding model cards.

| Model (`api_model_id`) | Quality Tier | Evidence / Citation | Judgment & Review Notes |
|---|---|---|---|
| `gpt-6.3-astra` | `frontier` | OpenAI Codex / coding docs + LiveBench 2.0 / Artificial Analysis | Premier multi-file coding and math reasoning. |
| `claude-opus-5-5` | `frontier` | Anthropic docs ("long-running agentic coding") + Artificial Analysis | Top-tier code intelligence; watch high output token verbosity. |
| `claude-fable-5-2` | `frontier` | Anthropic flagship reasoning/coding docs | Ultra-frontier hard debugging & architecture. |
| `gemini-4-carbon` | `frontier` | Google docs ("complex software engineering") + LiveBench 2.0 | Frontier coding & long-context repo analysis. |
| `gemini-4-neon` | `frontier` | Google coding/agent benchmarks (LiveBench 2.0) | Strong frontier execution & coding steerability. |
| `deepseek-v4-pro` | `frontier` | DeepSeek-V4 coding/reasoning architecture + LiveCodeBench tracking | Strong coding price-performance frontier contender; `Requires Human Review` on SWE-bench Verified parity vs. Astra/Opus 5.5. |
| `mistral-large-4-0` | `frontier` *(provisional)* | Mistral Large 4 unified coding release ([mistral.ai](https://mistral.ai/)) | `Requires Human Review` for exact LiveCodeBench / SWE-bench score. |
| `gpt-6.2-sol` | `mid` | OpenAI everyday coding positioning | Reliable PR/function generation at 4× lower cost than Astra. |
| `claude-sonnet-5-5` | `mid` | Anthropic docs + Artificial Analysis | Strong everyday coding & refactoring balance. |
| `gemini-4-hydrogen` | `mid` | Google docs ("speed & efficiency optimized for everyday coding") | Explicit vendor coding mid-tier. |
| `gemini-3.8-flash` | `mid` | Google docs ("long-horizon software engineering") | Strong cost/latency coding option. |
| `deepseek-flash` | `mid` | DeepSeek-V4.1-Flash + LiveCodeBench efficiency | High code-per-dollar ratio; `Requires Human Review` on complex multi-file edits. |
| `gpt-6.1-terra`, `mistral-small-4-0-26-03`, `llama-4-maverick`, `openai/gpt-oss-120b` | `Requires Human Review` | Vendor catalogs | Need verified LiveCodeBench / HumanEval+ scores before assigning `mid` vs. `small` for code generation. |
| `gpt-6-luna`, `claude-haiku-5-5`, `gemini-3.1-flash-lite`, `ministral-3-3b-25-12`, `openai/gpt-oss-20b`, `llama-4-scout` | `small` | Lightweight/high-volume specs | Suitable only for simple boilerplate/autocomplete (`"cheapest that works"`), not multi-file codegen. |

---

## 5. RAG / Q&A

**Primary Evidence:** GPQA Diamond (expert Q&A), 256K–1.05M context windows, long-context pricing stability, and vendor grounded-Q&A docs.

> **Judgment Note:** Dedicated RAG retrieval-groundedness benchmarks (e.g., FRAMES, Faithfulness) were **not** retrieved per model. Placements combine GPQA reasoning + context capacity and mark unverified models for human review.

| Model (`api_model_id`) | Quality Tier | Evidence / Citation | Judgment & Review Notes |
|---|---|---|---|
| `gpt-6.3-astra` | `frontier` | GPQA Diamond (~96–97% GPT-6 family) + 1.05M context | Note 272K input pricing cliff doubles cost on large RAG contexts. |
| `claude-fable-5-2`, `claude-opus-5-5` | `frontier` | 1M context at flat token rate (no 272K cliff) + Artificial Analysis | Advantageous for 272K–1M RAG prompts due to flat pricing + 0.05× cache reads. |
| `gemini-4-carbon`, `gemini-4-neon` | `frontier` | 1.05M shared context + Gemini implicit caching | High reasoning over massive retrieved corpora. |
| `deepseek-v4-pro`, `mistral-large-4-0` | `frontier` *(provisional)* | 1M context + automatic/prefix caching | Strong RAG economics; `Requires Human Review` on hallucination rate under noisy retrieval. |
| `gpt-6.2-sol`, `claude-sonnet-5-5`, `gemini-4-hydrogen`, `gemini-3.8-flash`, `deepseek-flash` | `mid` | 1M context + prompt caching support | Practical default for grounded customer support / knowledge-base Q&A. |
| `claude-haiku-5-5` | `small` | 1M context, **100K prompt-length price cliff (5× jump)** | Cheap for short-chunk RAG (`≤100K`), but 5× cliff at `>100K` erodes savings on huge contexts. |
| `gpt-6-luna`, `gemini-3.1-flash-lite`, `mistral-small-4-0-26-03`, `ministral-3-3b-25-12`, `openai/gpt-oss-120b`, `openai/gpt-oss-20b`, `llama-4-maverick`, `llama-4-scout` | `Requires Human Review` | Context & catalog specs | Require grounded-Q&A citation accuracy evaluation before tier lock. |

---

## 6. Agentic / Multi-Step

**Primary Evidence:** BFCL ([gorilla.cs.berkeley.edu](https://gorilla.cs.berkeley.edu/leaderboard.html)), Tau-bench, Terminal-Bench & AutomationBench ([artificialanalysis.ai](https://artificialanalysis.ai/)), SWE-bench Verified ([swebench.com](https://www.swebench.com/)), and official agentic model docs.

| Model (`api_model_id`) | Quality Tier | Evidence / Citation | Judgment & Review Notes |
|---|---|---|---|
| `gpt-6.3-astra` | `frontier` | Artificial Analysis Terminal-Bench / AutomationBench + OpenAI persistent agent docs | Built for multi-hour / multi-step autonomous execution. |
| `claude-fable-5-2`, `claude-opus-5-5` | `frontier` | Anthropic docs ("long-horizon agentic work") + Artificial Analysis | Top agentic planning; monitor token verbosity in loops. |
| `gemini-4-carbon`, `gemini-4-neon` | `frontier` | Google docs ("multi-step agentic workflows" / "production agents") + LiveBench 2.0 | High steerability & 1M context for multi-turn tool trajectories. |
| `mistral-large-4-0` | `frontier` *(provisional)* | Mistral Large 4 multimodal tool-use release ([mistral.ai](https://mistral.ai/)) | `Requires Human Review` for exact Tau-bench / AutomationBench score. |
| `deepseek-v4-pro` | `frontier` *(provisional)* | DeepSeek-V4 deep tool integration docs | `Requires Human Review` on multi-turn agentic error recovery. |
| `gpt-6.2-sol`, `claude-sonnet-5-5`, `gemini-4-hydrogen`, `gemini-3.8-flash`, `deepseek-flash` | `mid` | Vendor agent/tool docs + BFCL tool use | Suitable for bounded 2–5 step workflows (`"good enough is fine"`). |
| `meta-llama/llama-4-maverick-17b-128e-instruct` | `Requires Human Review` | BFCL Llama 4 tracking | Candidate `mid` tool-calling model; requires Tau-bench verification. |
| `gpt-6-luna`, `claude-haiku-5-5`, `gemini-3.1-flash-lite`, `mistral-small-4-0-26-03`, `ministral-3-3b-25-12`, `openai/gpt-oss-120b`, `openai/gpt-oss-20b`, `llama-4-scout` | `small` *(or `Requires Human Review`)* | Lightweight/edge specs | Not recommended for long-horizon agentic loops without strict guardrails; `small` tier suitable only as a routed sub-step or simple tool router. |
