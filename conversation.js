import {cues} from './cues.js';

export function pickLines(lessons, progress, now = Date.now()) {
  const bank = lessons.filter(l => l.kind === 'sentence');
  const rows = bank.flatMap(l => l.items.map((item,index) => {
    const card = progress.memory?.[l.id + ':' + index];
    const due = Date.parse(card?.due);
    const late = due <= now;
    const rank = late && card.focus ? 0 : late ? 1 : card?.focus ? 2 : 3;
    return {id:l.id,index,topic:l.topic,prompt:cues[l.id][index],...item,rank,due,
      reason:['到期重点','到期复习','重点巩固','配套练习'][rank]};
  }));
  const chosen = rows.filter(r => r.rank < 3).sort((a,b) => a.rank-b.rank || a.due-b.due).slice(0,3);
  const starter=['save-time','on-foot','on-time'];
  const priority = r => chosen.some(x=>x.topic===r.topic) ? -1 :
    starter.includes(r.id)&&r.index===0 ? starter.indexOf(r.id) : 4;
  const fill=rows.filter(r=>r.rank===3).sort((a,b)=>priority(a)-priority(b));
  for(const r of fill){
    if(chosen.length>=3)break;
    if(!chosen.some(x=>x.id===r.id))chosen.push(r);
  }
  return chosen;
}

export function conversation(el,{lessons,esc,save,ready}) {
  let latest={},lines=[],step=-1,shown=false,busy=false,pending=null,playing=false;
  let generation=0, timer, note='', answers=[];
  const synth=window.speechSynthesis;
  const audio=!!synth && typeof window.SpeechSynthesisUtterance==='function';
  function stop(){
    generation++;
    clearTimeout(timer);
    if(playing)synth?.cancel();
    playing=false;
  }
  function listen(sequence){
    stop();
    const id=generation;
    playing=true;
    note='';
    function fallback(){
      if(id!==generation)return;
      stop();note='语音暂不可用，可看文字分角色跟读。';draw();
    }
    function speak(i){
      if(id!==generation)return;
      if(!sequence[i]){stop();draw();return;}
      try{
        const {text,line}=sequence[i];
        draw(line);
        const u=new SpeechSynthesisUtterance(text);
        u.lang='en-US';u.rate=.91;
        u.onend=()=>{if(id===generation){clearTimeout(timer);timer=setTimeout(()=>speak(i+1),480)}};
        u.onerror=fallback;
        timer=setTimeout(fallback,22000);
        synth.speak(u);
      }catch{fallback()}
    }
    speak(0);
  }
  const btn=(action,label,main=false)=>`<button type="button" data-convo="${action}" class="${main?'speak-main':''}" ${busy?'disabled':''}>${label}</button>`;
  function draw(active=-1){
    const end=step>=lines.length;
    const line=lines[step];
    const count=lines.filter(l=>l.rank<3).length;
    const header=`<div class="convo-top"><strong>三句接话</strong><span>${step<0?'口语复习':end?'完成 3 / 3':'第 '+(step+1)+' / 3 轮'}</span></div>`;
    const play=audio?btn(playing?'stop':end?'all':'listen',playing?'停止朗读':end?'整段回放':shown?'听这一轮':'听提问'):'';
    if(step<0){
      el.innerHTML=header+`<div class="convo-intro"><div><p>${count?count===3?'三句都来自你的到期或重点记录。':count+' 句来自复习记录，其余用配套句补足。':'先用三句配套练习热身，有到期或重点句时优先复习。'}</p><small>听英文提问，自己接话，再核对参考句。无需打开麦克风。</small></div>${btn('start','开始对话 →',true)}</div>`;
      return;
    }
    const labels={again:'再练',hard:'有点难',good:'想起来了',skip:'未记录'};
    const body=end?`<div class="convo-log">${lines.map((l,i)=>`<div class="${i===active?'reading':''}"><small>0${i+1} · ${esc(l.topic)} · ${labels[answers[i]]}</small><p lang="en">${esc(l.prompt)}</p><b lang="en">${esc(l.en)}</b></div>`).join('')}</div><div class="convo-tools">${play}${btn('repeat','重练这三句')}${btn('close','收起')}</div>`:
    `<div class="convo-track">${lines.map((l,i)=>`<span class="${i<=step?'filled':''}"></span>`).join('')}</div>
    <small>${esc(line.topic)}　·　${line.reason}</small>
    <div class="convo-q" lang="en">${esc(line.prompt)}</div>
    <div class="convo-a"><small>轮到你</small><p>${esc(line.zh)}</p>${shown?`<b lang="en">${esc(line.en)}</b>`:''}</div>
    <div class="convo-tools">${play}${shown?'':btn('show','核对参考句',true)}
    ${shown&&ready()&&!pending?['again','hard','good'].map(x=>btn(x,labels[x],x==='good')).join(''):''}
    ${pending?btn('retry','重试保存'):''}${btn('skip','不记进度，继续')}${btn('close','退出')}</div>
    <small>${busy?'正在保存…':!ready()?'未同步，仅练习。':shown?'选择熟练度会同步到原复习记录。':'先自己说，再核对。'}</small>`;
    el.innerHTML=header+body+`<p role="status">${esc(note||(!audio?'当前浏览器不支持朗读，可以看文字练习。':''))}</p>`;
  }
  function focus(){
    draw();
    el.focus({preventScroll:true});
    el.scrollIntoView({block:'nearest',behavior:'instant'});
  }
  function reset(){
    stop();step=-1;shown=false;pending=null;answers=[];note='';busy=false;
  }
  el.addEventListener('click',async e=>{
    const action=e.target.closest('[data-convo]')?.dataset.convo;
    if(!action||busy)return;
    stop();note='';
    if(action==='close'){reset();lines=pickLines(lessons,latest);focus();return}
    if(action==='start'||action==='repeat'){reset();step=0;focus();return}
    if(action==='stop'){draw();return}
    if(action==='show'){shown=true;focus();return}
    if(action==='listen'||action==='all'){
      const pairs=action==='all'?lines:[lines[step]];
      listen(pairs.flatMap((l,i)=>[l.prompt,...(shown||action==='all'?[l.en]:[])].map(text=>({text,line:i}))));
      return;
    }
    if(action==='skip'){answers.push('skip');pending=null;step++;shown=false;focus();return}
    if(!shown||!ready())return;
    const {id,index}=lines[step];
    if(!pending&&!['again','hard','good'].includes(action))return;
    pending??={id,index,rating:action,eventId:crypto.randomUUID()};
    busy=true;draw();
    try{
      await save(pending);
      answers.push(pending.rating);pending=null;step++;shown=false;
    }catch{note='暂未确认保存。重试会沿用同一记录编号，或跳过本句。'}
    finally{busy=false;focus()}
  });
  return {stop(){stop();draw()},reset,update(progress){latest=progress;if(step===-1){lines=pickLines(lessons,progress);draw()}else if(!busy&&!playing)draw()}};
}