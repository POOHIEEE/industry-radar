// Adapted from dsh-media-desk/src/industry-radar.js (MIT, see LICENSE).
'use strict'
const group = (items,key) => items.reduce((a,row) => {
  (a[key(row)] ??= []).push(row)
  return a
}, Object.create(null))
const TOPICS = [
  { key: 'aigc', no: 4, name: 'AIGC', ask: '视频、图像、短剧模型和工具，AIGC Agent 流水线', re: /video|视频|短剧|漫剧|drama|film|image gen|生图|seedance|sora|veo|kling|可灵|即梦|runway|pika|动画|配音|tts|voice clone|数字人|avatar/i },
  { key: 'team', no: 5, name: '多 Agent', ask: '多 Agent 编排、自动化，让 Agent 替我干活；含求职与带教、企业落地', re: /multi[- ]?agent|fleet|swarm|orchestrat|autonomous|auto[- ]?loop|team of agents|subagent|一人公司|one[- ]person|solo founder|编排|自动化|面试|求职|简历|招聘|job search|job hunt|resume|career|hiring|interview|培训|带教|enterprise|企业|b2b|落地|广告|营销|advertis|marketing|客服/i },
  { key: 'eval', no: 2, name: '评测', ask: '评测方法、基准、评测工具、轨迹评测', re: /\beval|evaluat|benchmark|leaderboard|评测|基准|榜单|trajector|grader|judge/i },
  { key: 'content', no: 6, name: '内容与分发', ask: '创作工具、平台规则、可转述的海外内容', re: /\bcontent\b|creator|youtube|tiktok|小红书|抖音|b站|podcast|newsletter|\bclips?\b|clipping|剪辑|博主|分发|audience|social media/i },
  { key: 'model', no: 3, name: '模型', ask: '谁更新了、能力往哪走、能不能换上来用', re: /\bmodels?\b|gpt-?\d|claude[- ]?(fable|opus|sonnet|haiku|mythos)|gemini[- ]?\d|deepseek[- ]?[vr]\d|qwen\d|llama[- ]?\d|kimi|minimax|mistral|glm-?\d|gemma|weights|reasoning|multimodal|模型|\bllm\b|fine[- ]?tun|inference|quantiz|gguf|\bmlx\b/i },
  { key: 'agent', no: 1, name: 'Agent', ask: '框架、Harness、策略、记忆和自迭代、编程 Agent', re: /autogpt|react ·|agent|agentic|harness|memory|self[- ]?improv|self[- ]?evol|tool[- ]use|\bmcp\b|skill|planner|context engineering|claude code|codex|cursor|coding|智能体|记忆|自迭代/i },
  { key: 'industry', no: 7, name: '行业大局', ask: '大厂动作、融资、整个行业在关注什么', re: /./ },
]
function topicOf(x) {
  const title = x.title || ''
  const t = TOPICS.slice(0,-1).find(t=>t.re.test(title)) ||
    (/screen agent|computer use|gui agent/i.test(x.text) && TOPICS.find(t=>t.key==='agent')) ||
    TOPICS.find(t=>t.re.test(x.text)) || TOPICS.at(-1)
  return {topic:t.key,topicName:t.name}
}
const BLOCK = /porn|nsfw|uncensored|博彩/i
const clip = (t, n = 180) => String(t ?? '').replace(/\s+/g, ' ').trim().slice(0, n)
const pct = (arr, v) => arr.length ? (arr.filter(x => x < v).length + 0.5 * arr.filter(x => x === v).length) / arr.length : 0

function judgeIndustry(raw, { perTopic = 2, total = 12 } = {}) {
  const seen = new Set(); const all = raw.items.filter(i => !BLOCK.test(i.text ?? '') && i.url && !seen.has(i.url) && seen.add(i.url))
  const bySource = group(all, i => i.source)
  // 「多来源同时提到」只认具体实体：仓库全名、带版本号的模型名；GitHub 各榜算同一类来源
  const kind = src => src.startsWith('GitHub') ? 'GitHub' : src
  const ent = (t, url) => [...new Set([...(String(url).match(/github\.com\/([\w.-]+\/[\w.-]+)/) ? [String(url).match(/github\.com\/([\w.-]+\/[\w.-]+)/)[1].toLowerCase()] : []),
    ...(String(t).match(/\b(?:gpt|claude|gemini|deepseek|qwen|kimi|minimax|glm|llama|gemma|grok|sora|veo|kling|seedance)[- ]?(?:v)?\d[\w.]*/gi) ?? []).map(x => x.toLowerCase().replace(/\s/g, '-'))])]
  const mentions = Object.create(null); for (const i of all) for (const e of ent(i.text, i.url)) (mentions[e] ??= new Set()).add(kind(i.source))
  const items = all.map(i => {
    const text = i.text ?? '', topic = TOPICS.find(t=>t.key===topicOf(i).topic)
    let strength = i.engage === 0 ? 0.2 : i.engage != null ? pct((bySource[i.source] ?? []).map(x => x.engage), i.engage) : i.official ? 0.65 : i.curated ? 0.6 : i.paper ? 0.5 : 0.4
    let why = i.engage != null ? '本批同源热度前 ' + Math.max(1, Math.round((1 - strength) * 100)) + '%' : i.official ? '官方发布' : i.curated ? '精选播客' : i.paper ? '新论文（无热度数据）' : '媒体报道'
    const echo = Math.max(0, ...ent(text, i.url).map(e => mentions[e]?.size ?? 0))
    if (echo >= 2) { strength = Math.min(1, strength + 0.1); why += '，' + echo + ' 类来源同时提到' }
    if (i.source === 'GitHub' && (i.engage ?? 0) < 500) strength = Math.min(strength, 0.75)
    const layer = i.source === '论文' || i.paper || topic.key === 'eval' || (topic.key === 'model' && i.official) ? '理论层' : '应用层'
    return { ...i, text: clip(text, 400), topic: topic.key, topicName: topic.name, layer, strength: Math.round(strength * 100) / 100, why }
  })
  const topics = TOPICS.map(t => { const rows = items.filter(i => i.topic === t.key).sort((a, b) => b.strength - a.strength); return { key: t.key, no: t.no, name: t.name, ask: t.ask, total: rows.length, strong: rows.filter(r => r.strength >= 0.7).length, top: rows.slice(0, 8) } })
  const pool = topics.flatMap(t => t.top.filter(r => r.strength >= 0.6).slice(0, perTopic)).sort((a, b) => (a.layer === b.layer ? 0 : a.layer === '应用层' ? -1 : 1) || b.strength - a.strength).slice(0, total)

  // Keep the strongest project and paper, then diversify the remaining slot.
  const ranked = [...items].sort((a,b)=>b.strength-a.strength)
  const leads = ['GitHub','论文'].map(s=>ranked.find(i=>i.source===s)).filter(Boolean)
  const picked = [...new Set([...leads,...pool,...ranked])].slice(0,3)
  return { items: [...picked,...ranked.filter(x=>!picked.includes(x))], picked }
}
