/* Global presentation only. Drafts are applied to the preview, never to answers. */
(() => {
  let saved=null,defaults=null,busy=false,previewMode='light',mode='light';
  const colorKeys=['background','surface','text','accent','border','track'];
  try{if(localStorage.getItem('betterbrief-theme')==='dark')mode='dark';}catch{}
  const switcher=node('div','','theme-switch');switcher.setAttribute('role','group');switcher.setAttribute('aria-label','Farbschema');
  for(const [name,icon,label] of [['light','☀','Lightmode'],['dark','☾','Darkmode']]){
    const control=button(icon,()=>{
      mode=name;try{localStorage.setItem('betterbrief-theme',mode);}catch{}
      if(saved)apply(document.documentElement,saved,mode);
      updateSwitch();
    });
    control.id=`theme-${name}`;control.setAttribute('aria-label',`${label} aktivieren`);control.title=label;
    switcher.append(control);
  }
  document.querySelector('header')?.append(switcher);
  function updateSwitch(){
    document.documentElement.dataset.theme=mode;
    switcher.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.id===`theme-${mode}`)));
  }
  updateSwitch();
  const form=el('appearance-form'),preview=el('appearance-preview');
  const fields={
    background:['Seitenhintergrund','color'],surface:['Karten und Flächen','color'],text:['Textfarbe','color'],
    accent:['Akzentfarbe','color'],border:['Rahmen und Trennlinien','color'],
    track:['Balkenhintergrund','color'],
    body_font:['Textschrift',{sans:'Sans Serif · Systemschrift',serif:'Serif · Georgia',mono:'Monospace · Consolas'}],
    heading_font:['Überschriftenschrift',{sans:'Sans Serif · Systemschrift',serif:'Serif · Georgia',mono:'Monospace · Consolas'}],
    font_size:['Grundschriftgröße (14–20 px)','number'],heading_size:['Überschriften',{small:'Klein',normal:'Normal',large:'Groß'}],
    corners:['Ecken',{square:'Kantig',soft:'Leicht gerundet',round:'Rund'}],shadow:['Schatten',{none:'Keine',subtle:'Subtil',strong:'Deutlich'}],
    spacing:['Abstände',{compact:'Kompakt',normal:'Normal',generous:'Großzügig'}],width:['Seitenbreite',{narrow:'Schmal',normal:'Normal',wide:'Breit'}],
    alignment:['Seitenüberschriften',{left:'Linksbündig',center:'Zentriert'}]
  };
  const fonts={sans:'Inter, "Segoe UI", sans-serif',serif:'Georgia, "Times New Roman", serif',mono:'Consolas, "Courier New", monospace'};
  function apply(target,value,selected=mode){
    const colors=selected==='dark'?value.dark:value;
    for(const key of colorKeys)target.style.setProperty(`--design-${key}`,colors[key]);
    target.style.colorScheme=selected;
    const rgb=colors.accent.slice(1).match(/../g).map(v=>parseInt(v,16));
    const light=rgb.map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;});
    target.style.setProperty('--design-on-accent',(.2126*light[0]+.7152*light[1]+.0722*light[2])>.179?'#000000':'#ffffff');
    target.style.setProperty('--design-font',fonts[value.body_font]);target.style.setProperty('--design-heading-font',fonts[value.heading_font]);
    target.style.setProperty('--design-font-size',`${value.font_size}px`);
    target.style.setProperty('--design-heading-size',{small:'32px',normal:'45px',large:'54px'}[value.heading_size]);
    target.style.setProperty('--design-radius',{square:'0px',soft:'12px',round:'24px'}[value.corners]);
    target.style.setProperty('--design-shadow',{none:'none',subtle:'0 3px 14px #0000000d',strong:'0 6px 24px #00000024'}[value.shadow]);
    target.style.setProperty('--design-space',{compact:'16px',normal:'24px',generous:'32px'}[value.spacing]);
    target.style.setProperty('--design-width',{narrow:'1150px',normal:'1500px',wide:'1800px'}[value.width]);
    target.style.setProperty('--design-alignment',value.alignment);
  }
  function value(){return {...Object.fromEntries(Object.keys(fields).map(key=>[key,key==='font_size'?Number(el(`design-${key}`).value):el(`design-${key}`).value])),dark:Object.fromEntries(colorKeys.map(key=>[key,el(`design-dark-${key}`).value]))};}
  if(!form){
    api('/api/appearance').then(data=>{saved=data.appearance;apply(document.documentElement,saved);}).catch(error=>{if(el('participant-error'))el('participant-error').textContent=error.message;});
    return;
  }
  function contrast(a,b){
    const luminance=color=>{const c=color.slice(1).match(/../g).map(v=>{const n=parseInt(v,16)/255;return n<=.04045?n/12.92:((n+.055)/1.055)**2.4;});return .2126*c[0]+.7152*c[1]+.0722*c[2];};
    const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);
  }
  function changed(){
    const next=value();apply(preview,next,previewMode);window.appearanceDirty=!saved||Object.keys(fields).some(key=>next[key]!==saved[key])||colorKeys.some(key=>next.dark[key]!==saved.dark[key]);
    const warnings=[];
    for(const [label,colors] of [['Lightmode',next],['Darkmode',next.dark]]){
      if(contrast(colors.text,colors.background)<4.5)warnings.push(`${label}: Text auf Seitenhintergrund`);
      if(contrast(colors.text,colors.surface)<4.5)warnings.push(`${label}: Text auf Karten`);
      if(contrast(colors.accent,colors.surface)<3)warnings.push(`${label}: Akzent auf Karten`);
    }
    el('appearance-contrast').textContent=warnings.length?`Kontrastwarnung: ${warnings.join(', ')} ist möglicherweise schlecht lesbar.`:'Textkontraste ausreichend (mindestens 4,5:1).';
    el('appearance-save').disabled=busy||!window.appearanceDirty;
  }
  function fill(settings){for(const key of Object.keys(fields))el(`design-${key}`).value=settings[key];for(const key of colorKeys)el(`design-dark-${key}`).value=settings.dark[key];changed();}
  for(const [key,[label,kind]] of Object.entries(fields)){
    const wrapper=node('label',label),input=node(typeof kind==='object'?'select':'input');input.id=`design-${key}`;
    if(typeof kind==='object'){for(const [v,text] of Object.entries(kind)){const option=node('option',text);option.value=v;input.append(option);}}
    else {input.type=kind;if(kind==='number'){input.min='14';input.max='20';input.step='1';input.required=true;}}
    wrapper.append(input);el(colorKeys.includes(key)?'appearance-colors':'appearance-options').append(wrapper);
    input.addEventListener('input',()=>{if(form.checkValidity())changed();});
  }
  for(const key of colorKeys){
    const wrapper=node('label',fields[key][0]),input=node('input');input.type='color';input.id=`design-dark-${key}`;
    wrapper.append(input);el('appearance-dark-colors').append(wrapper);
    input.addEventListener('input',()=>{if(form.checkValidity())changed();});
  }
  document.querySelectorAll('[data-preview-mode]').forEach(control=>control.addEventListener('click',()=>{
    previewMode=control.dataset.previewMode;
    document.querySelectorAll('[data-preview-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b===control)));
    if(saved)changed();
  }));
  async function load(){
    try{const data=await api('/api/appearance');saved=data.appearance;defaults=data.defaults;apply(document.documentElement,saved);fill(saved);el('appearance-message').textContent='';}
    catch(error){el('appearance-message').textContent=error.message;}
  }
  form.addEventListener('submit',async event=>{
    event.preventDefault();if(busy||!saved)return;
    busy=true;el('appearance-save').disabled=true;
    try{
      saved=await api('/api/appearance','PUT',{appearance:value(),expected:saved});apply(document.documentElement,saved);fill(saved);
      el('appearance-message').textContent='Gestaltung für die gesamte Anwendung gespeichert. Bewertungen und Downloads unverändert.';
    }catch(error){el('appearance-message').textContent=error.message;}
    finally{busy=false;changed();}
  });
  el('appearance-discard').addEventListener('click',()=>{if(saved)fill(saved);});
  el('appearance-reset').addEventListener('click',()=>{if(defaults)fill(defaults);});
  el('appearance-reload').addEventListener('click',()=>{if(!window.appearanceDirty||confirm('Gestaltungsentwurf verwerfen und gespeicherten Stand laden?'))load();});
  load();
})();