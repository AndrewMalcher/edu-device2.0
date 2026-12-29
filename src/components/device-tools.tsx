'use client'
import {useState,useTransition,type ReactNode} from 'react'
import {previewBatch,insertBatch,updateSelection} from '@/app/device-actions'
import {deviceLabels} from '@/application/dashboard'
import {ActionForm} from './action-form'
import {Button} from './ui/button'
import {useHydrated} from './use-hydrated'

export type Options={rooms:{id:string,name:string,buildingId:string}[],buildings:{id:string,name:string}[],carts:{id:string,name:string,typeId:string,roomId:string|null}[],types:{id:string,name:string}[]}
export function LocationFields({options,initial={},withType=false}:{options:Options,initial?:{roomId?:string|null,cartId?:string|null,location?:string|null,typeId?:string},withType?:boolean}){
 const {rooms,buildings,carts,types}=options
 const [type,setType]=useState(initial.typeId||carts.find(c=>c.id===initial.cartId)?.typeId||'')
 const [cart,setCart]=useState(initial.cartId||'')
 const [room,setRoom]=useState(initial.roomId||carts.find(c=>c.id===cart)?.roomId||'')
 const [block,setBlock]=useState(rooms.find(r=>r.id===room)?.buildingId||'')
 const fixed=!!carts.find(c=>c.id===cart)?.roomId
 return <>
 {withType&&<label>Tipo de recurso<select name="typeId" className="field" value={type} required onChange={e=>{setType(e.target.value);setCart('')}}><option value="">Escolha o tipo</option>{types.map(t=><option value={t.id} key={t.id}>{t.name}</option>)}</select></label>}
 <label>Carrinho<select className="field" name="cartId" value={cart} onChange={e=>{const c=carts.find(c=>c.id===e.target.value);setCart(e.target.value);if(c?.roomId){setRoom(c.roomId);setBlock(rooms.find(r=>r.id===c.roomId)?.buildingId||'')}if(c&&withType)setType(c.typeId)}}><option value="">Sem carrinho</option>{carts.filter(c=>!type||!withType||c.typeId===type).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
 <label>Bloco de armazenamento<select className="field" value={block} disabled={fixed} onChange={e=>{setBlock(e.target.value);setRoom('')}}><option value="">Todos os blocos</option>{buildings.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
 <label>Sala de armazenamento<select name="roomId" className="field" required={!!block} disabled={fixed} value={room} onChange={e=>{setRoom(e.target.value);setBlock(rooms.find(r=>r.id===e.target.value)?.buildingId||'')}}><option value="">Sem sala definida</option>{rooms.filter(r=>!block||r.buildingId===block).map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select>{fixed&&<input type="hidden" value={room} name="roomId"/>}</label>
 <label>Local de armazenamento<input name="location" maxLength={120} className="field" placeholder="Ex. Armário 3" defaultValue={initial.location||''}/></label></>
}
export function BatchForm({org,children}:{org:string,children:ReactNode}){
 const ready=useHydrated(), [pending,start]=useTransition()
 const [error,setError]=useState('')
 const [preview,setPreview]=useState<{codes:string[],data:FormData}|null>(null)
 return <form method="post" onSubmit={e=>{
 e.preventDefault()
 const data=new FormData(e.currentTarget)
 start(async()=>{setError('')
 if(!preview){const result=await previewBatch(org,data);if(result.ok)setPreview({codes:result.codes,data});else setError(result.message)}
 else {const result=await insertBatch(org,preview.data);if(!result.ok)setError(result.message)}
 })
 }}>
 <fieldset disabled={pending||!!preview} className="asset-fields">{children}</fieldset>
 {preview&&<section className="mt-5"><h2>Prévia · {preview.codes.length} equipamentos</h2><ul className="grid gap-2 grid-cols-2 md:grid-cols-4 overflow-auto max-h-60 my-4">{preview.codes.map(code=><li key={code} className="bg-soft p-2 rounded-lg text-xs wrap-anywhere">{code}</li>)}</ul></section>}
 {error&&<p role="alert" className="!text-red-600 my-3">{error}</p>}
 <div className="flex gap-2 mt-5">{preview&&<Button variant="outline" type="button" disabled={pending} onClick={()=>{setPreview(null);setError('')}}>Revisar</Button>}<Button disabled={!ready||pending}>{pending?'Validando…':preview?'Confirmar cadastro':'Pré-visualizar'}</Button></div></form>
}
export function DeviceSelection({org,options,devices,children,admin,moveTo}:{org:string,options:Options,devices:{id:string,code:string}[],children:ReactNode[],admin:boolean,moveTo?:string}){
 const [selected,setSelected]=useState<string[]>([])
 const [action,setAction]=useState(moveTo?'move':'status')
 const active=selected.filter(id=>devices.some(d=>d.id===id))
 const all=!!active.length&&active.length===devices.length
 return <ActionForm action={updateSelection.bind(null,org)} submit={action==='status'?'Atualizar status':'Confirmar movimentação'} confirm={'Aplicar a operação aos equipamentos selecionados?'} className="device-selection">
 <div className="overflow-auto"><table><thead><tr><th><input type="checkbox" aria-label="Selecionar página" checked={all} onChange={()=>setSelected(all?[]:devices.map(d=>d.id))}/></th>{['Equipamento','Tipo','Patrimônio','Localização','Conservação','Status','Ações'].map(k=><th key={k}>{k}</th>)}</tr></thead><tbody>
 {devices.map((d,i)=><tr key={d.id}><td><input type="checkbox" name="deviceId" value={d.id} aria-label={'Selecionar '+d.code} checked={active.includes(d.id)} onChange={e=>setSelected(e.target.checked?[...active,d.id]:active.filter(x=>x!==d.id))}/></td>{children[i]}</tr>)}
 </tbody></table></div>
 <div className="px-5 pt-4 border-t border-line"><strong>{active.length} selecionado(s)</strong><div className="asset-fields">
 <label>Ação<select name="action" className="field" value={action} onChange={e=>setAction(e.target.value)}><option value="status">Alterar status</option><option value="move">Movimentar</option></select></label>
 {action==='move'?<LocationFields options={options} initial={{cartId:moveTo}}/>:<label>Novo status<select name="status" className="field" required defaultValue=""><option disabled value="">Escolha o status</option>{Object.entries(deviceLabels).filter(([v])=>admin||['AVAILABLE','BLOCKED','MAINTENANCE'].includes(v)).map(([k,label])=><option key={k} value={k}>{label}</option>)}</select></label>}
 <label>Motivo<input name="reason" className="field" required minLength={3} maxLength={500}/></label>
 </div>{action==='move'&&<small className="mt-3">O destino substitui a localização atual. Escolha “Sem carrinho” para remover o vínculo.</small>}</div>
 </ActionForm>
}
