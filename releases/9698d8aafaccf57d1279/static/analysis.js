(() => {
  let enabled = true, busy = false, current = null;
  let exportBusy=false;
  let criterionIcons=[];
  const iconsReady=fetch('./static/criterion-icons/registry.json')
    .then(response=>{if(!response.ok)throw new Error('Icons nicht verfügbar');return response.json();})
    .then(entries=>{criterionIcons=entries;}).catch(()=>{});
  function exportControls(){
    const disabled=busy||exportBusy||current?.status!=='ok'||!current?.result_export_basis;
    el('result-download-toggle').disabled=disabled;
    for(const format of ['pdf','jpg','json'])el(`result-${format}`).disabled=disabled;
  }
  const number = v => v === null ? 'nicht definiert' : new Intl.NumberFormat('de-DE', {maximumSignificantDigits:6}).format(v);
  function pair(parent, label, value) {parent.append(node('dt',label),node('dd',String(value)));}
  function scale(criterion) {
    const svgElement = (tag, attributes) => {
      const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
      Object.entries(attributes).forEach(([key,value]) => element.setAttribute(key,String(value)));
      return element;
    };
    const bound = current.display_bound, value = criterion.display_clipped, unit = 500/bound;
    const chart = svgElement('svg', {viewBox:'0 0 1000 32',preserveAspectRatio:'none',
      class:'profile-scale',role:'meter','aria-valuemin':-bound,'aria-valuemax':bound,
      'aria-valuenow':value,'aria-label':criterion.name,
      'aria-valuetext':`${number(criterion.display_value)} auf einer Skala von −${number(bound)} bis +${number(bound)}; Null in der Mitte${criterion.overflow ? '; Überlauf, Balken begrenzt' : ''}`});
    chart.append(svgElement('rect',{x:0,y:10,width:1000,height:12,rx:6,class:'profile-track'}));
    chart.append(svgElement('rect',{x:500+Math.min(0,value)*unit,y:10,
      width:Math.abs(value)*unit,height:12,class:'profile-fill'}));
    if(criterion.overflow) chart.append(svgElement('path',{d:value>0?'M 980 2 L 998 16 L 980 30 Z':'M 20 2 L 2 16 L 20 30 Z',class:'profile-overflow'}));
    for (let i=0;i<=10;i++) {
      if(i===5)continue;
      chart.append(svgElement('line',{x1:i*100,x2:i*100,y1:12,y2:20,class:'profile-tick'}));
    }
    chart.append(svgElement('line',{x1:500,x2:500,y1:3,y2:29,class:'profile-zero'}));
    const wrapper=node('div','','profile-scale-wrapper');
    const labels=node('div','','profile-scale-labels'); labels.setAttribute('aria-hidden','true');
    labels.append(node('span',`−${number(bound)}`),node('span','0'),node('span',`+${number(bound)}`));
    wrapper.append(chart,labels);
    return wrapper;
  }
  function groups(data) {
    const host=el('analysis-answer-groups');
    const opened=new Set([...host.querySelectorAll('details[open]')].map(d=>d.dataset.category));
    host.replaceChildren();
    const catalog=data.catalog_order_available;
    el('analysis-order').querySelector('[value="catalog"]').disabled=!catalog;
    if(!catalog)el('analysis-order').value='run';
    el('analysis-order-notice').textContent=catalog ? '' : 'Dieser ältere Durchlauf enthält keine eingefrorene Katalogreihenfolge. Es wird ausschließlich seine gespeicherte Durchlaufreihenfolge verwendet.';
    for(const group of data.answer_groups || []) {
      const details=node('details','','answer-group'); details.dataset.category=String(group.value);
      details.open=opened.has(String(group.value));
      const label=group.value===null ? group.label : `${group.value>0?'+':''}${group.value} · ${group.label}`;
      details.append(node('summary',`${label} (${group.posters.length})`));
      const grid=node('div','','answer-grid');
      const key=el('analysis-order').value==='catalog' ? 'catalog_position' : 'run_position';
      for(const poster of [...group.posters].sort((a,b)=>a[key]-b[key])) {
        const card=node('div','','answer-card');
        const title=poster.title || `Poster ${poster.run_position+1}`;
        const trigger=button(`${title} vergrößern`,()=>{
          el('analysis-poster-title').textContent=title;
          el('analysis-poster-answer').textContent=label;
          el('analysis-poster-error').textContent='';
          el('analysis-poster-image').alt=title;
          el('analysis-poster-image').src=poster.image_url;
          el('analysis-poster-dialog').showModal();
        });
        trigger.replaceChildren(); trigger.setAttribute('aria-label',`${title} · ${label} · vergrößern`);
        trigger.dataset.posterId=poster.id;
        const image=node('img'); image.src=poster.image_url; image.alt=title; image.loading='lazy';
        image.addEventListener('error',()=>{card.querySelector('p').textContent='Bild fehlt lokal. Datensicherung prüfen.';});
        trigger.append(image);
        card.append(trigger,node('p',`${label} · Durchlauf ${poster.run_position+1}${catalog ? ` · Katalog ${poster.catalog_position+1}` : ''}`));
        grid.append(card);
      }
      if(!group.posters.length)grid.append(node('p','Keine Poster in dieser Gruppe.'));
      details.append(grid); host.append(details);
    }
  }
  function renderSummary(summary) {
    el('preference-summary').hidden=!summary;
    el('preference-summary-text').replaceChildren();
    el('preference-summary-evidence').replaceChildren();
    el('preference-summary-headline').textContent=summary?.headline||'';
    const directional=(summary?.headline_evidence||[]).length>0;
    el('preference-summary-title').textContent=summary?.headline_title||(directional
      ? 'Dein visueller Charakter zeigt sich besonders durch:' : 'Deine Bewertungen im Überblick');
    el('preference-summary-headline').hidden=!directional;
    el('preference-summary-limitations').textContent=(summary?.limitations||[]).join(' ');
    el('preference-summary-method').textContent=summary?.method||'';
    const cards={
      main_directions:{title:'Gestalterische Vorlieben',intro:'Das fällt bei deinen Posterbewertungen besonders auf:',field:'phrase'},
      positive_tags:{title:'Beliebte Bildmerkmale',description:'Poster mit diesen Details hast du im Durchschnitt eher positiv bewertet.',field:'name'},
      negative_tags:{title:'Weniger beliebte Bildmerkmale',description:'Poster mit diesen Details haben dir im Durchschnitt weniger gefallen.',field:'name'},
      less_distinct:{title:'Ohne klare Tendenz',description:'Hier lässt sich aus deinen Bewertungen keine deutliche Richtung ableiten.',field:'name'}
    };
    for(const statement of summary?.statements||[]){
      const config=cards[statement.rule];
      if(config){
        const card=node('section','','preference-card');card.dataset.rule=statement.rule;
        const heading=node('h3',config.title);heading.id=`preference-card-${statement.rule}`;
        const symbol=node('span','','preference-card-symbol');
        symbol.dataset.symbol=statement.rule==='negative_tags'?'minus':statement.rule==='less_distinct'?'dot':'plus';
        symbol.setAttribute('aria-hidden','true');
        const headingText=node('span',config.title);
        heading.replaceChildren(symbol,headingText);
        card.setAttribute('aria-labelledby',heading.id);
        card.append(heading);
        const populated=statement.evidence.length>0;
        card.dataset.state=statement.state||(populated?'selected':'empty');
        if(populated&&config.intro)card.append(node('p',statement.state==='fallback'
          ? 'Diese Richtung hebt sich innerhalb deines Kriterienprofils am ehesten ab:'
          : config.intro,'preference-card-intro'));
        if(populated&&config.description)card.append(node('p',config.description,'preference-card-description'));
        const labels=statement.evidence.map(source=>{
          const label=source[config.field];return label[0].toLocaleUpperCase('de-DE')+label.slice(1);
        });
        card.append(node('p',populated?labels.join(' · '):statement.text,
          populated?'preference-card-values':'preference-card-description'));
        el('preference-summary-text').append(card);
      }else{
        el('preference-summary-text').append(node('p',statement.text,'preference-summary-notice'));
      }
      if(!statement.evidence.length)continue;
      const item=node('li'),sources=statement.evidence.map(source=>source.kind==='criterion'
        ? `${source.name} (${source.id}, Version ${source.version??'unbekannt'}): β × 10 = ${number(source.interpretation_value)}${source.pole?`; Richtung „${source.pole}“`:'; nicht hervorgehoben'}`
        : `${source.name} (${source.id}): ${source.count} Poster, Durchschnitt ${number(source.mean)} auf −2 bis +2`);
      item.append(node('p',statement.text),node('p',sources.join(' · ')));
      el('preference-summary-evidence').append(item);
    }
  }
  function render(data) {
    current = data;
    renderSummary(data.preference_summary);
    window.dispatchEvent(new CustomEvent('analysisloaded',{detail:data}));
    for(const key of ['factor','bound'])el(`analysis-${key}`).value=data.display[key];
    exportControls();
    enabled = data.intercept_enabled;
    if(el('analysis-intercept'))el('analysis-intercept').checked = enabled;
    el('analysis-content').hidden = data.status !== 'ok';
    el('analysis-status').textContent = data.status === 'ok' ? 'Auswertung des abgeschlossenen Durchlaufs.' : (data.message || 'Keine bestätigten Antworten vorhanden.');
    el('analysis-warnings').replaceChildren();
    (data.warnings || []).forEach(w => el('analysis-warnings').append(node('li',w)));
    el('analysis-profile').replaceChildren();
    el('analysis-diagnostics').replaceChildren();
    el('analysis-raw').replaceChildren();
    if(data.status!=='ok')el('analysis-answer-groups').replaceChildren();
    if (data.status !== 'ok') return;
    el('analysis-basis').textContent = `Durchlauf ${data.run_id} · ${data.n} von ${data.total} Postern beantwortet · eingefrorene Merkmalswerte · Intercept ${enabled ? 'aktiv' : 'aus'}`;
    el('analysis-scale-description').textContent=`Rohkoeffizient β × ${number(data.display.factor)} · Grenzen ±${number(data.display_bound)}. Überläufe sind markiert; Zahlen bleiben ungekürzt.`;
    groups(data);
    for (const c of data.criteria) {
      const row = node('div','','profile-row');
      row.append(node('h3',c.name));
      const poles = node('div','','profile-poles');
      const icons=criterionIcons.find(entry=>['name','left_pole','right_pole'].every(key=>entry[key]===c[key]));
      const graph=node('div','',icons?'profile-graph profile-graph-icons':'profile-graph');
      const center=node('div','','profile-graph-center');
      for(const side of ['left','right']){
        const pole=node('span','','profile-pole');
        if(icons){
          const icon=node('img');icon.className=`profile-pole-icon profile-icon-${side}`;
          icon.src=`./static/criterion-icons/${icons[side]}`;icon.alt='';icon.width=64;icon.height=64;
          icon.addEventListener('error',()=>{icon.hidden=true;});graph.append(icon);
        }
        pole.append(node('span',c[`${side}_pole`]));poles.append(pole);
      }
      center.append(poles,scale(c),node('p',`β × Faktor: ${number(c.display_value)}${c.overflow?' · Überlauf: Balken an Diagrammgrenze begrenzt':''}`));
      graph.append(center);row.append(graph);
      el('analysis-profile').append(row);
    }
    if (!data.profile_available) el('analysis-profile').prepend(node('p','Kein belastbares gerichtetes Profil verfügbar. Dargestellt sind die Rohkoeffizienten × Faktor; technische Warnungen beachten.'));
    for (const [label, value] of [['Beantwortete Poster',data.n],['Modellparameter',data.parameters],['Numerischer Rang',data.rank],['Freiheitsgrade (n − Rang)',data.degrees_of_freedom],['RMSE',number(data.rmse)],[enabled?'R² (zentriert)':'R² (unzentriert)',number(data.r2)]]) pair(el('analysis-diagnostics'),label,value);
    if (!enabled) el('analysis-raw').append(node('p','Unzentriertes R² ist nicht direkt mit zentriertem R² vergleichbar.'));
    const raw=node('dl');
    pair(raw,'Intercept β₀',enabled ? number(data.intercept) : 'deaktiviert');
    data.criteria.forEach(c => pair(raw,`${c.name} · β`,number(c.coefficient)));
    pair(raw,'Konditionszahl',data.condition_number === null ? 'nicht endlich / rangdefizient' : number(data.condition_number));
    pair(raw,'Relative Rangtoleranz',number(data.rcond)); pair(raw,'Singulärwert-Grenze',number(data.rank_cutoff));
    pair(raw,'Singulärwerte',data.singular_values.map(number).join(', '));
    el('analysis-raw').append(raw);
  }
  async function load() {
    if (busy) return;
    busy=true; exportControls();el('result-export-message').textContent='';el('analysis-reload').disabled=true;
    try {const [data]=await Promise.all([api('/api/analysis'),iconsReady]);render(data); el('analysis-error').textContent=''; if(el('analysis-save'))el('analysis-save').disabled=false;}
    catch(error) {current=null;renderSummary(null);window.dispatchEvent(new CustomEvent('analysisloaded',{detail:null}));el('analysis-content').hidden=true; el('analysis-warnings').replaceChildren(); el('analysis-answer-groups').replaceChildren(); el('analysis-error').textContent=error.message;}
    finally {busy=false; el('analysis-reload').disabled=false;exportControls();}
  }
  el('analysis-reload').addEventListener('click',load);
  el('result-download-toggle').addEventListener('click',()=>{
    const formats=el('result-download-formats');formats.hidden=!formats.hidden;
    el('result-download-toggle').setAttribute('aria-expanded',String(!formats.hidden));
  });
  for(const format of ['pdf','jpg','json'])el(`result-${format}`).addEventListener('click',async()=>{
    if(busy||exportBusy||current?.status!=='ok'||!current.result_export_basis)return;
    exportBusy=true;busy=true;exportControls();el('analysis-reload').disabled=true;
    el('result-export-message').textContent='Dein gesamtes Ergebnis wird vorbereitet …';
    try{
      const query=new URLSearchParams({run_id:current.run_id,basis:current.result_export_basis});
      await downloadFile(`/api/analysis/export/${format}?${query}`,'GET',`mein-gesamtes-ergebnis.${format}`);
      el('result-export-message').textContent='Gesamtes Ergebnis mit Kurzübersicht, Kriteriengraphen und Merkmalsübersicht heruntergeladen.';
    }catch(error){el('result-export-message').textContent=error.message;}
    finally{exportBusy=false;busy=false;exportControls();el('analysis-reload').disabled=false;}
  });
  window.addEventListener('configurationloaded',load);
  el('analysis-order').addEventListener('change',()=>{if(current?.status==='ok')groups(current);});
  el('analysis-poster-close').addEventListener('click',()=>el('analysis-poster-dialog').close());
  el('analysis-poster-image').addEventListener('error',()=>{el('analysis-poster-error').textContent='Bild dieses Durchlaufs fehlt lokal. Datensicherung prüfen.';});
  el('analysis-display-settings').addEventListener('submit',async e=>{
    e.preventDefault(); if(busy||!current)return;
    busy=true;exportControls(); el('analysis-display-save').disabled=true;
    try {
      render(await api('/api/analysis/display','PUT',{
        display:{mode:'fixed',factor:Number(el('analysis-factor').value),bound:Number(el('analysis-bound').value)},
        expected_display:current.display}));
      el('analysis-display-message').textContent='Darstellung gespeichert. Regression und Antworten unverändert.';
    } catch(error) {el('analysis-display-message').textContent=error.message;}
    finally {busy=false;exportControls();el('analysis-display-save').disabled=false;}
  });
  el('analysis-settings')?.addEventListener('submit',async e => {
    e.preventDefault(); if(busy)return;
    const next=el('analysis-intercept').checked;
    if(next!==enabled&&!confirm('Regressionsmodell ändern und neu berechnen? Bestätigte Antworten bleiben erhalten.'))return;
    busy=true;exportControls(); el('analysis-save').disabled=true;
    try {render(await api('/api/analysis/settings','PUT',{enabled:next,expected_enabled:enabled})); el('analysis-settings-message').textContent='Modelleinstellung gespeichert.';}
    catch(error){el('analysis-settings-message').textContent=error.message;}
    finally{busy=false;exportControls();el('analysis-save').disabled=false;}
  });
  window.addEventListener('hashchange',()=>{if(location.hash==='#auswertung'||location.hash==='#verwaltung')load();});
  load();
})();