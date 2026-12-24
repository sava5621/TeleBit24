export function createDemo() {
  const people = ['Алексей Волков','Анна Соколова','Илья Морозов','Мария Левина','Марк Ким','Софья Орлова','Никита Панов','Лиза Андреева']
    .map((name,i)=>({id:i+1,name,online:[1,2,4,7].includes(i)}))
  const now=new Date()
  const at=(ago)=>new Date(now-ago*60000).toISOString()
  const line=(id,author_id,text,ago,params)=>({id,author_id,text,date:at(ago),params})
  const history={
    chat20:[
      line(201,2,'Доброе утро! Собрала обложки для летней коллекции ☀️',96),
      line(202,2,'Как вам вариант с маяком? Хочется оставить больше воздуха вокруг названия.',94),
      line(203,1,'Мне нравится! И цвет отлично сочетается с фотографиями.',78),
      line(204,3,'[USER=1]Алексей Волков[/USER], на телефоне заголовок читается?',57),
      line(205,2,'Да, проверила на двух экранах. Вот обе версии',46),
      {...line(206,2,'',45),file:{name:'Обложки коллекции.pdf',size:2486168,id:128}},
      line(207,1,'Оставляем первую. Я подготовлю тексты к встрече 👍',32,{REPLY_ID:206}),
      line(208,3,'Тогда встречаемся в 16:00?',16),
      line(209,1,'Да, всё в силе!',9),
      line(210,2,'Отлично, до встречи!',4)
    ]
  }
  const projects = [
    ['chat20','Дизайн-студия','',0,0,'palette',7],
    ['2',null,'Спасибо! Забрала в работу',8,2],
    ['chat24','Запуск сайта','Новая версия уже на тестовом сервере',22,4,'rocket',12],
    ['3',null,'Посмотри, пожалуйста, смету',36,0],
    ['4',null,'Договорились, тогда завтра',51,0],
    ['chat27','Маркетинг','Заказали образцы для съёмки',63,5,'loud',9],
    ['5',null,'Можешь скинуть ссылку?',77,0],
    ['6',null,'Встреча в переговорной на втором этаже',118,0],
    ['chat29','Книжный клуб','В этот раз читаем «Солярис»',194,0,'book',21],
    ['7',null,'Всё получилось, спасибо!',1260,0],
    ['8',null,'Файлы уже в общей папке',1700,0]
  ]
  const items = projects.map(([id,title,text,time,counter,icon,count],i)=>{
    const u = people[Number(id)-1]
    if (!history[id]) history[id]=[line(i*100+1000,1,'Привет! Есть новости?',time+32),line(i*100+1001,u?.id||4,text,time)]
    return {id,title:title||u.name,user:u,chat_id:100+i,pinned:i===0,icon,chat:{user_counter:count},message:history[id].at(-1),counter}
  })
  const tasks=[
    ['Подготовить тексты для коллекции',1,2,-140,3,'Собрать финальные заголовки и описания для пяти карточек. Согласовать с командой перед встречей.','Летняя коллекция'],
    ['Согласовать обложку',2,1,-240,2,'Проверить версии для мобильного и большого экрана.','Летняя коллекция'],
    ['Проверить вёрстку на телефоне',3,4,210,3,'Проверить каталог и корзину.','Запуск сайта'],
    ['Собрать обратную связь',1,1,-1400,2,'Записать замечания после презентации.','Дизайн-студия'],
    ['Выбрать студию для съёмки',4,1,-2800,2,'Нужен зал с естественным светом.','Маркетинг'],
    ['Подготовить макеты визиток',2,1,-6200,2,'','Дизайн-студия'],
    ['Обновить список подрядчиков',1,3,2000,5,'','Маркетинг']
  ].map(([title,responsibleId,createdBy,time,status,description,group],i)=>({id:1142-i,title,responsibleId,createdBy,
    responsible:people[responsibleId-1],creator:people[createdBy-1],deadline:at(time),changedDate:at(i*60),status,description,priority:i===0?2:1,group:{name:group},chatId:i===0?100:0}))
  tasks[0].chatId=20100
  history.chat20100=history.chat20.map(m=>({...m,id:m.id+1000,params:m.params?.REPLY_ID?{REPLY_ID:m.params.REPLY_ID+1000}:m.params}))
  const projectsList=[...new Set(tasks.map(t=>t.group.name))].map((NAME,i)=>({ID:i+1,NAME}))
  for(const t of tasks)t.groupId=projectsList.find(row=>row.NAME===t.group.name).ID
  tasks[0].accomplicesData=[people[2]]
  tasks[0].auditorsData=[people[3]]
  tasks[0].ufTaskWebdavFiles=[11,12]
  tasks[0].createdDate=at(2300)
  tasks[0].tags=['Тексты','Каталог']
  const sample=new Blob(['Товар,Цвет,Артикул,Описание\nБлокнот,Синий,014,Готово\nПапка,Серый,025,На проверке\nПенал,Зелёный,032,В работе'],{type:'text/csv'})
  let serial=5000
  const groups={}
  return {user:people[0],async call(name,p) {
    switch (name) {
      case 'recent':return {items}
      case 'notices':return {users:people,notifications:[
        {id:23,author_id:2,date:at(12),text:'Добавила комментарий к задаче [URL=/company/personal/user/1/tasks/task/view/1142/]Подготовить тексты для коллекции[/URL]',notify_read:'N'},
        {id:22,author_id:3,date:at(42),text:'Перенёс срок задачи «Обсудить вёрстку на телефоне»',notify_tag:'TASKS|TASK|1140',notify_read:'N'},
        {id:19,author_id:4,date:at(1440),text:'Пригласила вас в рабочую группу «Дизайн-студия»',notify_read:'Y'}
      ]}
      case 'members':return groups[p.id]||people.slice(0,7)
      case 'createGroup':{
        const chatId=++serial,id='chat'+chatId
        groups[id]=people.filter(person=>person.id===1||p.users.map(Number).includes(person.id))
        history[id]=[]
        items.unshift({id,chat_id:chatId,title:p.title,chat:{user_counter:groups[id].length}})
        return chatId
      }
      case 'projects':return projectsList.filter(g=>g.NAME.toLowerCase().includes((p.query||'').toLowerCase()))
      case 'pins':return {pins:p.chatId===100?[history.chat20[7],history.chat20[1]].map(m=>({id:m.id,messageId:m.id,message:m})):[]}
      case 'reaction':return true
      case 'history':return {messages:p.before?[]:history[p.id]||[],users:people,reactions:p.id==='chat20'?[{messageId:207,reactionCounters:{like:2,redHeart:1},reactionUsers:{like:[2,3],redHeart:[4]}}]:[]}
      case 'people':return people.filter(u=>u.name.toLowerCase().includes(p.query.toLowerCase()))
      case 'tasks':return {tasks}
      case 'searchTasks':{
        const term=p.query.trim().toLowerCase()
        const found=tasks.filter(t=>String(t.id)===term.replace(/^[№#]\s*/,'')||
          t.title.toLowerCase().includes(term)||(term.startsWith('#')&&t.tags?.some(tag=>tag.toLowerCase()===term.slice(1))))
        return {tasks:found,next:null}
      }
      case 'forwardMessage':return {id:++serial}
      case 'taskDetails':return {task:tasks.find(t=>t.id==p.id),...(p.id==1142?{
        files:[{id:11,name:'План коллекции.pdf',size:1682034,label:'Задача'},{id:12,name:'Карточки товаров.csv',blob:sample,size:sample.size,label:'Задача'}],
        checklist:[{id:1,title:'Проверить названия товаров',done:true},{id:2,title:'Согласовать описания с Анной',done:false}]}:{})}
      case 'saveTask':{
        const old=tasks.find(t=>t.id==p.id)
        const t={...old,...p,id:p.id||++serial,responsibleId:p.responsible,createdBy:old?.createdBy||1,priority:p.important?2:1,
          responsible:people[p.responsible-1],changedDate:at(0)}
        if(p.helpers)t.accomplicesData=people.filter(u=>p.helpers.includes(String(u.id)))
        if(p.watchers)t.auditorsData=people.filter(u=>p.watchers.includes(String(u.id)))
        if(p.projectId!=null){t.groupId=p.projectId;t.group={name:projectsList.find(g=>g.ID==p.projectId)?.NAME}}
        if(p.minutes!=null)t.timeEstimate=p.minutes*60
        if(p.control!=null)t.taskControl=p.control
        if(p.flexible!=null)t.allowChangeDeadline=p.flexible
        if(p.workTime!=null)t.matchWorkTime=p.workTime
        if(p.startPlan!=null){t.startDatePlan=p.startPlan;t.endDatePlan=p.endPlan}
        if(old)tasks[tasks.indexOf(old)]=t
        else tasks.unshift(t)
        return t
      }
      case 'start':case 'pause':case 'renew':case 'complete':case 'defer':case 'approve':case 'disapprove':{
        const t=tasks.find(t=>t.id==p.id)
        t.status={start:3,pause:2,renew:2,complete:t.taskControl&&t.createdBy!=1&&t.createdBy!=t.responsibleId?4:5,defer:6,approve:5,disapprove:2}[name]
        t.changedDate=at(0)
        return {task:t}
      }
      case 'send':return {id:++serial,file:p.file && {id:serial,name:p.file.name,size:p.file.size,isVoiceNote:!!p.file.voice,isTranscribable:false,
        blob:new Blob([Uint8Array.from(atob(p.file.content),c=>c.charCodeAt(0))],{type:p.file.voice?(p.file.name.endsWith('m4a')?'audio/mp4':'audio/webm'):p.file.mime})}}
      case 'editMessage':
      case 'deleteMessage': return true
      case 'download':
        if(!p.blob)throw Error('В деморежиме доступны только примеры вложений')
        return window.telebit24.call('downloadDemo',{name:p.name,bytes:new Uint8Array(await p.blob.arrayBuffer())})
      case 'revealDownload': return window.telebit24.call(name,{id:p.id})
    }
  }}
}
