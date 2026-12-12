import { useEffect, useState } from 'react'
import { Ban, Cloud, HardDrive, QrCode, RotateCw, Smartphone } from 'lucide-react'
import type { Health } from '../shared'
import { api, mask, stamp } from './common'

const size = (bytes:number) => bytes < 1048576 ? (bytes/1024).toFixed(1)+' KB' : (bytes/1048576).toFixed(1)+' MB'
const permissions = { notifications:'通知', exactAlarm:'精确闹钟', notificationListener:'通知使用权', batteryUnrestricted:'电池无限制' } as const
export function Devices({ reveal }: { reveal:boolean }) {
  const [info,set] = useState<Health>()
  const [qr,show] = useState('')
  const [status,say] = useState('')
  const refresh = () => api.health().then(set)
  useEffect(()=>{
    void refresh()
    const interval = setInterval(refresh, 10000)
    return ()=>clearInterval(interval)
  },[])
  useEffect(()=>{
    if (!qr) return
    const timeout=setTimeout(()=>show(''),120000)
    return ()=>clearTimeout(timeout)
  },[qr])
  if (!info) return <p>正在读取设备状态…</p>
  return <section className="devices"><h1>设备配对与系统体检</h1>
    <div className="panel"><div className="line"><h2><Smartphone/>我的手机</h2>
      <button className="primary" onClick={async()=>show('data:image/svg+xml,'+encodeURIComponent(await api.pair()))}><QrCode/>配对新设备</button></div>
      <p>局域网 · {info.lan} {info.needsRepairing && '　请用手机扫码配对'}</p>
      {qr && <div className="pair"><img src={qr} alt="一次性配对二维码"/><div>手机与电脑连接同一网络后扫码<br/><small>二维码两分钟内有效，仅限一次</small></div></div>}
      {info.devices.map(d=><div className="device" key={d.id}>
        <div className="line"><b>{mask(d.name,reveal)}</b>{d.status==='REVOKED'?<small>已吊销</small>:
          <button className="danger" onClick={async()=>{
            if (!confirm('吊销后此设备将无法连接，确定吊销？')) return
            await api.revoke(d.id);show('');await refresh()
          }}><Ban/>吊销设备密钥</button>}</div>
        <p>最后握手　{d.last ? stamp(d.last) : '暂未收到回执'}</p>
        {d.status==='ACTIVE' && <div className="tools">{(Object.keys(permissions) as (keyof typeof permissions)[]).map(k=>
          <span key={k} className={'light '+d.permissions[k]}>{permissions[k]} · {d.permissions[k]===undefined?'未核实':d.permissions[k]?'正常':'受限'}</span>)}</div>}
      </div>)}
    </div>
    <form className="panel" onSubmit={async e=>{
      e.preventDefault()
      const form=e.currentTarget, fd=new FormData(form)
      await api.mail({ url:String(fd.get('url')).trim(), username:String(fd.get('username')), password:String(fd.get('password')) })
      form.querySelector('input[type=password]')!.setAttribute('value','')
      form.reset()
      await refresh();say('设置已保存')
    }}><h2><Cloud/>WebDAV 加密快递柜</h2>
      <p>只传加密小纸条，原图和录音留在本地。清空地址并保存即可停用。</p>
      <div className="fields" key={info.url+info.username}><label>服务地址<input type="url" name="url" placeholder="https://" defaultValue={info.url}/></label>
        <label>账号<input name="username" defaultValue={info.username}/></label>
        <label>应用密码<input name="password" type="password" autoComplete="new-password" placeholder={info.url?'留空保留原密码':'输入密码'}/></label></div>
      <div className="tools"><button className="primary">保存设置</button>
        <button type="button" disabled={!info.url} onClick={async()=>{say('正在尝试同步…');await api.sync();await refresh();say('已尝试同步，请以回执为准')}}><RotateCw/>立即同步</button>
        <small>{status}</small></div>
    </form>
    <div className="panel"><h2><HardDrive/>本地空间</h2><p>{info.root}</p>
      <div className="tools"><span>原件　{size(info.assets)}</span><span>索引与历史　{size(info.runtime)}</span></div>
      {!!info.shortcuts.length && <p className="danger">快捷键被占用　{info.shortcuts.join('、')}</p>}
    </div>
  </section>
}
