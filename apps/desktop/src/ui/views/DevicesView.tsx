import { useEffect, useState } from 'react'
import { Cloud, QrCode, Smartphone, HardDrive } from 'lucide-react'
import {useAssistant} from '../context/AssistantContext'
import type { Health } from '../../shared'

const api=window.assistant
export function DevicesView(){
  const {state,refresh,showToast,flush,undoToast}=useAssistant()
  const [info,set]=useState<Health>()
  const [qr,show]=useState('')
  const reload=()=>api.health().then(set)
  useEffect(()=>{void reload();const timer=setInterval(reload,10000);return ()=>clearInterval(timer)},[])
  useEffect(()=>{if(qr){const id=setTimeout(()=>show(''),120000);return ()=>clearTimeout(id)}},[qr])
  if(!info)return <div className="paper">正在读取设备…</div>
  const permissions={notifications:'通知',exactAlarm:'精确闹钟',notificationListener:'通知使用权',batteryUnrestricted:'电池无限制'}
  return (
    <div className="h-full overflow-y-auto px-6 py-5">
      <div className="max-w-[1100px] mx-auto space-y-5">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-[19px] font-semibold text-[#1C211E]">
              设备配对、WebDAV 加密快递柜与系统体检
            </h1>
            <p className="text-[12.5px] text-[#6B7670] mt-0.5">
              零自建服务器、端到端加密、本地开放文件夹 100% 可冷重建。
            </p>
          </div>
          {state.demo&&<button className="chip" onClick={async()=>{
            if(!confirm('清除演示样本？自行新增的资料将保留。'))return
            await flush();const token=await api.clearDemo();await refresh();if(token)undoToast(token)
          }}>清空演示数据，初始化空白个人库</button>}
        </div>

        {/* Row 1: Paired Android Phone & One-Time LAN QR */}
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] gap-5 items-start">
          {/* Paired Android Phone Card */}
          <section className="bg-white rounded-xl border border-[#E5E7E2] p-5 space-y-4">

          <h2 className="flex gap-2 font-semibold"><Smartphone size={18}/>我的手机 · {info.needsRepairing?'请重新扫码配对':info.devices.some(d=>d.status==='ACTIVE')?'已配对':'尚未配对'}</h2>
          {!info.devices.length&&<p className="text-xs">请在同一局域网内使用手机扫码</p>}
          {info.devices.map(d=><section className="space-y-3 text-sm" key={d.id}>
            <b>{d.name}</b> · 最后握手 {d.last?new Date(d.last).toLocaleString():'尚无回执'}
            {d.status==='REVOKED'?<span> · 已吊销</span>:<>
            <div className="grid grid-cols-2 gap-2">{(Object.keys(permissions) as (keyof typeof permissions)[]).map(k=>
              <span key={k} className={'p-2 rounded text-xs '+(d.permissions[k]?'text-[#137660] bg-[#EBF5F2]':'bg-[#FDF6E7] text-[#9A5B13]')}>
              ● {permissions[k]} · {d.permissions[k]===undefined?'未知':d.permissions[k]?'正常':'受限'}</span>)}</div>
            <button className="chip !text-red-800" onClick={async()=>{
              if(!confirm('确认吊销 '+d.name+' 并轮换快递柜密钥？'))return
              await api.revoke(d.id);show('');await reload()
            }}>吊销旧手机密钥</button></>}
          </section>)}</section>
          {/* One-Time LAN QR Pairing Card */}
          <section className="bg-white rounded-xl border border-[#E5E7E2] p-5 flex flex-col justify-between space-y-4">
            <div>
              <div className="flex items-center justify-between">
                <h2 className="text-[14.5px] font-semibold text-[#1C211E] flex items-center gap-1.5">
                  <QrCode className="w-4 h-4 text-[#137660]" />
                  <span>局域网扫码配对</span>
                </h2>
              </div>
              <p className="text-[12px] text-[#6B7670] mt-1 leading-relaxed">
                仅含局域网地址、短期配对码与公钥指纹，不含长期对称密钥，扫完即焚。
              </p>

            </div>
            {qr&&<img alt="一次性配对二维码" className="mx-auto w-48" src={qr}/>}
            <button className="chip chosen" onClick={async()=>show('data:image/svg+xml,'+encodeURIComponent(await api.pair()))}>生成两分钟配对码 · {info.lan}</button>
          </section>
        </div>
        {/* Row 2: Free WebDAV E2EE Dead-Drop + Local Escape Hatch & Health Check */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
          {/* WebDAV E2EE Dead-Drop Config */}
          <section className="bg-white rounded-xl border border-[#E5E7E2] p-5 space-y-4">
            <div>
              <h2 className="text-[14.5px] font-semibold text-[#1C211E] flex items-center gap-1.5">
                <Cloud className="w-4 h-4 text-[#35547A]" />
                <span>免费 WebDAV 端到端加密快递柜</span>
              </h2>
              <p className="text-[12px] text-[#6B7670] mt-1 leading-relaxed">
                不买云服务器，仅借用免费 WebDAV 传 <code className="font-mono">&lt;64KB</code> AES-256-GCM 加密乱码小纸条，电脑关机也能留话，取走即焚。
              </p>
            </div>


          <form key={info.url+info.username} className="space-y-3 text-sm" onSubmit={async e=>{
            e.preventDefault();const form=e.currentTarget, data=new FormData(form)
            await api.mail({url:String(data.get('url')).trim(),username:String(data.get('username')),password:String(data.get('password'))})
            form.reset();await reload();showToast('已保存加密设置')
          }}>
            <input className="field" name="url" type="url" defaultValue={info.url} placeholder="HTTPS 服务地址，留空停用"/>
            <input className="field" name="username" defaultValue={info.username} placeholder="账号"/>
            <input className="field" name="password" type="password" autoComplete="new-password" placeholder="应用密码，原账号留空保留"/>
            <button className="chip chosen">保存设置</button>
            <button type="button" className="chip" disabled={!info.url} onClick={async()=>{await api.sync();await reload();showToast('已尝试同步，请以手机回执为准')}}>立即同步</button>
          </form></section>
          <section className="paper space-y-3"><h2 className="font-semibold flex gap-2"><HardDrive size={16}/>本地开放目录与空间</h2>
            <p className="break-all">{info.root}</p>
            <p>原件 {(info.assets/1048576).toFixed(2)} MB · 索引与历史 {(info.runtime/1048576).toFixed(2)} MB</p>
            <p>{info.shortcuts.length?'快捷键被占用 '+info.shortcuts.join('、'):'快捷键已注册 · Ctrl+Alt+R / Ctrl+Alt+N'}</p>
          </section>
        </div>
      </div>
    </div>
  )
}
