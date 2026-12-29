'use server'
import {redirect} from 'next/navigation'
import {mutate,InputError} from '@/application/secure'
import {batchSchema,batch,statusSchema} from '@/domain/devices'
import {createDevices,moveDevices,previewDevices,editDevice,changeStatus,reportIncident} from '@/application/devices'

export async function saveEquipment(org:string,id:string|null,form:FormData){
 const result=await mutate(org,'inventory.manage',async(tx,ctx)=>{
 const input=Object.fromEntries(form)
 if(id)await editDevice(tx,ctx,id,String(input.version),input,String(input.reason??''))
 else {
 const {deviceSchema}=await import('@/domain/devices')
 const parsed=deviceSchema.safeParse(input)
 if(!parsed.success)throw new InputError('Confira os dados do equipamento e o valor de aquisição.')
 await createDevices(tx,ctx,[parsed.data])
 }
 return 'Equipamento salvo.'
 })
 if(result.ok) redirect('/?'+new URLSearchParams({org,page:'equipamentos',...(id?{id}:{q:String(form.get('code'))})}))
 return result
}
export async function previewBatch(org:string,form:FormData){
 let codes:string[]=[]
 const result=await mutate(org,'inventory.manage',async(tx,ctx)=>{
 const data=batchSchema.safeParse(Object.fromEntries(form))
 if(!data.success)throw new InputError('Confira o prefixo, quantidade e numeração inicial.')
 codes=await previewDevices(tx,ctx,batch(data.data))
 })
 return {...result,codes}
}
export async function insertBatch(org:string,form:FormData){
 const result=await mutate(org,'inventory.manage',async(tx,ctx)=>{
 const data=batchSchema.safeParse(Object.fromEntries(form))
 if(!data.success)throw new InputError('Lote inválido.')
 await createDevices(tx,ctx,batch(data.data),'Cadastro em lote')
 })
 if(result.ok)redirect('/?'+new URLSearchParams({org,page:'equipamentos',q:String(form.get('prefix'))}))
 return result
}
export async function updateSelection(org:string,form:FormData){
 const ids=form.getAll('deviceId').map(v=>String(v))
 const kind=form.get('action')
 const why=String(form.get('reason')??'')
 const permission=kind==='move'?'inventory.move':kind==='incident'?'incidents.create':'inventory.status'
 return mutate(org,permission,async(tx,ctx)=>{
 if(!ids.length||ids.length>100)throw new InputError('Selecione de 1 a 100 equipamentos.')
 if(kind==='move'){
 const count=await moveDevices(tx,ctx,ids,Object.fromEntries(form),why)
 return 'Equipamentos movimentados: '+count
 }
 if(kind==='incident'&&ids.length===1){await reportIncident(tx,ctx,ids[0],why);return 'Ocorrência registrada.'}
 const status=statusSchema.safeParse(form.get('status'))
 if(kind!=='status'||!status.success)throw new InputError('Selecione a operação desejada.')
 for(const id of ids)await changeStatus(tx,ctx,id,status.data,why)
 return 'Status atualizado.'
 })
}
