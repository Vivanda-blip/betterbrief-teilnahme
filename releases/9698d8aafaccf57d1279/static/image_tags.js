/* Descriptive tags are never exposed in the questionnaire or fed into scoring. */
(() => {
  let state=null, preview=null, raw=null, format='json', busy=false, analysis=null;
  let tagIcons=[];
  fetch('./static/tag-icons/registry.json').then(response=>response.ok?response.json():[]).then(entries=>{
    tagIcons=entries;
    if(analysis?.status==='ok'){ranking('positive');ranking('negative');}
  }).catch(()=>{});
  const statusNames={reviewed:'Geprüft',needs_review:'Einzelne Tags ungeklärt',unreadable:'Nicht lesbar',identity_error:'Identitätsfehler'};
  const actionNames={new:'Neu',changed:'Geändert',unchanged:'Unverändert',rejected:'Abgelehnt'};
  const number=v=>v===null?'—':new Intl.NumberFormat('de-DE',{maximumFractionDigits:1}).format(v);
  if(el('tags-panel')){
  function controls(){
    el('tags-preview').disabled=busy||!el('tags-file').files.length;
    el('tags-import').disabled=busy||!preview?.can_import||!preview?.entries.some(e=>['new','changed'].includes(e.action));
    for(const id of ['file','reload','json','csv','enrich'])el(`tags-${id}`).disabled=busy||Boolean(state?.busy);
    for(const f of ['json','csv'])el(`tags-${f}`).disabled=busy||Boolean(state?.busy)||!state?.annotated;
  }
  function invalidate(){preview=null;raw=null;el('tags-preview-content').replaceChildren();controls();}
  async function load(){
    state=await api('/api/image-tags');
    el('tags-state').textContent=`${state.annotated} von ${state.total} Katalogbildern mit aktuellen Zuordnungen · ${state.statuses.reviewed||0} vollständig geprüft · ${state.statuses.needs_review||0} mit offenen Tags.`;
    el('tags-enrich-section').hidden=!state.can_enrich;
    el('tags-history').replaceChildren();
    for(const h of state.history)el('tags-history').append(node('p',`${new Date(h.imported_at).toLocaleString('de-DE')} · ${h.changes} Zuordnungen übernommen · ${h.source}`));
    controls();
  }
  async function perform(action){
    if(busy)return;busy=true;el('tags-error').textContent='';controls();
    try{await action();}catch(e){el('tags-error').textContent=e.message;}
    finally{busy=false;controls();}
  }
  async function send(path,content,headers={}){
    const response=await fetch(`${path}?file_format=${format}`,{method:'POST',headers:{'X-Local-Token':token,...headers},body:content});
    const data=await response.json();if(!response.ok)throw new Error(typeof data.detail==='string'?data.detail:'Tag-Datei konnte nicht verarbeitet werden.');return data;
  }
  el('tags-panel').addEventListener('toggle',()=>{if(el('tags-panel').open)perform(load);});
  el('tags-reload').addEventListener('click',()=>perform(async()=>{invalidate();await load();}));
  el('tags-file').addEventListener('change',invalidate);
  el('tags-preview').addEventListener('click',()=>perform(async()=>{
    invalidate();const file=el('tags-file').files[0];if(!file)return;
    if(file.size>4*1024*1024)throw new Error('Tag-Datei darf höchstens 4 MiB groß sein.');
    format=file.name.toLowerCase().endsWith('.csv')?'csv':'json';
    const content=await file.arrayBuffer();preview=await send('/api/image-tags/preview',content);raw=content;
    const host=el('tags-preview-content'), c=preview.counts;
    host.append(node('p',`${c.new||0} neu · ${c.changed||0} geändert · ${c.unchanged||0} unverändert · ${c.rejected||0} abgelehnt · ${preview.omitted} Katalogbilder nicht zugeordnet. Herkunft: ${preview.source}. Keine automatische Änderung bestehender Durchläufe.`));
    for(const e of preview.entries){
      const details=node('details');details.append(node('summary',`${actionNames[e.action]} · ${e.poster_id} · ${statusNames[e.status]} · ${e.uncertain} ungeklärt${e.reason?' · '+e.reason:''}`));
      details.append(node('pre',JSON.stringify({aktuell:e.annotation,bisher:e.previous},null,2)));host.append(details);
    }
  }));
  el('tags-import').addEventListener('click',()=>{
    if(!preview||!raw)return;
    if(drafts()){el('tags-error').textContent='Offene Bewertungen zuerst speichern oder verwerfen.';return;}
    if(!confirm('Geprüfte Tag-Zuordnungen übernehmen und geänderte Zuordnungen ersetzen? Vorher wird die Datenbank gesichert. Kriterien, Bewertungen und bestehender Durchlauf bleiben unverändert.'))return;
    perform(async()=>{
      const result=await send('/api/image-tags/import',raw,{'X-Tag-Fingerprint':preview.fingerprint,'X-Tag-Digest':preview.digest,'X-Tag-Confirmed':'true'});
      invalidate();await load();await refresh();
      el('tags-message').textContent=`${result.imported} Zuordnungen übernommen. Sicherung: ${result.backup||'Keine Änderungen, keine neue Sicherung erforderlich.'}`;
    });
  });
  for(const f of ['json','csv'])el(`tags-${f}`).addEventListener('click',()=>perform(async()=>{
    await downloadFile(`/api/image-tags/export/${f}`,'POST',`image-tags.${f}`);
  }));
  el('tags-enrich').addEventListener('click',()=>{
    if(!state?.run||!confirm('Bestehenden Durchlauf einmalig um aktuelle, identitätsgleiche Tags ergänzen? Die Auswertung erhält dadurch eine neue beschreibende Grundlage. Antworten und Kriterien bleiben unverändert.'))return;
    perform(async()=>{
      const result=await api('/api/image-tags/enrich-run','POST',{run_id:state.run.id,revision:state.run.revision,expected_fingerprint:state.fingerprint,confirmed:true});
      invalidate();await load();window.dispatchEvent(new Event('configurationloaded'));
      el('tags-message').textContent=`${result.enriched} Bilder um eingefrorene Tags ergänzt. Sicherung: ${result.backup}`;
    });
  });

  }
  function names(entry){return entry.name;}
  function describe(entry){return `${entry.count} bewertete Bilder · Ø ${number(entry.mean)} auf −2 bis +2`;}
  function select(entry){
    el('tag-selected').hidden=false;el('tag-selected-title').textContent=names(entry);
    el('tag-selected-info').textContent=describe(entry);const host=el('tag-selected-images');host.replaceChildren();
    const ids=new Set(entry.poster_ids);
    for(const p of analysis.posters.filter(p=>ids.has(p.id))){
      const rating=`Bewertung: ${p.answer>0?'+':''}${number(p.answer).replace('-', '−')}`;
      const card=node('div','','answer-card'),trigger=button(rating,()=>{
        el('tag-image-title').textContent=`${p.title} · Antwort ${p.answer}`;el('tag-image-error').textContent='';
        el('tag-image-full').src=p.image_url;el('tag-image-full').alt=p.title;el('tag-image-dialog').showModal();
      });
      trigger.setAttribute('aria-label',`${p.title} · ${rating} · Bild vergrößern`);
      const image=node('img');image.src=p.image_url;image.alt=p.title;image.loading='lazy';
      trigger.prepend(image);card.append(trigger);host.append(card);
    }
    if(!entry.count)host.append(node('p','Keine passenden beantworteten Bilder.'));
    el('tag-selected-title').focus();
  }
  function ranking(direction){
    const host=el(`tag-${direction}`),entries=analysis[direction];host.replaceChildren();
    el(`tag-${direction}-empty`).hidden=entries.length>0;
    for(const entry of entries){
      const card=node('li','','tag-preference');
      const layout=node('div','',`tag-preference-layout tag-preference-${direction}`);
      const content=node('div','','tag-preference-content');
      const illustration=tagIcons.find(icon=>icon.id===entry.id&&icon.name===entry.name);
      if(illustration){
        const icon=node('img','','tag-preference-icon');
        icon.src=`./static/tag-icons/${illustration.icon}`;icon.alt='';icon.width=64;icon.height=64;
        icon.addEventListener('error',()=>{icon.hidden=true;layout.classList.remove('tag-preference-with-icon');});
        layout.classList.add('tag-preference-with-icon');layout.append(icon);
      }
      const heading=node('div','','tag-preference-heading');heading.append(node('h4',entry.name),node('strong',`Ø ${entry.mean>0?'+':''}${number(entry.mean)}`));
      content.append(heading,node('p',`${entry.count} bewertete Bilder`));
      const groups=[entry.groups[2],entry.groups[1],entry.groups[0]];
      const labels=['positiv','neutral','negativ'];
      const description=groups.map((g,i)=>`${g.count} ${labels[i]}`).join(' · ');
      const bar=node('div','','tag-distribution');bar.setAttribute('role','img');bar.setAttribute('aria-label',description);
      for(let i=0;i<groups.length;i++){
        const segment=node('span','',`tag-segment tag-segment-${i}`);segment.setAttribute('aria-hidden','true');
        segment.style.flexGrow=String(groups[i].count);bar.append(segment);
      }
      content.append(bar,node('p',description,'tag-distribution-label'),button('Bilder ansehen',()=>select(entry)));
      layout.append(content);card.append(layout);host.append(card);
    }
  }
  function render(data){
    analysis=data?.status==='ok'?data.tag_analysis:null;
    el('tag-analysis-content').hidden=analysis?.status!=='ok';el('tag-selected').hidden=true;
    if(analysis?.status!=='ok'){
      el('tag-analysis-status').textContent=analysis?.message||'Tag-Auswertung nach Abschluss eines Durchlaufs verfügbar.';
      for(const id of ['positive','negative','selected-images'])el(`tag-${id}`).replaceChildren();return;
    }
    el('tag-analysis-status').textContent=`${analysis.usable} von ${analysis.answered} beantworteten Bildern mit nutzbaren Tags · ${analysis.total-analysis.answered} übersprungen/unbeantwortet · eingefrorene Tag-Grundlage${analysis.enriched_at?' · nachträglich bestätigt ergänzt':''}.`;
    ranking('positive');ranking('negative');
  }
  el('tag-image-close').addEventListener('click',()=>el('tag-image-dialog').close());
  el('tag-image-full').addEventListener('error',()=>{el('tag-image-error').textContent='Bild fehlt lokal. Sicherung prüfen.';});
  window.addEventListener('analysisloaded',e=>render(e.detail));
})();