import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const MiB=2**20,GiB=2**30;
const models=[
  {name:'LFM2.5-1.2B-Instruct',globalLayers:6,kvHeads:8,headDim:64,supportedContext:32768,roundedWeightBytes:731e6,config:'https://huggingface.co/LiquidAI/LFM2.5-1.2B-Instruct/raw/main/config.json',weights:'https://huggingface.co/LiquidAI/LFM2.5-1.2B-Instruct-GGUF/tree/main'},
  {name:'LFM3-1.7B',globalLayers:6,kvHeads:4,headDim:128,slidingLayers:5,slidingWindow:256,supportedContext:262144,roundedWeightBytes:1.10e9,config:'https://huggingface.co/LiquidAI/LFM3-1.7B/raw/main/config.json',weights:'https://huggingface.co/LiquidAI/LFM3-1.7B-GGUF/tree/main'},
  {name:'Qwen3.5-2B',globalLayers:6,kvHeads:2,headDim:256,supportedContext:262144,roundedWeightBytes:1.28e9,recurrentStateBytes:18*16*128*128*4,visionWeightBytes:668e6,config:'https://huggingface.co/Qwen/Qwen3.5-2B/raw/main/config.json',weights:'https://huggingface.co/unsloth/Qwen3.5-2B-GGUF/tree/main'},
  {name:'Qwen3-4B-Instruct-2507',globalLayers:36,kvHeads:8,headDim:128,supportedContext:262144,roundedWeightBytes:2.50e9,config:'https://huggingface.co/Qwen/Qwen3-4B-Instruct-2507/raw/main/config.json',weights:'https://huggingface.co/unsloth/Qwen3-4B-Instruct-2507-GGUF/tree/main'}
];
const tokens=[2048,4096,8192,16384,32768,65536,131072,262144];
const rows=models.map(m=>({...m,bytesPerToken:m.globalLayers*m.kvHeads*m.headDim*4,contexts:tokens.map(n=>{
  const global=n*m.globalLayers*m.kvHeads*m.headDim*4;
  const sliding=(m.slidingLayers||0)*Math.min(n,m.slidingWindow||0)*m.kvHeads*m.headDim*4;
  const kv=global+sliding;
  return{tokens:n,supported:n<=m.supportedContext,globalKVBytes:global,boundedSlidingKVBytes:sliding,kvMiB:kv/MiB,coreResidentBudgetGiB:(m.roundedWeightBytes+kv+(m.recurrentStateBytes||0))/GiB,unboundedSlidingKVAlternativeMiB:(global+n*(m.slidingLayers||0)*m.kvHeads*m.headDim*4)/MiB};
})}));
const r={at:new Date().toISOString(),scope:'Analytical planning estimates, NOT measured model RAM. One sequence, FP16 K and V (2+2 bytes), Q4_K_M rounded file sizes, bounded LFM3 sliding-window cache. Core resident budget includes rounded weight file bytes plus KV; Qwen2 includes a theoretical FP32 recurrent matrix state. It excludes allocator/padding, graph/scratch/batch buffers, extra recurrent snapshots, image activations, draft models, Whisper/Piper/vision services, Chrome, Android, and other apps.',formula:'tokens * global_attention_layers * KV_heads * head_dimension * (bytes_K + bytes_V)',units:'MiB=2^20 bytes, GiB=2^30 bytes; model repository GB is decimal',models:rows};
fs.writeFileSync(path.join(root,'review','context-memory-estimates.json'),JSON.stringify(r,null,2));
console.log('FP16 KV cache (MiB), with model-card support limits:');
for(const n of tokens)console.log(n+' '+rows.map(m=>{const x=m.contexts.find(x=>x.tokens===n);return m.name+': '+(x.supported?x.kvMiB:'unsupported')}).join(' | '));
console.log('Weights + cache core budgets (GiB); runtime overhead excluded:');
for(const m of rows)console.log(m.name+' '+[4096,8192,32768].map(n=>m.contexts.find(x=>x.tokens===n).coreResidentBudgetGiB.toFixed(2)).join(' / '));
