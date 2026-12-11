// Stand-in for Firebase AI Logic: answers from the options in the prompt, or fails when window.__aiMode is 'fail'.
export class GoogleAIBackend{}
export function getAI(app, opts){ return { app, opts }; }
export function getGenerativeModel(ai, opts){
  return { async generateContent(prompt){
    window.__aiPrompts = (window.__aiPrompts||[]).concat(prompt);
    await new Promise(r=>setTimeout(r,150));
    if(window.__aiMode==='fail') throw new Error('quota');
    if(prompt.includes('COMMENTS: ')){   // printout summaries: one line per day
      const days=JSON.parse(prompt.split('COMMENTS: ')[1]);
      return { response:{ text:()=> JSON.stringify(Object.fromEntries(Object.entries(days).map(([d,c])=>[d, `Summary of ${c.length} comment${c.length===1?'':'s'}`]))) } };
    }
    const data=JSON.parse(prompt.split('DATA: ')[1].split('\n\nQUESTION:')[0]);
    const ids=data.options.map(o=>o.id), pick=['place:range','tide:shelling','not-a-real-id'].filter(i=>ids.includes(i)||i==='not-a-real-id');
    return { response:{ text:()=> '```json\n'+JSON.stringify({ answer:`Try the driving range near ${data.home}.`, picks:pick })+'\n```' } };
  } };
}
