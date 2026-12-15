/* Pure helpers shared by the phone UI and regression tests. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.AssistantCore=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  class SentenceChunker {
    constructor(){this.pending='';this.since=0;}
    push(text,now=Date.now(),final=false){
      this.pending+=text;if(!this.since&&this.pending)this.since=now;const out=[];
      while(this.pending){
        let cut=0;const re=/[.!?؟\n](?:["')\]]*)(?=\s|$)/g;let m;
        while((m=re.exec(this.pending))){
          const end=m.index+m[0].length;
          if(m[0][0]==='.'&&/\b(?:Mr|Mrs|Ms|Dr|Prof|e\.g|i\.e)$/i.test(this.pending.slice(0,m.index)))continue;
          if(m[0][0]==='.'&&/(?:^|\s)\d{1,3}$/.test(this.pending.slice(0,m.index)))continue;
          if(m[0][0]==='.'&&/\d/.test(this.pending[m.index-1]||'')&&end===this.pending.length&&!final)continue;
          if(end>=12){cut=end;break;}
        }
        if(!cut&&this.pending.length>=160){let k=this.pending.lastIndexOf(' ',160);cut=k>30?k:160;}
        if(!cut&&now-this.since>=1000&&this.pending.trim().length>=12){let k=this.pending.lastIndexOf(' ');cut=k>8?k:0;}
        if(cut && /\d/.test(this.pending) && /[+\u00d7\u00f7=/*\u2212-]/.test(this.pending) && !/[.!?]\s*$/.test(this.pending.slice(0,cut)))cut=0;
        if(!cut&&final)cut=this.pending.length;
        if(!cut)break;
        const piece=this.pending.slice(0,cut).trim();this.pending=this.pending.slice(cut).trimStart();this.since=this.pending?now:0;if(piece)out.push(piece);
      }return out;
    }
  }
  class SSEParser{
    constructor(){this.buffer='';this.decoder=new TextDecoder();this.event=[];}
    push(value,final=false){this.buffer+=typeof value==='string'?value:this.decoder.decode(value||new Uint8Array(),{stream:!final});const lines=this.buffer.split(/\r?\n/);this.buffer=lines.pop();if(final&&this.buffer){lines.push(this.buffer);this.buffer='';}const events=[];for(const line of lines){if(!line){if(this.event.length){events.push(this.event.join('\n'));this.event=[];}}else if(line.startsWith('data:'))this.event.push(line.slice(5).trimStart());}if(final&&this.event.length){events.push(this.event.join('\n'));this.event=[];}return events;}
  }
  function contextMessages(history,system,user,budget=1300){const cost=s=>Math.ceil(String(s).length/3)+8;let used=cost(system)+cost(user);if(used>budget)throw Error('Message is too long for this 2048-token prototype. Shorten it or split it.');const pairs=[];for(let i=history.length-2;i>=0;i-=2){const a=history[i],b=history[i+1];if(a?.role!=='user'||b?.role!=='assistant')continue;const n=cost(a.content)+cost(b.content);if(used+n>budget)break;pairs.unshift({role:'user',content:a.content},{role:'assistant',content:b.content});used+=n;}return[{role:'system',content:system},...pairs,{role:'user',content:user}];}
  const ones='zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' '),tens='zero ten twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
  const ordMap={one:'first',two:'second',three:'third',five:'fifth',eight:'eighth',nine:'ninth',twelve:'twelfth'};
  function words(s){if(s.length>12||(/^0./).test(s))return [...s].map(d=>ones[Number(d)]).join(' ');const n=Number(s);if(n<20)return ones[n];if(n<100)return tens[Math.floor(n/10)]+(n%10?' '+ones[n%10]:'');for(const [v,k] of [[1e9,'billion'],[1e6,'million'],[1000,'thousand'],[100,'hundred']])if(n>=v)return words(String(Math.floor(n/v)))+' '+k+(n%v?' '+words(String(n%v)):'');}
  function ordinalWords(s){const w=words(s);if(!w)return s;const parts=w.split(' '),last=parts.pop();if(ordMap[last])parts.push(ordMap[last]);else if(last.endsWith('y'))parts.push(last.slice(0,-1)+'ieth');else parts.push(last+'th');return parts.join(' ');}
  function normalizeSpeechText(input){return String(input??'').replace(/\b1\/2\b/g,'one half').replace(/\b1\/4\b/g,'one quarter').replace(/\b3\/4\b/g,'three quarters').replace(/\b1\/3\b/g,'one third').replace(/\b2\/3\b/g,'two thirds').replace(/\b(\d+)\s*ml\b/gi,'$1 milliliters').replace(/\b(\d+)\s*kg\b/gi,'$1 kilograms').replace(/\b(\d+)\s*mg\b/gi,'$1 milligrams').replace(/\b(\d+)\s*g\b/g,'$1 grams').replace(/\b(\d+(?:\.\d+)?)\s*kHz\b/gi,'$1 kilohertz').replace(/\b(\d+)(?:st|nd|rd|th)\b/gi,(_,d)=>ordinalWords(d)).replace(/(\d)([A-Za-z])/g,'$1 $2').replace(/([A-Za-z])(\d)/g,'$1 $2').replace(/(\d)\s*\*\s*(?=\d)/g,'$1 times ').replace(/(\d)\s*\/\s*(?=\d)/g,'$1 divided by ').replace(/(\d)\s*-\s*(?=\d)/g,'$1 minus ').replace(/(^|\s)-(\d)/g,'$1negative $2').replace(/>=/g,' greater than or equal to ').replace(/<=/g,' less than or equal to ').replace(/[+\u00d7\u00f7=\u2212^><%&]/g,c=>' '+({'+':'plus','\u00d7':'times','\u00f7':'divided by','=':'equals','\u2212':'minus','^':'to the power of','>':'greater than','<':'less than','%':'percent','&':'and'}[c])+' ').replace(/\b(\d+(?:,\d{3})*)(?:\.(\d+))?\b/g,(_,a,b)=>words(a.replace(/,/g,''))+(b?' point '+[...b].map(x=>ones[Number(x)]).join(' '):'')).replace(/\s+/g,' ').trim();}
  function downsample(samples,rate,target=16000){if(rate===target)return samples;const ratio=rate/target,n=Math.floor(samples.length/ratio),out=new Float32Array(n);for(let i=0;i<n;i++){const a=Math.floor(i*ratio),b=Math.max(a+1,Math.floor((i+1)*ratio));let sum=0;for(let k=a;k<b&&k<samples.length;k++)sum+=samples[k];out[i]=sum/(b-a);}return out;}
  function wav(samples,rate=16000){const b=new ArrayBuffer(44+samples.length*2),v=new DataView(b),str=(p,s)=>{for(let i=0;i<s.length;i++)v.setUint8(p+i,s.charCodeAt(i));};str(0,'RIFF');v.setUint32(4,36+samples.length*2,true);str(8,'WAVE');str(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,rate,true);v.setUint32(28,rate*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);str(36,'data');v.setUint32(40,samples.length*2,true);for(let i=0;i<samples.length;i++)v.setInt16(44+i*2,Math.round(Math.max(-1,Math.min(1,samples[i]))*32767),true);return b;}
  return{SentenceChunker,SSEParser,contextMessages,normalizeSpeechText,downsample,wav};
});
