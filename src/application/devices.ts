import {z} from 'zod'
import type {Device,DeviceStatus} from '@prisma/client'
import type {Context} from './access'
import {audit,InputError,type Tx} from './secure'
import {deviceSchema,locationSchema,statusSchema,ref,type DeviceInput} from '../domain/devices'
import {deviceLabels} from './dashboard'

function actor(ctx:Context,permission:string){
 if(!ctx.memberId||ctx.org==='global'||!ctx.permissions.includes(permission))throw new InputError('Acesso não autorizado para esta operação.')
 return ctx.memberId
}
function checked<T>(schema:z.ZodType<T>,data:unknown):T{
 const parsed=schema.safeParse(data)
 if(!parsed.success)throw new InputError('Preencha os campos obrigatórios e confira o formato dos dados.')
 return parsed.data
}
const reasonSchema=z.string().trim().min(3).max(500)
type Destination=z.output<typeof locationSchema>
async function validRoom(tx:Tx,org:string,roomId:string|null){
 if(roomId&&!await tx.room.findFirst({where:{id:roomId,organizationId:org,active:true,building:{active:true}}}))throw new InputError('Escolha uma sala e um bloco ativos desta instituição.')
}
async function validType(tx:Tx,org:string,id:string){
 const type=await tx.resourceType.findFirst({where:{id,organizationId:org,active:true,mode:{not:'SPACE'}}})
 if(!type)throw new InputError('Tipo de equipamento inválido ou desativado.')
 return type
}
async function destination(tx:Tx,org:string,to:Destination,items:{id?:string,typeId:string}[],sameCart=false){
 const result={...to}
 if(to.cartId){
 const id=to.cartId
 await tx.$queryRaw`SELECT id FROM "DeviceCart" WHERE "organizationId"=${org} AND id=${id} FOR UPDATE`
 const cart=await tx.deviceCart.findFirst({where:{organizationId:org,id},include:{type:true}})
 if(!cart||!sameCart&&cart.status!=='AVAILABLE')throw new InputError('Carrinho indisponível para receber equipamentos.')
 if(!cart.type.active||cart.type.mode!=='GROUPED'||items.some(i=>i.typeId!==cart.typeId))throw new InputError('O tipo do equipamento não corresponde ao do carrinho.')
 if(cart.roomId&&to.roomId&&cart.roomId!==to.roomId)throw new InputError('Use a sala de armazenamento do carrinho ou deixe a sala vazia.')
 result.roomId=cart.roomId??to.roomId
 const occupied=await tx.device.count({where:{organizationId:org,cartId:id,id:{notIn:items.flatMap(i=>i.id?[i.id]:[])}}})
 if(occupied+items.length>cart.capacity)throw new InputError('Capacidade do carrinho excedida. Vagas para esta seleção: '+(cart.capacity-occupied)+'.')
 }
 await validRoom(tx,org,result.roomId)
 return result
}
function movement(ctx:Context,d:Device,to:Destination,reason:string){
 return {organizationId:ctx.org,actorId:ctx.memberId!,deviceId:d.id,fromRoomId:d.roomId,fromCartId:d.cartId,fromLocation:d.location,toRoomId:to.roomId,toCartId:to.cartId,toLocation:to.location,reason}
}
function changed(d:Device,to:Destination){
 return d.roomId!==to.roomId||d.cartId!==to.cartId||d.location!==to.location
}
async function storeMoves(tx:Tx,ctx:Context,devices:Device[],to:Destination,reason:string){
 if(!devices.length)return
 await tx.deviceMovement.createMany({data:devices.map(d=>movement(ctx,d,to,reason))})
 await tx.auditLog.createMany({data:devices.map(d=>({organizationId:ctx.org,actorId:ctx.memberId,actorUserId:ctx.userId,action:'Movimentação',target:'Equipamento',targetId:d.id,before:{cartId:d.cartId,roomId:d.roomId,location:d.location},after:{...to}}))})
}
async function prepare(tx:Tx,ctx:Context,inputs:DeviceInput[]){
 actor(ctx,'inventory.manage')
 const rows=checked(z.array(deviceSchema).min(1).max(500),inputs)
 const organizationId=ctx.org
 const carts=new Map<string,typeof rows>()
 for(const field of ['code','asset','serial'] as const){
 const values=rows.flatMap(r=>r[field]?[r[field]]:[])
 if(values.length!==new Set(values).size||values.length&&await tx.device.findFirst({where:{organizationId,[field]:{in:values}},select:{id:true}})){
 throw new InputError(({code:'Código',asset:'Patrimônio',serial:'Número de série'})[field]+' duplicado nesta instituição ou no lote.')
 }
 }
 for(const typeId of new Set(rows.map(r=>r.typeId)))await validType(tx,organizationId,typeId)
 for(const row of rows)if(row.cartId){
 if(!carts.has(row.cartId))carts.set(row.cartId,[])
 carts.get(row.cartId)!.push(row)
 }
 for(const id of [...carts.keys()].sort()){
 const group=carts.get(id)!
 const to=await destination(tx,organizationId,{roomId:null,cartId:id,location:null},group)
 if(to.roomId)for(const r of group){
 if(r.roomId&&r.roomId!==to.roomId)throw new InputError('A sala indicada não corresponde ao carrinho.')
 r.roomId=to.roomId
 }
 }
 for(const roomId of new Set(rows.map(r=>r.roomId)))await validRoom(tx,organizationId,roomId)
 return rows.map(row=>({...row,organizationId,acquiredOn:row.acquiredOn?new Date(row.acquiredOn):null}))
}
export async function previewDevices(tx:Tx,ctx:Context,inputs:DeviceInput[]){
 await prepare(tx,ctx,inputs)
 return inputs.map(i=>i.code)
}
export async function createDevices(tx:Tx,ctx:Context,inputs:DeviceInput[],source='Cadastro individual'):Promise<Device[]>{
 const data=await prepare(tx,ctx,inputs)
 const created=await tx.device.createManyAndReturn({data})
 const common={organizationId:ctx.org,actorId:ctx.memberId!}
 await tx.deviceStatusHistory.createMany({data:created.map(d=>({...common,deviceId:d.id,status:d.status,reason:source}))})
 const assigned=created.filter(d=>d.roomId||d.cartId||d.location)
 if(assigned.length)await tx.deviceMovement.createMany({data:assigned.map(d=>({...common,deviceId:d.id,toCartId:d.cartId,toRoomId:d.roomId,toLocation:d.location,reason:source}))})
 await tx.auditLog.createMany({data:created.map(d=>({...common,actorUserId:ctx.userId,action:source,target:'Equipamento',targetId:d.id,after:{code:d.code,typeId:d.typeId,cartId:d.cartId,status:d.status}}))})
 const byCode=new Map(created.map(d=>[d.code,d]))
 return data.map(i=>byCode.get(i.code)!)
}
async function getDevice(tx:Tx,ctx:Context,id:string){
 const row=await tx.device.findFirst({where:{organizationId:ctx.org,id:checked(ref,id)}})
 if(!row)throw new InputError('Equipamento não encontrado nesta instituição.')
 return row
}
export async function changeStatus(tx:Tx,ctx:Context,deviceId:string,status:DeviceStatus,reason:string,maintenance=false){
 const actorId=actor(ctx,maintenance?'maintenance.manage':'inventory.status')
 checked(statusSchema,status)
 const why=checked(reasonSchema,reason)
 const d=await getDevice(tx,ctx,deviceId)
 if(status===d.status)return
 if(!ctx.permissions.includes('inventory.manage')&&(!['AVAILABLE','BLOCKED','MAINTENANCE'].includes(status)||['RETIRED','LOST','ACTIVE'].includes(d.status)))throw new InputError('Essa transição exige um administrador.')
 if(status!=='MAINTENANCE'&&await tx.maintenance.count({where:{organizationId:ctx.org,deviceId,blocking:true,status:{in:['IN_PROGRESS','WAITING_PARTS']}}}))throw new InputError('O equipamento ainda possui manutenção impeditiva em curso.')
 await tx.device.update({where:{id:deviceId,organizationId:ctx.org,status:d.status},data:{status}})
 await tx.deviceStatusHistory.create({data:{organizationId:ctx.org,deviceId,actorId,previous:d.status,status,reason:why}})
 await audit(tx,ctx,{organizationId:ctx.org,action:status==='RETIRED'?'Desativação de equipamento':'Status · '+deviceLabels[status],target:'Equipamento',targetId:deviceId,before:{status:d.status},after:{status}})
}
export async function editDevice(tx:Tx,ctx:Context,id:string,version:string,input:unknown,reason:string){
 actor(ctx,'inventory.manage')
 const d=await getDevice(tx,ctx,id)
 if(version!==d.updatedAt.toISOString())throw new InputError('Outro usuário alterou este registro. Recarregue a página.')
 const row=checked(deviceSchema,input)
 await validType(tx,ctx.org,row.typeId)
 const to=await destination(tx,ctx.org,{cartId:row.cartId,roomId:row.roomId,location:row.location},[{id,typeId:row.typeId}],row.cartId===d.cartId)
 if(changed(d,to))await storeMoves(tx,ctx,[d],to,checked(reasonSchema,reason))
 if(row.status!==d.status)await changeStatus(tx,ctx,id,row.status,reason)
 await tx.device.update({where:{organizationId:ctx.org,id},data:{...row,...to,acquiredOn:row.acquiredOn?new Date(row.acquiredOn):null}})
 await audit(tx,ctx,{organizationId:ctx.org,action:'Edição de equipamento',target:'Equipamento',targetId:id,before:{typeId:d.typeId,code:d.code,condition:d.condition},after:{typeId:row.typeId,code:row.code,condition:row.condition}})
}
export async function moveDevices(tx:Tx,ctx:Context,ids:string[],input:unknown,reason:string){
 actor(ctx,'inventory.move')
 checked(z.array(ref).min(1).max(500),ids)
 const why=checked(reasonSchema,reason)
 const org=ctx.org
 const devices=await tx.device.findMany({where:{organizationId:org,id:{in:ids}}})
 if(devices.length!==ids.length)throw new InputError('Seleção inválida ou fora da sua instituição.')
 if(!ctx.permissions.includes('inventory.manage')&&devices.some(d=>['ACTIVE','LOST','RETIRED'].includes(d.status)))throw new InputError('Equipamentos em uso, extraviados ou desativados exigem um administrador.')
 const to=await destination(tx,org,checked(locationSchema,input),devices)
 const moved=devices.filter(d=>changed(d,to))
 if(!moved.length)throw new InputError('O destino já é a localização atual.')
 await tx.device.updateMany({where:{organizationId:org,id:{in:moved.map(d=>d.id)}},data:to})
 await storeMoves(tx,ctx,moved,to,why)
 return moved.length
}
export async function syncCartRoom(tx:Tx,ctx:Context,cartId:string,roomId:string|null,reason:string){
 actor(ctx,'catalog.manage')
 await validRoom(tx,ctx.org,roomId)
 const devices=await tx.device.findMany({where:{organizationId:ctx.org,cartId}})
 const to={roomId,cartId,location:null}
 const moved=devices.filter(d=>changed(d,to))
 if(!moved.length)return
 await tx.device.updateMany({where:{organizationId:ctx.org,cartId},data:{roomId,location:null}})
 await storeMoves(tx,ctx,moved,to,checked(reasonSchema,reason))
}
export async function reportIncident(tx:Tx,ctx:Context,id:string,description:string){
 const actorId=actor(ctx,'incidents.create')
 await getDevice(tx,ctx,id)
 const event=await tx.deviceIncident.create({data:{organizationId:ctx.org,actorId,deviceId:id,description:checked(z.string().trim().min(3).max(2000),description)}})
 await audit(tx,ctx,{organizationId:ctx.org,target:'Ocorrência',targetId:event.id,action:'Registro de ocorrência',after:{deviceId:id}})
}
