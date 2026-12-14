import type { ICellData, IStyleData, IWorkbookData, IWorksheetData, LocaleType } from '@univerjs/presets'
import type { Cell, BorderStyle, Workbook } from 'exceljs'
import type { SpreadsheetCellStyle, SpreadsheetSheet } from '../ui/types/assistant'
import { randomUUID } from 'node:crypto'

function workbook(name:string):IWorkbookData {
  return {id:randomUUID(), name:name.replace(/\.(sheet\.json|xlsx)$/i,''), locale:'zhCN' as LocaleType,
    appVersion:'1.6.3', sheetOrder:[], sheets:{}, styles:{}}
}
function addSheet(book:IWorkbookData,id:string,name:string,rows:number,cols:number,x=0,y=0):IWorksheetData {
  book.sheetOrder.push(id)
  return book.sheets[id]={
    id,name,tabColor:'',hidden:0,freeze:{xSplit:x,ySplit:y,startColumn:x||-1,startRow:y||-1},
    rowCount:Math.max(1000,rows),columnCount:Math.max(26,cols),zoomRatio:1,scrollTop:0,scrollLeft:0,
    defaultColumnWidth:96,defaultRowHeight:25,mergeData:[],cellData:{},rowData:{},columnData:{},
    rowHeader:{width:48},columnHeader:{height:25},showGridlines:1,gridlinesColor:'#DEE0E3',rightToLeft:0,
  }
}

