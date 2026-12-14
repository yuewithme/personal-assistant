import { Monitor } from 'lucide-react'
import { Drawer } from '../components/Controls'
import { useApp } from '../context/AssistantContext'
import { permissions } from '../types/assistant'

export function Connection(){
  const {db,update}=useApp()
  return <Drawer title="连接与权限">
    <button className="toggle" role="switch" aria-checked={db.connected}
      onClick={()=>update(d=>{d.connected=!d.connected})}><Monitor size={18}/>连接我的电脑<i/></button>
    <h3>手机权限</h3>
    {(Object.keys(permissions) as (keyof typeof permissions)[]).map(k=>
      <button key={k} className="toggle" role="switch" aria-checked={db.permissions[k]}
        onClick={()=>update(d=>{d.permissions[k]=!d.permissions[k]})}>{permissions[k]}<i/></button>)}
  </Drawer>
}
