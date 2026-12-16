# Benchmark & Capability Research (`research/benchmark-research.md`)

**Checked Date:** 2026-12-16  
**Purpose:** Document public benchmarks, leaderboards, and official provider guidance used to inform TokenWise quality tiers in `MODEL_TIERS.md` without assuming tier equals price or parameter count.

---

## 1. Public Benchmarks & Leaderboards Surveyed

| Benchmark / Leaderboard | Official URL | Tasks Evaluated | Key Observations (as of 2026-12-16) |
|---|---|---|---|
| **Artificial Analysis (Intelligence Index, Cost-per-Task, Terminal-Bench, AutomationBench)** | https://artificialanalysis.ai/ | Overall reasoning, multi-step agentic execution, verbosity vs. real task cost | Claude Opus 5.5 ranks near the top (~57.6 Intelligence Index) but exhibits high output verbosity, inflating real cost-per-task vs. list rates. GPT-6.3 Astra & GPT-6.1/6.2 Sol balance high capability with lower token output. Gemini 4 Carbon/Neon compete closely on long-horizon tasks. |
| **LMArena (Arena)** | https://lmarena.ai/ | Chat, general instruction following, blind human preference | Evaluates real-world conversational quality and steerability via blind human A/B comparisons; tracks frontier releases across OpenAI, Anthropic, Google, DeepSeek, and Mistral. |
| **LiveBench 2.0** | https://livebench.ai/ | Contamination-free reasoning, coding, math, instruction following | Tracks Gemini 4 Carbon/Neon, GPT-6 series, and Claude 5.5 across dynamic uncontaminated tasks. |
| **SWE-bench Verified** | https://www.swebench.com/ | Real-world repository-level code generation & agentic software engineering | Top frontier setups reach 95–97% resolution rates under agentic harnesses; strongly differentiates frontier coding/agentic models from lightweight models. |
| **LiveCodeBench** | https://livecodebench.github.io/ | Contamination-free algorithmic code generation (LeetCode, AtCoder, Codeforces) | Evaluates GPT-6, Gemini 4, Claude, and DeepSeek-V4/Flash on fresh coding problems; highlights DeepSeek's strong coding price-performance. |
| **BFCL (Berkeley Function Calling Leaderboard)** | https://gorilla.cs.berkeley.edu/leaderboard.html | Structured JSON output, tool calling, function/schema extraction, multi-turn API use | Direct signal for Agentic/multi-step reliability and structured extraction/tool schemas across OpenAI, Claude, Gemini 4, Mistral Large 4, and Llama 4. |
| **GPQA Diamond** | https://arxiv.org/abs/2311.12022 | Expert scientific Q&A and deep reasoning | Frontier GPT-6 iterations reach ~96–97%; separates deep reasoning tiers from fast/small tiers on complex Q&A. |
| **Tau-bench** | https://github.com/sierra-research/tau-bench | Multi-turn conversational agentic workflows with policy & tool constraints | Used alongside BFCL to evaluate real enterprise agent reliability. |

---

## 2. Official Provider Capability Documentation Surveyed

- **OpenAI Models Docs (`https://platform.openai.com/docs/models`):**
  - `gpt-6.3-astra`: Positioned as flagship reasoning, complex coding, native audio/video, and persistent long-horizon agentic model (1.05M context).
  - `gpt-6.2-sol`: Positioned as balanced everyday professional model with tool use, web search, and computer-use execution.
  - `gpt-6-luna`: Positioned for high-volume, low-latency workloads with configurable reasoning effort.
- **Anthropic Models Docs (`https://platform.claude.com/docs/en/about-claude/models/overview`):**
  - `claude-fable-5-2`: Positioned for demanding reasoning & long-horizon agentic work.
  - `claude-opus-5-5`: Positioned for long-running agentic coding and complex knowledge work.
  - `claude-sonnet-5-5`: Positioned as best speed-to-intelligence balance for everyday production tasks.
  - `claude-haiku-5-5`: Positioned specifically for high-volume, latency-sensitive classification and routing.
- **Google Gemini Docs (`https://ai.google.dev/gemini-api/docs/models`):**
  - `gemini-4-carbon`: Strongest reasoning model (replaces deprecated `gemini-4-argon`), shared 1M context, up to 1M long-decode output.
  - `gemini-4-neon`: High steerability frontier execution for production agents.
  - `gemini-4-hydrogen` / `gemini-3.8-flash`: Speed- and efficiency-optimized everyday coding and agentic execution (1M context).
  - `gemini-3.1-flash-lite`: Lightweight high-volume extraction/classification model (1M context).
- **Mistral Docs (`https://docs.mistral.ai/`):**
  - `mistral-large-4-0`: 1T-parameter MoE flagship unifying reasoning, coding, multimodal tool use, finance/cybersecurity workflows (1M context).
  - `mistral-small-4-0-26-03`: Cost-efficient generalist model (256K context).
  - `ministral-3-3b-25-12`: Edge-optimized compact model (256K context).
- **DeepSeek Docs (`https://api-docs.deepseek.com/`):**
  - `deepseek-v4-pro`: Flagship reasoning, deep tool integration, 1M context (text-only; no vision).
  - `deepseek-flash` (`DeepSeek-V4.1-Flash-1214`): Fast long-horizon agent & multimodal vision model (1M context, hybrid CSA/HCA attention, compressed KV cache).
- **Groq / Open-Weight Catalog (`https://console.groq.com/docs/models`):**
  - `openai/gpt-oss-120b`, `openai/gpt-oss-20b`, `meta-llama/llama-4-maverick-17b-128e-instruct`, `meta-llama/llama-4-scout-17b-16e-instruct`: High-throughput open-weight inference; exact task-level scores across all 6 TokenWise task categories were not fully present in retrieved benchmark tables and require manual score extraction before locking final tier thresholds.

---

## 3. Evidence Gaps Requiring Human Review Before Locking Cost-Engine Rules

1. **Classification/Extraction Benchmarks:** Few unified public leaderboards track pure classification F1 or JSON schema extraction precision across all 18+ models simultaneously (BFCL schema adherence covers tool-calling overlap, not general classification accuracy).
2. **Summarisation & RAG/Q&A Groundedness:** Faithfulness/hallucination benchmarks (e.g., Vectara Hughes Hallucination Evaluation Model, FRAMES, RULER long-context needle/RAG) were not retrieved at per-model numeric granularity for Gemini 4, GPT-6, Claude 5.5, Mistral 4, and Llama 4.
3. **Small & Open-Weight Model Task Ceilings:** Whether `claude-haiku-5-5`, `gpt-6-luna`, `gemini-3.1-flash-lite`, `ministral-3-3b-25-12`, `openai/gpt-oss-20b`, or `llama-4-scout-17b` qualify as `mid` (`"good enough is fine"`) on **Summarisation** or **RAG/Q&A** rather than strictly `small` (`"cheapest that works"`) requires empirical evaluation or human benchmark verification.