const horizontal=['left','center','right'] as const
const vertical=['top','middle','bottom'] as const
const sides={l:'left',r:'right',t:'top',b:'bottom'} as const
const borders=['','thin','hair','dotted','dashed','dashDot','dashDotDot','double','medium','mediumDashed','mediumDashDot','mediumDashDotDot','slantDashDot','thick']
function legacyStyle(s:SpreadsheetCellStyle):IStyleData {
  const digits=Math.max(0,Math.min(15,s.decimals??2))
  const decimal=digits?'.'+'0'.repeat(digits):''
  return {ff:s.fontFamily,fs:s.fontSize,bl:s.bold?1:0,it:s.italic?1:0,ul:s.underline?{s:1}:undefined,st:s.strike?{s:1}:undefined,
    cl:s.color?{rgb:s.color}:undefined,bg:s.bg?{rgb:s.bg}:undefined,tb:s.wrap?3:0,
    ht:s.align?horizontal.indexOf(s.align)+1:0,vt:s.vAlign?vertical.indexOf(s.vAlign)+1:0,
    n:s.numFormat==='currency'?{pattern:'"¥"#,##0'+decimal}:s.numFormat==='percent'?{pattern:'0'+decimal+'%'}:
      s.decimals!=null?{pattern:'0'+decimal}:undefined}
}
export function upgradeWorkbook(name:string,sheets:SpreadsheetSheet[]=[]){
  const book=workbook(name)
  if(!sheets.length)addSheet(book,randomUUID(),'工作表 1',0,0)
  for(const old of sheets){
    const sheet=addSheet(book,old.id,old.name,old.rows.length,old.columns.length,old.freezeCols)
    sheet.mergeData=(old.merges??[]).map(({startRow,endRow,startCol,endCol})=>({startRow,endRow,startColumn:startCol,endColumn:endCol}))
    old.columns.forEach((k,j)=>{if(old.colWidths?.[k])sheet.columnData[j]={w:old.colWidths[k]}})
    old.rows.forEach((r,i)=>{
      if(r.height)sheet.rowData[i]={h:r.height}
      old.columns.forEach((k,j)=>{
        const text=r.cells[k],f=r.formulas?.[k],style=r.styles?.[k],note=old.comments?.[i+':'+j]
        if(!text&&!f&&!style&&!note)return
        const v=/^-?(0|[1-9]\d{0,14})(\.\d+)?$/.test(text)?Number(text):text||undefined
        const c:ICellData={v,f:f&&!f.startsWith('=')?'='+f:f, t:v==null?undefined:typeof v==='number'?2:1}
        if(style)c.s=legacyStyle(style)
        if(note)c.custom={note}
        ;(sheet.cellData[i]??={})[j]=c
      })
    })
  }
  return book
}
const rgb=(argb?:string)=>argb?'#'+argb.slice(-6):undefined
const argb=(color:string)=>'FF'+color.replace('#','').slice(-6).toUpperCase()
function importCell(c:Cell):ICellData {
  const v=c.formula?c.result:c.value
  const value=v instanceof Date?v.getTime()/86400000+25569:typeof v==='object'&&v?c.text:v
  const font=c.font??{}, a=c.alignment??{}, fill=c.fill
  const style:IStyleData={ff:font.name,fs:font.size,bl:font.bold?1:0,it:font.italic?1:0,
    ul:font.underline?{s:1}:undefined,st:font.strike?{s:1}:undefined,
    ht:horizontal.findIndex(x=>x===a.horizontal)+1,vt:vertical.findIndex(x=>x===a.vertical)+1,tb:a.wrapText?3:0}
  if(font.color?.argb)style.cl={rgb:rgb(font.color.argb)}
  if(fill?.type==='pattern'&&fill.fgColor?.argb)style.bg={rgb:rgb(fill.fgColor.argb)}
  if(c.numFmt)style.n={pattern:c.numFmt}
  for(const key of Object.keys(sides) as (keyof typeof sides)[]){
    const b=c.border?.[sides[key]]
    if(b?.style)(style.bd??={})[key]={s:borders.indexOf(b.style),cl:{rgb:rgb(b.color?.argb)??'#000000'}}
  }
  return {v:value??undefined,t:value==null?undefined:typeof value==='boolean'?3:typeof value==='number'?2:1,
    f:c.formula?'='+c.formula:undefined,s:style,custom:c.note?{note:c.note}:undefined}
}
async function newExcel():Promise<Workbook>{
  const {default:ExcelJS}=await import('exceljs')
  return new ExcelJS.Workbook()
}
export async function fromExcel(name:string,data:Uint8Array){
  const x=await newExcel()
  await x.xlsx.load(Uint8Array.from(data).buffer)
  const book=workbook(name)
  for(const ws of x.worksheets){
    const view=ws.views?.find(v=>v.state==='frozen')
    const s=addSheet(book,randomUUID(),ws.name,ws.rowCount,ws.columnCount,view&&'xSplit' in view?view.xSplit:0,view&&'ySplit' in view?view.ySplit:0)
    s.tabColor=rgb(ws.properties.tabColor?.argb)??''
    s.hidden=ws.state==='visible'?0:ws.state==='hidden'?1:2
    ws.columns?.forEach((c,j)=>{if(c.width||c.hidden)s.columnData[j]={w:c.width?c.width*7:undefined,hd:c.hidden?1:0}})
    ws.eachRow({includeEmpty:true},(row,i)=>{
      if(row.height||row.hidden)s.rowData[i-1]={h:row.height*4/3,hd:row.hidden?1:0}
      row.eachCell({includeEmpty:true},(c,j)=>{
        if(c.isMerged&&c.master!==c||c.value==null&&!Object.keys(c.style).length&&!c.note)return
        ;(s.cellData[i-1]??={})[j-1]=importCell(c)
      })
    })
    for(const range of ws.model.merges??[]){
      const [first,last]=range.split(':').map(addr=>ws.getCell(addr))
      s.mergeData.push({startRow:+first.row-1,startColumn:+first.col-1,endRow:+last.row-1,endColumn:+last.col-1})
    }
  }
  if(!book.sheetOrder.length)throw new Error('未找到工作表')
  return book
}
function format(c:Cell,s:IStyleData) {
  c.font={name:s.ff??undefined,size:s.fs,bold:!!s.bl,italic:!!s.it,underline:!!s.ul?.s,strike:!!s.st?.s,
    color:s.cl?.rgb?{argb:argb(s.cl.rgb)}:undefined}
  if(s.bg?.rgb)c.fill={type:'pattern',pattern:'solid',fgColor:{argb:argb(s.bg.rgb)}}
  if(s.n?.pattern)c.numFmt=s.n.pattern
  c.alignment={horizontal:horizontal[(s.ht??0)-1],vertical:vertical[(s.vt??0)-1],wrapText:s.tb===3}
  for(const key of Object.keys(sides) as (keyof typeof sides)[]){
    const b=s.bd?.[key]
    if(b?.s)c.border={...c.border,[sides[key]]:{style:borders[b.s] as BorderStyle,color:{argb:argb(b.cl?.rgb??'#000000')}}}
  }
}
const valueOf=(d:ICellData)=>d.p?.body?.dataStream?.replace(/\r?\n$/,'')??(d.t===3?!!d.v:d.v)
export async function toExcel(book:IWorkbookData){
  const x=await newExcel()
  x.calcProperties.fullCalcOnLoad=true
  for(const id of book.sheetOrder){
    const s=book.sheets[id]!
    const ws=x.addWorksheet(s.name)
    ws.state=s.hidden===2?'veryHidden':s.hidden?'hidden':'visible'
    if(s.tabColor)ws.properties.tabColor={argb:argb(s.tabColor)}
    const {xSplit,ySplit}=s.freeze??{}
    if(xSplit||ySplit)ws.views=[{state:'frozen',xSplit,ySplit}]
    for(const [i,d] of Object.entries(s.columnData??{})){
      if(!d)continue
      const col=ws.getColumn(+i+1)
      if(d.w)col.width=d.w/7
      col.hidden=!!d.hd
    }
    for(const [i,d] of Object.entries(s.rowData??{})){
      if(!d)continue
      const row=ws.getRow(+i+1)
      if(d.h)row.height=d.h*.75
      row.hidden=!!d.hd
    }
    for(const [i,row] of Object.entries(s.cellData??{}))for(const [j,d] of Object.entries(row??{}) as [string,ICellData][]){
      if(!d)continue
      const c=ws.getCell(+i+1,+j+1), v=valueOf(d)??undefined
      c.value=d.f?{formula:d.f.replace(/^=/,''),result:v}:v??null
      if(d.custom?.note)c.note=d.custom.note
      const style=typeof d.s==='string'?book.styles[d.s]:d.s
      if(style)format(c,style)
    }
    for(const m of s.mergeData??[])ws.mergeCells(m.startRow+1,m.startColumn+1,m.endRow+1,m.endColumn+1)
  }
  return Buffer.from(await x.xlsx.writeBuffer())
}
export function sheetRows(book:IWorkbookData) {
  const sheet=book.sheets[book.sheetOrder[0]]!
  const data=sheet.cellData??{}
  let width=0, height=0
  for(const [i,row] of Object.entries(data)){
    height=Math.max(height,+i+1)
    for(const j in row)width=Math.max(width,+j+1)
  }
  return Array.from({length:height},(_,i)=>Array.from({length:width},(_,j)=>{
    const c=data[i]?.[j]
    return c?valueOf(c)??c.f??'':''
  }))
}
