import type { BitableRow } from './ui/types/assistant'

export const kinds = {
  text:'文本', number:'数字', single:'单选', multiple:'多选', date:'日期',
  check:'复选框', person:'联系人', reminder:'关联提醒', attachment:'本地附件', formula:'公式',
}
export const colors = ['#DCE9FF','#FFE8CB','#DFD9FC','#D7F4E4','#FFDDE2','#CDEFF2','#F8EAC1']
export type Field = {
  id:string, name:string, kind:keyof typeof kinds, width?:number, currency?:boolean,
  options?:{label:string,color:string}[], formula?:string
}
export type Value = string | number | boolean | string[]
export type Row = {id:string, cells:Record<string,Value>}
export const views = {grid:'表格视图', board:'看板视图', calendar:'日历视图', gallery:'画册卡片视图'}
export const operations = ['包含','不包含','等于','不等于','大于','小于','为空','不为空'] as const
export type Filter = {field:string, op:typeof operations[number], value:string}
export type View = {
  id:string, name:string, kind:keyof typeof views, hidden:string[], filters:Filter[],
  sort?:{field:string, desc:boolean}, group?:string, collapsed?:string[], height?:number,
  frozen?:string, date?:string, status?:string, stats?:Record<string,string>
}
export type Base = { fields:Field[], views:View[], records:Row[], active?:string }
export function upgradeBase(rows:BitableRow[]=[]):Base {
  const options = [...new Set(['待联系','比价中','已付订金','待验收','已确认',...rows.map(r=>r.status)])]
  const fields:Field[] = [
    {id:'title',name:'名称',kind:'text',width:230},
    {id:'vendorOrPlace',name:'商家或地点',kind:'text'},
    {id:'status',name:'状态',kind:'single',options:options.map((label,i)=>({label,color:colors[i%colors.length]}))},
    {id:'amount',name:'金额',kind:'number',currency:true},
    {id:'keyDate',name:'日期',kind:'date'},
    {id:'linkedReminderId',name:'提醒',kind:'reminder'},
    {id:'linkedDocTitle',name:'文档',kind:'text'},
    {id:'evidenceNote',name:'证据',kind:'text'},
    {id:'notes',name:'备注',kind:'text'},
  ]
  return {fields, views:(Object.keys(views) as View['kind'][]).map(kind=>({kind,id:kind,name:views[kind],hidden:[],filters:[]})),
    records:rows.map(({id,...cells})=>({id,cells}))}
}

// Evaluate only field references and arithmetic. Never execute file contents as JS.
function calculate(expression:string, fields:Field[], row:Row) {
  const source=expression.replace(/^\s*=/,'').replace(/\[([^\]]+)\]/g,(_,name)=>{
    const field=fields.find(f=>f.name===name||f.id===name)
    return field?'('+Number(row.cells[field.id]||0)+')':'?'
  }).replace(/\s/g,'')
  let i=0
  function atom():number {
    if(source[i]==='-'){i++;return -atom()}
    if(source[i]==='(') {i++; const v=sum(); return source[i++]===')'?v:NaN}
    const m=/^(?:\d+\.?\d*|\.\d+)/.exec(source.slice(i))
    if(!m)return NaN
    i+=m[0].length
    return Number(m[0])
  }
  function product(){
    let v=atom()
    while(source[i]==='*'||source[i]==='/') v=source[i++]==='*'?v*atom():v/atom()
    return v
  }
  function sum(){
    let v=product()
    while(source[i]==='+'||source[i]==='-') v=source[i++]==='+'?v+product():v-product()
    return v
  }
  if(!source)return ''
  if(source.length>1024)return '#错误'
  const n=sum()
  return i===source.length&&Number.isFinite(n)?Number(n.toPrecision(14)):'#错误'
}

export function cellValue(field:Field,row:Row,fields:Field[]):Value {
  return field.kind==='formula'?calculate(field.formula??'',fields,row):row.cells[field.id]??''
}
export function matchesFilter(value:string, filter:Filter) {
  const a=value.toLowerCase(), b=filter.value.toLowerCase()
  const cmp=a.localeCompare(b,'zh-CN',{numeric:true})
  switch(filter.op) {
    case '包含':return a.includes(b)
    case '不包含':return !a.includes(b)
    case '等于':return a===b
    case '不等于':return a!==b
    case '为空':return !a
    case '不为空':return !!a
    case '大于':return Number.isFinite(+a)&&Number.isFinite(+b)?+a>+b:cmp>0
    case '小于':return Number.isFinite(+a)&&Number.isFinite(+b)?+a<+b:cmp<0
  }
}
