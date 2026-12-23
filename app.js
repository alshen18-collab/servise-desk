const projectUrl='https://mmvgomfaifdvufhhpzqe.supabase.co';
const publicKey='sb_publishable_j6zGbQXRwiiquwECVV5DYQ_qiioBPsU';
const $=s=>document.querySelector(s), esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const statusNames={new:'Новая',in_progress:'В работе',review:'На проверке',closed:'Закрыта',rejected:'Отклонена'},priorityNames={low:'Низкий',medium:'Средний',high:'Высокий'},roleNames={requester:'Заявитель',agent:'Исполнитель',admin:'Администратор'};
const displayEvent=text=>String(text||'').replace(/\b(in_progress|rejected|review|closed|new)\b/g,x=>statusNames[x]||x);
let client,session=null,profile=null,tickets=[],categories=[],view='dashboard';
const modal=$('#modal');
function showModal(title,body){modal.innerHTML=`<div><button class="close" aria-label="Закрыть">×</button><div class="eyebrow">SERVICE DESK</div><h2>${esc(title)}</h2>${body}</div>`;modal.querySelector('.close').onclick=()=>modal.close();modal.showModal()}
function fail(e){console.error(e);alert('Ошибка: '+(e?.message||'Попробуйте ещё раз'))}
function notice(title,text){$('#notice-title').textContent=title;$('#notice-text').textContent=text}
function setView(v){view=v;document.querySelectorAll('.nav').forEach(x=>x.classList.toggle('active',x.dataset.view===v));render();if(v==='admin')loadAdmin()}
async function refresh(){if(!session){profile=null;tickets=[];categories=[];$('#connection').textContent='Не выполнен вход';notice('Требуется вход','Войдите через Google, чтобы видеть и создавать заявки.');render();return}try{let p=await client.from('sd_profiles').select('id,email,display_name,role').eq('id',session.user.id).single();if(p.error)throw p.error;profile=p.data;const [c,t]=await Promise.all([client.from('sd_categories').select('id,name,active').eq('active',true).order('name'),client.from('sd_tickets').select('*').order('created_at',{ascending:false})]);if(c.error)throw c.error;if(t.error)throw t.error;categories=c.data;tickets=t.data;$('#connection').textContent=roleNames[profile.role];notice('Система подключена','Вы вошли как «'+roleNames[profile.role]+'». Показаны только доступные вам заявки.');render()}catch(e){console.error(e);profile=null;tickets=[];$('#connection').textContent='Требуется настройка';notice('Не удалось загрузить данные','Убедитесь, что SQL-схема установлена в новом проекте Supabase, и обновите страницу.');render()}}
function render(){const names={dashboard:['Обзор','Обзор заявок','Доступные вам обращения в одном месте.','Последние заявки'],mine:['Мои заявки','Мои заявки','Заявки, которые вы создали.','Мои заявки'],queue:['Очередь заявок','Очередь заявок','Новые неназначенные заявки для исполнителей.','Очередь'],admin:['Администрирование','Администрирование','Управление ролями пользователей и категориями.','Заявки']},a=names[view];$('#crumb').textContent=a[0];$('#heading').textContent=a[1];$('#description').textContent=a[2];$('#list-title').textContent=a[3];$('#admin-nav').hidden=profile?.role!=='admin';document.querySelector('[data-view="queue"]').hidden=!['agent','admin'].includes(profile?.role);$('.stats').hidden=view==='admin';$('.panel').hidden=view==='admin';$('.bottom-grid').hidden=view==='admin';$('#admin-area').hidden=view!=='admin';$('#new').hidden=view==='admin';const list=tickets.filter(t=>view==='mine'?t.requester_id===session?.user.id:view==='queue'?t.status==='new'&&!t.assignee_id:true);$('#stat-total').textContent=tickets.length;$('#stat-new').textContent=tickets.filter(t=>t.status==='new').length;$('#stat-work').textContent=tickets.filter(t=>t.status==='in_progress').length;$('#stat-closed').textContent=tickets.filter(t=>t.status==='closed').length;$('.count').textContent=list.length+' заявок';$('#rows').innerHTML=list.length?list.map(t=>`<tr class="ticket-row" data-id="${t.id}" tabindex="0"><td><small>SD-${t.id}</small>${esc(t.subject)}</td><td>${esc(categories.find(c=>c.id===t.category_id)?.name||'Категория')}</td><td>${esc(priorityNames[t.priority])}</td><td><span class="badge ${t.status==='in_progress'?'work':t.status==='closed'?'done':'new'}">${esc(statusNames[t.status])}</span></td><td>${new Date(t.created_at).toLocaleDateString('ru-RU')}</td></tr>`).join(''):`<tr><td colspan="5">${session?(profile?'Заявок пока нет':'Нет доступа к данным. Проверьте настройку базы.'):'Войдите, чтобы увидеть заявки.'}</td></tr>`;document.querySelectorAll('.ticket-row').forEach(el=>{el.onclick=()=>ticketDetail(Number(el.dataset.id));el.onkeydown=e=>{if(e.key==='Enter')el.click()}})}
async function saveTicketChanges(t,changes){
  const result=await client.from('sd_tickets').update(changes).eq('id',t.id).eq('updated_at',t.updated_at).select('id');
  if(result.error){fail(result.error);return false}
  if(!result.data.length){alert('Заявка изменилась или больше недоступна. Данные будут обновлены.');modal.close();await refresh();return false}
  modal.close();await refresh();return true;
}
async function ticketDetail(id){
  const t=tickets.find(x=>x.id===id);if(!t)return;
  const results=await Promise.all([
    client.rpc('sd_get_ticket_history',{p_ticket_id:id}),
    profile?.role==='admin'?client.from('sd_profiles').select('id,display_name,email,role').in('role',['agent','admin']).order('display_name'):Promise.resolve({data:[]}),
    client.from('sd_attachments').select('id,original_name,object_path,file_size,created_at').eq('ticket_id',id).order('created_at')
  ]);
  if(results.some(r=>r.error)){fail(results.find(r=>r.error).error);return}
  const history=results[0].data,agents=results[1].data,files=results[2].data;
  const canAttach=profile?.role==='admin'||t.requester_id===session.user.id||t.assignee_id===session.user.id;
  const canEdit=t.status==='new'&&(profile?.role==='admin'||(t.requester_id===session.user.id&&!t.assignee_id));
  const canAssign=profile?.role==='admin'&&['new','in_progress','review'].includes(t.status);
  let actions='';
  if(profile?.role==='agent'&&t.status==='new'&&!t.assignee_id)actions+='<button type="button" class="primary" id="claim">Взять в работу</button>';
  if(profile?.role==='agent'&&t.status==='new'&&t.assignee_id===session.user.id)actions+='<button type="button" class="primary" id="start">Начать работу</button>';
  if(canEdit)actions+='<button type="button" class="login" id="edit-ticket">Редактировать</button>';
  const next={new:['in_progress','rejected'],in_progress:['review','rejected'],review:['closed','rejected']}[t.status]||[];
  if(profile?.role==='admin'||(profile?.role==='agent'&&t.assignee_id===session.user.id))actions+=next.filter(x=>!(x==='in_progress'&&(!t.assignee_id||profile?.role==='agent'))).map(x=>`<button type="button" class="login change-status" data-status="${x}">${esc(statusNames[x])}</button>`).join(' ');
  const assignment=canAssign?`<form id="assign-form" class="assign-form"><label for="assignee">Исполнитель</label><div class="assign-controls"><select id="assignee" name="assignee"><option value="">Не назначен</option>${agents.map(a=>`<option value="${esc(a.id)}" ${a.id===t.assignee_id?'selected':''}>${esc(a.display_name||a.email)}${a.display_name&&a.email?' — '+esc(a.email):''}</option>`).join('')}${t.assignee_id&&!agents.some(a=>a.id===t.assignee_id)?`<option value="${esc(t.assignee_id)}" selected>Текущий исполнитель (роль изменена)</option>`:''}</select><button class="login" type="submit">Назначить</button></div></form>`:`<p class="assignee-label">Исполнитель: ${t.assignee_id?(t.assignee_id===session.user.id?'вы':'назначен'):'не назначен'}</p>`;
  showModal('Заявка SD-'+id,`<h3>${esc(t.subject)}</h3><p class="detail-desc">${esc(t.description)}</p><p>Статус: <b>${esc(statusNames[t.status])}</b> · Приоритет: ${esc(priorityNames[t.priority])}</p>${assignment}<div class="actions">${actions}</div><h3>Вложения</h3>${canAttach?`<div class="file-list">${files.length?files.map(f=>`<button type="button" class="file-link" data-file="${esc(f.id)}">${esc(f.original_name)} <span>${(f.file_size/1024/1024).toFixed(2)} МБ · Скачать</span></button>`).join(''):'<p>Файлов пока нет.</p>'}</div><form id="attachment-form" class="attachment-form"><label>Добавить файл <input type="file" name="attachment" accept=".jpg,.jpeg,.png,.pdf,.txt,.docx" required></label><small>До 5 МБ: JPG, PNG, PDF, TXT или DOCX.</small><button type="submit" class="login">Загрузить</button></form>`:'<p class="attachment-note">Вложения доступны автору, назначенному исполнителю и администратору.</p>'}<h3>История</h3><div class="history">${history.map(h=>`<p><strong>${esc(h.actor_name||'Пользователь')}</strong> · ${new Date(h.created_at).toLocaleString('ru-RU')}<br>${esc(displayEvent(h.event))}</p>`).join('')||'Нет событий'}</div>`);
  modal.querySelectorAll('[data-file]').forEach(button=>button.onclick=async()=>{
    const file=files.find(f=>f.id===button.dataset.file);if(!file)return;
    button.disabled=true;
    try{
      const result=await client.storage.from('sd-attachments').createSignedUrl(file.object_path,60,{download:file.original_name});
      if(result.error)throw result.error;
      const link=document.createElement('a');link.href=result.data.signedUrl;link.rel='noopener';link.download=file.original_name;document.body.append(link);link.click();link.remove();
    }catch(e){fail(e)}finally{button.disabled=false}
  });
  const attachForm=modal.querySelector('#attachment-form');
  if(attachForm)attachForm.onsubmit=async e=>{
    e.preventDefault();const file=attachForm.querySelector('input').files[0];if(!file)return;
    const types={jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',pdf:'application/pdf',txt:'text/plain',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'};
    const ext=file.name.split('.').pop().toLowerCase();
    if(!types[ext]||!file.name.includes('.'))return alert('Разрешены только JPG, PNG, PDF, TXT и DOCX.');
    if(file.size<1||file.size>5242880)return alert('Размер файла должен быть больше нуля и не превышать 5 МБ.');
    if(file.name.length>200)return alert('Имя файла слишком длинное: не более 200 символов.');
    const button=attachForm.querySelector('button');button.disabled=true;button.textContent='Загрузка...';
    let path='';let uploaded=false;
    try{
      const uuid=crypto.randomUUID();path=`${id}/${session.user.id}/${uuid}.${ext==='jpeg'?'jpg':ext}`;
      const upload=await client.storage.from('sd-attachments').upload(path,file,{contentType:types[ext],upsert:false});
      if(upload.error)throw upload.error;uploaded=true;
      const record=await client.from('sd_attachments').insert({ticket_id:id,uploader_id:session.user.id,original_name:file.name,object_path:path,file_size:file.size});
      if(record.error){
        const cleanup=await client.storage.from('sd-attachments').remove([path]);
        if(cleanup.error)console.error('Не удалось удалить временный файл:',cleanup.error);
        throw record.error;
      }
      modal.close();await refresh();await ticketDetail(id);
    }catch(error){console.error(error);alert('Не удалось загрузить файл: '+(error?.message||'проверьте соединение')+(uploaded?' Если ошибка повторится, проверьте настройку хранилища.':''));}
    finally{button.disabled=false;button.textContent='Загрузить'}
  };
  modal.querySelector('#claim')?.addEventListener('click',async()=>{const r=await client.from('sd_tickets').update({status:'in_progress',assignee_id:session.user.id}).eq('id',id).eq('status','new').is('assignee_id',null).select('id');if(r.error)return fail(r.error);modal.close();if(!r.data.length)alert('Заявка уже занята или недоступна.');await refresh()});
  modal.querySelector('#start')?.addEventListener('click',()=>saveTicketChanges(t,{status:'in_progress'}));
  modal.querySelectorAll('.change-status').forEach(b=>b.onclick=()=>saveTicketChanges(t,{status:b.dataset.status}));
  modal.querySelector('#edit-ticket')?.addEventListener('click',()=>{modal.close();editTicket(t)});
  const form=modal.querySelector('#assign-form');
  if(form)form.onsubmit=async e=>{e.preventDefault();const selected=new FormData(form).get('assignee')||null;if(selected===t.assignee_id)return alert('Исполнитель не изменился.');if(!selected&&t.status==='in_progress')return alert('Для заявки в работе нужен исполнитель. Выберите другого исполнителя.');const button=form.querySelector('button');button.disabled=true;try{await saveTicketChanges(t,{assignee_id:selected})}finally{button.disabled=false}};
}
function editTicket(t){
  const currentCategory=categories.some(c=>c.id===t.category_id)?'':`<option value="${t.category_id}" selected>Текущая категория (отключена)</option>`;
  showModal('Редактировать заявку SD-'+t.id,`<form id="edit-form" class="ticket-form"><label>Тема<input name="subject" minlength="3" maxlength="200" required value="${esc(t.subject)}"></label><label>Описание<textarea name="description" minlength="5" maxlength="10000" required>${esc(t.description)}</textarea></label><label>Категория<select name="category" required>${currentCategory}${categories.map(c=>`<option value="${c.id}" ${c.id===t.category_id?'selected':''}>${esc(c.name)}</option>`).join('')}</select></label><label>Приоритет<select name="priority">${Object.entries(priorityNames).map(([key,name])=>`<option value="${key}" ${key===t.priority?'selected':''}>${name}</option>`).join('')}</select></label><button class="primary" type="submit">Сохранить</button></form>`);
  const form=modal.querySelector('#edit-form');form.onsubmit=async e=>{e.preventDefault();const f=new FormData(form);const subject=String(f.get('subject')).trim(),description=String(f.get('description')).trim();if(subject.length<3||description.length<5)return alert('Тема должна содержать не менее 3 символов, описание — не менее 5.');const button=form.querySelector('button');button.disabled=true;try{await saveTicketChanges(t,{subject,description,category_id:Number(f.get('category')),priority:f.get('priority')})}finally{button.disabled=false}};
}
const attachmentTypes={jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',pdf:'application/pdf',txt:'text/plain',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'};
function checkAttachment(file){
  if(!file)return null;
  const ext=file.name.split('.').pop().toLowerCase();
  if(!file.name.includes('.')||!attachmentTypes[ext])throw new Error('Разрешены только JPG, PNG, PDF, TXT и DOCX.');
  if(file.size<1||file.size>5242880)throw new Error('Размер файла должен быть больше нуля и не превышать 5 МБ.');
  if(file.name.length>200)throw new Error('Имя файла слишком длинное: не более 200 символов.');
  return ext;
}
async function uploadTicketAttachment(ticketId,file){
  const ext=checkAttachment(file),userId=session.user.id;
  const path=`${ticketId}/${userId}/${crypto.randomUUID()}.${ext==='jpeg'?'jpg':ext}`;
  const upload=await client.storage.from('sd-attachments').upload(path,file,{contentType:attachmentTypes[ext],upsert:false});
  if(upload.error)throw upload.error;
  try{
    const record=await client.from('sd_attachments').insert({ticket_id:ticketId,uploader_id:userId,original_name:file.name,object_path:path,file_size:file.size});
    if(record.error)throw record.error;
  }catch(error){
    const cleanup=await client.storage.from('sd-attachments').remove([path]);
    if(cleanup.error)console.error('Не удалось удалить временный файл:',cleanup.error);
    throw error;
  }
}
$('#new').onclick=()=>{
  if(!profile)return alert('Сначала войдите и настройте базу данных.');
  showModal('Создать заявку',`<form id="ticket-form" class="ticket-form"><label>Тема<input name="subject" minlength="3" maxlength="200" required></label><label>Описание<textarea name="description" minlength="5" maxlength="10000" required></textarea></label><div class="create-attachment"><label class="attach-button" for="new-attachment"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M21 11.5 12 20.5a6 6 0 0 1-8.5-8.5L13.2 2.3a4 4 0 0 1 5.7 5.7l-9.7 9.7a2 2 0 0 1-2.8-2.8l8.5-8.5"/></svg> Прикрепить файл</label><input id="new-attachment" class="visually-hidden-input" type="file" name="attachment" accept=".jpg,.jpeg,.png,.pdf,.txt,.docx"><span id="attachment-name">Файл не выбран</span><small>Один файл до 5 МБ: JPG, PNG, PDF, TXT или DOCX. Другие файлы можно добавить после создания заявки.</small></div><label>Категория<select name="category" required>${categories.map(c=>`<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select></label><label>Приоритет<select name="priority"><option value="medium">Средний</option><option value="low">Низкий</option><option value="high">Высокий</option></select></label><button class="primary" type="submit">Создать заявку</button></form>`);
  const form=modal.querySelector('#ticket-form'),input=form.querySelector('#new-attachment'),label=form.querySelector('#attachment-name');
  input.onchange=()=>{label.textContent=input.files[0]?.name||'Файл не выбран'};
  form.onsubmit=async e=>{
    e.preventDefault();const f=new FormData(form),file=input.files[0];
    const subject=String(f.get('subject')).trim(),description=String(f.get('description')).trim();
    if(subject.length<3||description.length<5)return alert('Тема должна содержать не менее 3 символов, описание — не менее 5.');
    try{checkAttachment(file)}catch(err){return alert(err.message)}
    const btn=form.querySelector('button[type="submit"]');btn.disabled=true;btn.textContent='Создание...';
    let id;
    try{
      const result=await client.from('sd_tickets').insert({subject,description,category_id:Number(f.get('category')),priority:f.get('priority'),requester_id:session.user.id}).select('id').single();
      if(result.error)throw result.error;
      id=result.data.id;
    }catch(error){
      console.error(error);modal.close();await refresh();
      alert('Не удалось подтвердить создание заявки. Проверьте список заявок перед повторной отправкой. Подробности: '+(error?.message||'ошибка соединения'));
      return;
    }
    let uploadError=null;
    if(file){btn.textContent='Загрузка файла...';try{await uploadTicketAttachment(id,file)}catch(error){console.error(error);uploadError=error}}
    modal.close();await refresh();
    if(uploadError)alert(`Заявка SD-${id} создана, но файл не удалось прикрепить. Откройте её и попробуйте добавить файл ещё раз. Подробности: ${uploadError.message||'ошибка соединения'}`);
    else alert(`Заявка SD-${id} создана${file?' с вложением':''}.`);
  };
};
async function loadAdmin(){if(profile?.role!=='admin')return;const area=$('#admin-area');area.innerHTML='<section class="panel"><div class="panel-head">Загрузка...</div></section>';const [p,c,logs]=await Promise.all([client.from('sd_profiles').select('id,email,display_name,role').order('created_at'),client.from('sd_categories').select('*').order('name'),client.from('sd_audit_log').select('actor_id,action,details,created_at').order('created_at',{ascending:false}).limit(100)]);if(p.error||c.error||logs.error){area.textContent='Ошибка загрузки';return}area.innerHTML=`<section class="panel admin-block"><h2>Пользователи</h2><p>Новые пользователи появляются здесь после первого входа.</p>${p.data.map(u=>`<div class="admin-row"><span>${esc(u.display_name||u.email)}<small>${esc(u.email)}</small></span><select data-user="${esc(u.id)}">${Object.entries(roleNames).map(([k,v])=>`<option value="${k}" ${k===u.role?'selected':''}>${v}</option>`).join('')}</select></div>`).join('')}</section><section class="panel admin-block"><h2>Категории</h2>${c.data.map(x=>`<div class="admin-row"><span>${esc(x.name)}${x.active?'':' (отключена)'}</span><button class="login" data-cat="${x.id}" data-active="${x.active}">${x.active?'Отключить':'Включить'}</button></div>`).join('')}<form id="category-form" class="category-form"><input name="name" maxlength="100" placeholder="Новая категория" required><button class="primary">Добавить</button></form></section><section class="panel admin-block"><h2>Журнал действий</h2><p>Последние 100 событий. Обновите страницу для получения новых записей.</p><div class="audit-list">${logs.data.map(log=>{const actor=p.data.find(u=>u.id===log.actor_id), d=log.details||{};let target=d.ticket_id?'Заявка SD-'+d.ticket_id:d.category_name?'Категория: '+d.category_name:d.user_id?'Пользователь: '+(p.data.find(u=>u.id===d.user_id)?.email||'не найден'):'';return `<div class="audit-row"><div><strong>${esc(actor?.display_name||actor?.email||'Пользователь недоступен')}</strong><span>${esc(displayEvent(log.action))}${target?' · '+esc(target):''}</span></div><time>${new Date(log.created_at).toLocaleString('ru-RU')}</time></div>`}).join('')||'<p>Записей пока нет.</p>'}</div></section>`;area.querySelectorAll('[data-user]').forEach(x=>x.onchange=async()=>{const r=await client.rpc('sd_set_role',{p_user:x.dataset.user,p_role:x.value});if(r.error)fail(r.error);else alert('Роль обновлена');loadAdmin()});area.querySelectorAll('[data-cat]').forEach(x=>x.onclick=async()=>{const r=await client.from('sd_categories').update({active:x.dataset.active!=='true'}).eq('id',Number(x.dataset.cat));if(r.error)fail(r.error);await refresh();loadAdmin()});area.querySelector('#category-form').onsubmit=async e=>{e.preventDefault();let r=await client.from('sd_categories').insert({name:new FormData(e.target).get('name').trim()});if(r.error)fail(r.error);await refresh();loadAdmin()}}
document.querySelectorAll('.nav').forEach(b=>b.addEventListener('click',()=>setView(b.dataset.view)));if(window.supabase){client=window.supabase.createClient(projectUrl,publicKey);client.auth.getSession().then(({data,error})=>{if(error)fail(error);session=data.session;$('#login').hidden=!!session;$('#logout').hidden=!session;refresh()});client.auth.onAuthStateChange((_e,s)=>{session=s;$('#login').hidden=!!s;$('#logout').hidden=!s;setTimeout(refresh,0)});$('#login').onclick=async()=>{const {error}=await client.auth.signInWithOAuth({provider:'google',options:{redirectTo:location.href.split('?')[0].split('#')[0],queryParams:{prompt:'select_account'}}});if(error)fail(error)};$('#logout').onclick=()=>client.auth.signOut()}else{notice('Не удалось загрузить библиотеку','Проверьте подключение к интернету и обновите страницу.')}
