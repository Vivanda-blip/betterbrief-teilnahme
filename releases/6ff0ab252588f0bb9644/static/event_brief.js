(() => {
  'use strict';
  const KEY = 'studio.event-brief.v1';
  const definitions = [
    ['title','Titel der Veranstaltung','text','basics'], ['theme','Motto / Thema','textarea','basics'],
    ['location','Location (Name des Veranstaltungsortes)','text','basics'], ['address','Adresse','textarea','basics'],
    ['date','Datum','date','details'], ['start_time','Startzeit','time','details'],
    ['end_time','Endzeit','time','details'], ['age','Altersbeschränkung','text','details'],
    ['dresscode','Dresscode','text','details']
  ];
  const emptyInfo = () => ({value:'',priority:null});
  const emptyProgramme = () => ({name:'',genre:'',notes:'',priority:null});
  const empty = () => ({version:1,fields:Object.fromEntries(definitions.map(([id])=>[id,emptyInfo()])),programme:[emptyProgramme()],notes:[emptyInfo()],custom:[]});
  const byId = id => document.getElementById(id);
  const make = (tag,text,cls) => {const n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n;};
  const action = (text,fn,cls) => {const n=make('button',text,cls);n.type='button';n.addEventListener('click',fn);return n;};
  let brief=empty(), saved=true, busy=false, sequence=0;

  function validateStored(value) {
    const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
    const priority=v=>v===null||(Number.isInteger(v)&&v>=1&&v<=5);
    const info=v=>object(v)&&typeof v.value==='string'&&priority(v.priority);
    if(!object(value)||value.version!==1||!object(value.fields))throw Error('Entwurfsformat unbekannt.');
    if(definitions.some(([id])=>!info(value.fields[id])))throw Error('Entwurfsfelder ungültig.');
    if(!Array.isArray(value.programme)||value.programme.some(v=>!object(v)||!['name','genre','notes'].every(k=>typeof v[k]==='string')||!priority(v.priority)))throw Error('Programm ungültig.');
    if(!Array.isArray(value.notes)||value.notes.some(v=>!info(v)))throw Error('Hinweise ungültig.');
    if(!Array.isArray(value.custom)||value.custom.some(v=>!info(v)||typeof v.label!=='string'))throw Error('Eigene Felder ungültig.');
    return value;
  }

  function persist() {
    try {
      localStorage.setItem(KEY,JSON.stringify(brief));saved=true;
      byId('event-storage').textContent='Entwurf automatisch in diesem Browser gespeichert · nicht in Verwaltungsständen.';
    } catch {
      saved=false;byId('event-storage').textContent='Lokales Speichern nicht möglich. Eingaben bleiben nur bis zum Neuladen erhalten. Bitte exportieren.';
    }
  }

  function priority(owner,label) {
    const host=make('div','','event-priority'),stars=make('div','','event-stars');
    stars.setAttribute('role','radiogroup');stars.setAttribute('aria-label',`Gestalterische Priorität: ${label}`);
    const state=make('span','','event-priority-text');
    const reset=action('Zurücksetzen',()=>{owner.priority=null;update();persist();},'event-reset');
    reset.setAttribute('aria-label',`Priorität zurücksetzen: ${label}`);
    const buttons=[];
    function update(){
      buttons.forEach((b,i)=>{
        b.textContent=owner.priority!==null&&i<owner.priority?'★':'☆';
        b.setAttribute('aria-checked',String(owner.priority===i+1));
        b.classList.toggle('event-star-filled',owner.priority!==null&&i<owner.priority);
        b.tabIndex=owner.priority===i+1||(owner.priority===null&&i===0)?0:-1;
      });
      state.textContent=owner.priority===null?'Priorität unbestimmt':`${owner.priority} von 5 Sternen`;
      reset.disabled=owner.priority===null;
    }
    for(let i=1;i<=5;i++){
      const b=action('☆',()=>{owner.priority=i;update();persist();});
      b.setAttribute('role','radio');b.setAttribute('aria-label',`${i} ${i===1?'Stern':'Sterne'}`);
      b.addEventListener('keydown',e=>{
        if(['ArrowLeft','ArrowDown','ArrowRight','ArrowUp','Home','End'].includes(e.key)){
          e.preventDefault();let next=i;
          if(e.key==='Home')next=1;else if(e.key==='End')next=5;
          else next=(i-1+(['ArrowRight','ArrowUp'].includes(e.key)?1:4))%5+1;
          owner.priority=next;update();buttons[next-1].focus();persist();
        }
        if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();owner.priority=null;update();persist();}
      });
      buttons.push(b);stars.append(b);
    }
    host.append(stars,reset,state);update();return host;
  }

  function input(owner,key,label,type='textarea',id=null) {
    const n=make(type==='textarea'?'textarea':'input');n.id=id||`event-input-${++sequence}`;
    if(type!=='textarea')n.type=type;else n.rows=3;
    if(type==='time')n.step='60';
    n.value=owner[key];n.maxLength=key==='label'?200:10000;n.setAttribute('aria-label',label);
    n.addEventListener('input',()=>{owner[key]=n.value;persist();});return n;
  }

  function fixedFields(){
    for(const section of ['basics','details'])byId(`event-${section}`).replaceChildren();
    for(const [id,label,type,section] of definitions){
      const host=make('div','','event-field'),n=input(brief.fields[id],'value',label,type,`event-field-${id}`);
      const l=make('label',label);l.htmlFor=n.id;
      host.append(l,n,priority(brief.fields[id],label));byId(`event-${section}`).append(host);
    }
  }

  function removeEntry(list,index,render){
    const entry=list[index];
    const populated=Object.entries(entry).some(([key,value])=>key==='priority'?value!==null:typeof value==='string'&&value.trim());
    if(populated&&!confirm('Diesen Eintrag einschließlich seiner Angaben entfernen?'))return;
    list.splice(index,1);render();persist();
  }

  function programme(){
    const host=byId('event-programme');host.replaceChildren();
    brief.programme.forEach((entry,index)=>{
      const row=make('tr');
      for(const [key,label] of [['name','Name / Act / Programmpunkt'],['genre','Genre / Art'],['notes','Hinweise']]){
        const cell=make('td'),n=input(entry,key,`${label}, Programmpunkt ${index+1}`);
        const l=make('label',label,'event-cell-label');l.htmlFor=n.id;cell.append(l,n);row.append(cell);
      }
      const importance=make('td');importance.append(priority(entry,`Programmpunkt ${index+1}`));
      const controls=make('td'),remove=action('Entfernen',()=>removeEntry(brief.programme,index,programme),'event-remove');
      remove.setAttribute('aria-label',`Programmpunkt ${index+1} entfernen`);controls.append(remove);row.append(importance,controls);host.append(row);
    });
  }

  function entries(kind){
    const host=byId(`event-${kind}`);host.replaceChildren();const custom=kind==='custom';
    brief[kind].forEach((entry,index)=>{
      const label=custom?`Eigenes Feld ${index+1}`:`Hinweis ${index+1}`;
      const article=make('div','','event-entry'),head=make('div','','event-entry-head');
      const remove=action('Entfernen',()=>removeEntry(brief[kind],index,()=>entries(kind)),'event-remove');
      remove.setAttribute('aria-label',`${label} entfernen`);head.append(make('h3',label),remove);article.append(head);
      if(custom){
        const n=input(entry,'label',`Beschriftung, ${label}`,'text');
        const l=make('label','Beschriftung','event-custom-label');l.htmlFor=n.id;article.append(l,n);
      }
      const n=input(entry,'value',custom?`Information, ${label}`:label);
      const l=make('label',custom?'Information':'Hinweis','event-custom-label');l.htmlFor=n.id;
      article.append(l,n,priority(entry,label));host.append(article);
    });
  }

  function render(){fixedFields();programme();entries('notes');entries('custom');}
  byId('event-form').addEventListener('submit',e=>e.preventDefault());
  byId('event-add-programme').addEventListener('click',()=>{brief.programme.push(emptyProgramme());programme();persist();byId('event-programme').lastElementChild.querySelector('textarea').focus();});
  byId('event-add-note').addEventListener('click',()=>{brief.notes.push(emptyInfo());entries('notes');persist();byId('event-notes').lastElementChild.querySelector('textarea').focus();});
  byId('event-add-custom').addEventListener('click',()=>{brief.custom.push({...emptyInfo(),label:''});entries('custom');persist();byId('event-custom').lastElementChild.querySelector('input').focus();});
  byId('event-clear').addEventListener('click',()=>{
    if(!confirm('Den gesamten Veranstaltungsbogen und seinen lokal gespeicherten Entwurf leeren? Exportierte Dateien bleiben erhalten.'))return;
    brief=empty();render();
    try{localStorage.removeItem(KEY);saved=true;byId('event-storage').textContent='Bogen geleert. Kein Entwurf in diesem Browser gespeichert.';}
    catch{saved=false;byId('event-storage').textContent='Bogen geleert; lokaler Speicher konnte nicht gelöscht werden. Bitte Browserdaten prüfen.';}
    byId('event-export-message').textContent='';byId('event-error').textContent='';byId('event-field-title').focus();
  });

  for(const format of ['jpg','png'])byId(`event-${format}`).addEventListener('click',async()=>{
    if(busy)return;
    if(!byId('event-form').reportValidity())return;
    busy=true;byId('event-jpg').disabled=byId('event-png').disabled=true;
    byId('event-error').textContent='';byId('event-export-message').textContent='Bildexport wird erstellt …';
    try{
      const payload=JSON.stringify(brief);
      if(new Blob([payload]).size>1024*1024)throw Error('Der Bogen überschreitet 1 MiB. Bitte Inhalte auf mehrere Bögen verteilen.');
      const local=await api('/api/state');
      const response=await fetch(`/api/event-brief/image/${format}`,{method:'POST',headers:{'Content-Type':'application/json','X-Local-Token':local.local_token},body:payload});
      if(!response.ok){let message='Export fehlgeschlagen.';try{const error=await response.json();if(typeof error.detail==='string')message=error.detail;}catch{}throw Error(message);}
      const blob=await response.blob(),url=URL.createObjectURL(blob),a=make('a');
      const zip=response.headers.get('Content-Type')?.includes('application/zip');
      a.href=url;a.download=zip?`veranstaltungsbogen-${format}.zip`:`veranstaltungsbogen.${format}`;
      document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
      byId('event-export-message').textContent=zip?'Vollständiger Bogen als ZIP mit nummerierten Bildseiten heruntergeladen.':'Informationsbogen heruntergeladen.';
    }catch(error){byId('event-error').textContent=error.message;byId('event-export-message').textContent='';}
    finally{busy=false;byId('event-jpg').disabled=byId('event-png').disabled=false;}
  });

  window.addEventListener('beforeunload',e=>{if(!saved){e.preventDefault();e.returnValue='';}});
  window.addEventListener('storage',e=>{
    if(e.key===KEY)byId('event-storage').textContent='Der Entwurf wurde in einem anderen Fenster geändert. Hier bleibt deine Eingabe erhalten; weitere Änderungen überschreiben den gemeinsamen Browserentwurf.';
  });
  try{
    const stored=localStorage.getItem(KEY);
    if(stored){brief=validateStored(JSON.parse(stored));byId('event-storage').textContent='Lokal gespeicherter Entwurf geladen · nur in diesem Browser.';}
    else byId('event-storage').textContent='Noch kein Entwurf gespeichert. Eingaben werden automatisch lokal gespeichert.';
  }catch{saved=false;byId('event-storage').textContent='Vorhandener Entwurf konnte nicht geladen werden oder der Browserspeicher ist gesperrt. Er wurde nicht automatisch gelöscht. Bitte prüfen, bevor du neue Angaben eingibst.';}
  render();
})();