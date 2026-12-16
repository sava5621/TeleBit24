import {execFileSync} from 'node:child_process'
import {createReadStream,readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {repo,assetName} from '../app/updates.cjs'

const pkg=JSON.parse(readFileSync('package.json','utf8'))
const tag='v'+pkg.version
if(!/^v\d+\.\d+\.\d+$/.test(tag)||pkg.repository!=='github:'+repo)throw Error('Check release configuration')
const output=(cmd,args)=>execFileSync(cmd,args,{encoding:'utf8',windowsHide:true}).trim()
const git=(...args)=>output('git',args)
if(git('status','--porcelain')||git('rev-parse','HEAD')!==git('rev-parse',tag+'^{commit}'))throw Error('Expected a clean checkout at '+tag)
const gh=(...args)=>output('gh',args)
const repository=['--repo','github.com/'+repo]
const api=endpoint=>JSON.parse(gh('api','--hostname','github.com','repos/'+repo+'/'+endpoint))
const hashes=new Map()
for(const name of [assetName,assetName+'.sha256']){
  const hash=createHash('sha256')
  for await(const part of createReadStream('release/'+name))hash.update(part)
  hashes.set(name,hash.digest('hex'))
}
if(readFileSync('release/'+assetName+'.sha256','utf8').trim()!==hashes.get(assetName)+'  '+assetName)throw Error('Mismatched checksum file')
if(api('commits/'+tag).sha!==git('rev-parse','HEAD'))throw Error('The published tag points to another revision')
const notes=[
  '## Установка для Windows x64',
  'Скачайте [TeleBit24-Setup-x64.exe](https://github.com/'+repo+'/releases/download/'+tag+'/'+assetName+') и запустите его. Права администратора не нужны. Установщик без цифровой подписи может вызвать предупреждение Windows.',
  'После установки откройте TeleBit24 из меню «Пуск». Укажите адрес облачного Битрикс24 и войдите в своём аккаунте.',
  ...(tag==='v1.7.0'?['## Что нового','Первый публичный выпуск TeleBit24. Добавлены выделение упоминаний, предпросмотр таблиц с поиском и выбором листа, проверка и установка обновлений через GitHub Releases. Для нового профиля нужен повторный вход.']:[]),
  ...(tag==='v1.7.1'?['## Что нового','Новый логотип TeleBit24 на экране входа, в окне обновлений, в трее, на ярлыках и в установщике Windows. В [руководстве со скриншотами](https://github.com/'+repo+'#readme) показано, как пользоваться чатами и папками, Markdown, таблицами, голосовыми сообщениями, реакциями и задачами.']:[]),
  ...(tag==='v1.8.0'?['## Что нового',
    '- Доска задач с перетаскиванием, поиском и подтверждением смены статуса. Просроченные задачи сохраняют свой статус.',
    '- Расширенная форма задачи с выбором участников, проекта, родительской задачи, тегов, дат, оценки времени и контроля выполнения.',
    '- Создание групп и отдельная вкладка чатов задач с запоминающимися узорами.',
    '- Масштабирование фотографий под курсором и перемещение мышью. Встроенный каталог эмодзи, поиск и оттенки кожи.',
    '- Предпросмотр ссылок из данных Битрикс24. Внешние сайты загружаются только по нажатию.',
    '- Синий заголовок окна в обеих темах и обновлённые значки Windows.',
    '[Руководство со скриншотами](https://github.com/'+repo+'#readme)']:[]),
  ...(tag==='v1.8.1'?['## Восстановление сеанса',
    'Если Битрикс24 ещё помнит вход, TeleBit24 восстанавливает сеанс в фоне без закрытия чата и потери черновика. После выхода компьютера из сна приложение заново подключается к каналу уведомлений.',
    'Временные ошибки сервера больше не вызывают сообщение об истечении сеанса. Отправку сообщений и изменения задач приложение автоматически не повторяет. При смене аккаунта или необходимости подтвердить вход потребуется авторизация.']:[]),
  ...(tag==='v1.8.2'?['## Проверка правописания в чатах',
    'Нажмите правой кнопкой мыши на подчёркнутое слово и выберите исправление. Ctrl+Z возвращает исходный текст. Работает в чатах и обсуждениях задач.',
    'Красным отмечаются возможные опечатки, синим — некоторые ошибки согласования и выбора формы слова на русском языке. Проверка выполняется локально. Автоматической замены и отправки текста во внешние сервисы проверки нет.',
    '[Пример исправления](https://github.com/'+repo+'#проверка-сообщения-перед-отправкой)']:[]),
  ...(tag==='v1.8.3'?['## Предпросмотр ссылок в чатах и черновиках',
    'Готовые карточки Битрикс24 по-прежнему появляются сразу. Кнопка «Предпросмотр через OpenUnfurl» передаёт стороннему сервису адрес публичной страницы с параметрами. Если сервис не ответит за 4 секунды, вернёт ошибку или пустой результат, TeleBit24 сам загрузит страницу.',
    'Ссылки на портал и распознанные ссылки с токенами или приглашениями обходят сервис. Не запрашивайте предпросмотр конфиденциальных ссылок. [Подробнее о передаче данных](https://github.com/'+repo+'/blob/'+tag+'/SECURITY.md)']:[]),
  ...(tag==='v1.8.4'?['## Чаты, голосовые сообщения и предпросмотр ссылок',
    '- Правый клик открывает меню сообщения. Свои сообщения можно редактировать и удалять с подтверждением. В меню также доступны ответ и копирование.',
    '- Рядом со скачиванием фотографии появилась кнопка копирования снимка целиком. Вставьте его через Ctrl+V.',
    '- В плеере обновлена звуковая дорожка. Нажмите A для расшифровки, Shift + щелчок по A запускает распознавание сразу на компьютере.',
    '- Карточки ссылок занимают доступную ширину сообщения и сохраняются локально. Теперь при прокрутке чата публичные ссылки автоматически передаются OpenUnfurl, если карточки ещё нет. Для ручной загрузки отключите «Автопросмотр ссылок» в меню. [Подробнее о передаче данных](https://github.com/'+repo+'/blob/'+tag+'/SECURITY.md)']:[]),
  'SHA-256\n\n    '+hashes.get(assetName)
].join('\n\n')
console.log('Preparing '+repo+' '+tag)
gh('release','create',tag,...repository,'--draft','--verify-tag','--title','TeleBit24 '+pkg.version,'--notes',notes,
  ...[...hashes.keys()].map(name=>'release/'+name))
const draft=api('releases?per_page=100').find(r=>r.tag_name===tag&&r.draft)
if(!draft||draft.assets.length!==hashes.size)throw Error('Review release draft and uploads')
for(const [name,hash] of hashes){
  const asset=draft.assets.find(a=>a.name===name)
  if(asset?.state!=='uploaded'||asset.digest!=='sha256:'+hash)throw Error('Check GitHub asset digest: '+name)
}
console.log(gh('release','edit',tag,...repository,'--draft=false','--latest'))
