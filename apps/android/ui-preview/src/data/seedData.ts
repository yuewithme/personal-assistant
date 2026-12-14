import { examples } from '../../../../desktop/src/main/examples'
import { upgradeBase } from '../../../../desktop/src/bitable'
import { dateKey,dayAfter } from '../../../../desktop/src/shared'
import { wallTimeToMs } from '@assistant/core/src/time'
import { zone,parseChineseCapture } from '../utils/chineseParser'
import { collect,reminder } from './actions'
import type { Library,ScreenshotAsset } from '../types/assistant'

export const album:ScreenshotAsset[]=[
  {id:'quote',template:'quote_sheet',caption:'书柜报价单',timestamp:'11:24:02'},
  {id:'glass',template:'board_chat',caption:'封边与长虹玻璃',timestamp:'11:24:09'},
  {id:'deposit',template:'deposit_term',caption:'订金与安装约定',timestamp:'11:24:14'},
]

export function seed(now=Date.now()):Library{
  const sample=examples()
  const today=dateKey(now)
  const db:Library={
    projects:sample.projects,people:sample.people,commitments:sample.commitments,files:sample.files,
    folders:sample.folders,inventory:sample.inventory,candidatePairs:sample.candidatePairs,
    ledgerEntries:sample.ledgerEntries.map(e=>({...e,dateStr:today})),
    streamItems:[],todos:[],removed:[],connected:true,pauseUntil:0,
    permissions:{notifications:true,exactAlarm:true,notificationListener:true,batteryUnrestricted:true}
  }
  const stages=['讨论过','已决定','已验证','已执行','已验收']
  for(const p of db.projects)for(const item of p.briefItems){
    item.statement=item.statement.replace('（138-****-4920）','')
  }
  for(const f of db.files){
    if(f.markdownContent)f.markdownContent=f.markdownContent
      .replace('E3 已验证','已验证')
      .replace(/`E([1-5])_[A-Z_]+`/g,(_,n)=>stages[Number(n)-1])
    f.path='docs/'+f.folderName+'/'+f.name+(f.kind==='bitable'?'.bitable.json':'')
    if(f.kind!=='bitable')continue
    f.base=upgradeBase(f.bitableRows)
    delete f.bitableRows
    if(f.projectId==='proj-bookcase'){
      f.base.fields.push({id:'person',kind:'person',name:'联系人'})
      f.base.records[0].cells.person='person-zhang'
    }
  }
  // Desktop samples contain projects and commitments but materialize reminders only on Vault initialization.
  function task(title:string,when:string,projectId?:string){
    const input=parseChineseCapture(when,undefined,'reminder',now)
    const t=reminder({...input,title},projectId)
    db.todos.push(t)
    return t
  }
  for(const p of db.projects){
    const step=p.steps.find(s=>s.status==='current')
    if(!step)continue
    const title=step.contactId==='person-zhang'?'跟张师傅确认玻璃门改图':p.id==='proj-m1'?'完成桌面工作台与数据对接':step.title
    const t=task(title,step.followUpTime??'',p.id)
    step.reminderId=t.id
    const c=db.commitments.find(c=>c.projectId===p.id&&c.personId===step.contactId)
    if(c){c.reminderId=t.id;c.stepId=step.id;step.commitmentId=c.id}
  }
  for(const c of db.commitments)if(!c.reminderId){
    const title=c.id==='com-1'?'发给小李附件迁移示例':c.title
    c.reminderId=task(title,c.dueLabel,c.projectId).id
  }

  for(const p of db.people)p.contactInfo=p.contactInfo.split(' · 139-****')[0]
  db.people[0].contactInfo='微信：木作张师傅 · 138-6712-4098'
  db.people.push({id:'person-lin',name:'林总',role:'华东渠道合作方',circle:'同事与合作',resources:'年度顾问合同',
    contactInfo:'139-1024-8851',lastContacted:'昨天',cadenceHint:'',communicationPref:'下午三点后方便接电话，提前发简明要点。',
    privateNote:'补充合同盖章后用顺丰寄回。',lentOrBorrowed:[],financialHistory:[],lifeHooks:[]})
  const lin=task('问林总纸质合同是否寄出','今天 16:30')
  db.commitments.unshift({id:'com-lin',direction:'waiting_on',personName:'林总',personId:'person-lin',title:'寄回盖章合同',
    reminderId:lin.id,status:'open',dueLabel:'今天 16:30',contextNote:'同时把扫描件发微信。'})
  const install=task('问张师傅长虹玻璃门是否包安装','今天 14:00','proj-bookcase')
  task('去丰巢取灯带样品','今天 18:30','proj-bookcase')
  task('对比两款五金铰链','','proj-bookcase')
  task('核对客厅吸顶灯尺寸','')
  Object.assign(task('核对书柜订金 ¥300 转账回执','今天 09:30','proj-bookcase'),{completed:true,completedOn:today})
  const visit=task('张师傅上门复尺','周四 14:00','proj-bookcase')
  visit.forks=['14:00','16:00'].map((time,i)=>{
    const at=wallTimeToMs(visit.dateStr,time,zone)
    return {opId:'visit-'+i,deviceId:i?'电脑':'手机',eventTimeMs:at,notifyTimeMs:at}
  })

  collect(db,{spokenNote:'林总带走了两份补充合同，周五前盖章寄回，扫描件发微信。'},wallTimeToMs(dayAfter(today,-1),'18:10',zone))
  collect(db,{spokenNote:'书房插座离地 320 毫米，记得给背板留好过线孔。',projectId:'proj-bookcase'},wallTimeToMs(today,'09:46',zone))
  collect(db,{sourceType:'voice_memo',sourceLabel:'语音',audioDurationSec:14,projectId:'proj-bookcase',
    spokenNote:'张师傅报价一千二百八十元，下午两点记得问清楚长虹玻璃门包不包安装。'},wallTimeToMs(today,'11:20',zone))
  album.forEach((photo,i)=>{
    const r=collect(db,{photos:[photo],projectId:'proj-bookcase',ocrText:'书柜报价、玻璃选样与订金凭证'},wallTimeToMs(today,'11:24',zone)+[2,9,14][i]*1000)
    install.streamItemId=r.id
  })
  return db
}
