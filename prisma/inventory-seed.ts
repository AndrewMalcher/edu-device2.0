import type { PrismaClient,DeviceStatus } from '@prisma/client'
import {contextsFor} from '../src/application/access'
import {createDevices} from '../src/application/devices'
import fixture from './fixtures/inventory.json'

// Invoked only by the guarded local seed entrypoint. Never changes a live school's records.
export async function inventorySeed(db:PrismaClient){
const organizationId='inventario-local'
await db.$transaction(async tx=>{
 if(await tx.organization.findUnique({where:{id:organizationId}}))return
 await tx.organization.create({data:{id:organizationId,name:fixture.school,organizationsettings:{create:{timezone:'America/Manaus',advanceDays:30,cancelMinutes:60,simultaneousLimit:2}}}})
 const admin=await tx.user.create({data:{name:'Marina Oliveira',email:'gestao@inventario.test'}})
 const staff=await tx.user.create({data:{name:'Ricardo Souza',email:'ti@inventario.test'}})
 await tx.organizationMembership.createMany({data:[{organizationId,userId:admin.id,role:'ADMIN',acceptedAt:new Date()},{organizationId,userId:staff.id,role:'IT_OPERATOR',acceptedAt:new Date()}]})
 const [ctx]=await contextsFor(tx,admin.id)
 const labType=await tx.resourceType.create({data:{organizationId,name:fixture.lab,mode:'SPACE',icon:'School'}})
 const rooms=[]
 for(const block of fixture.blocks){
 const b=await tx.building.create({data:{organizationId,name:'Bloco '+block,code:block}})
 for(const [kind,name,capacity,code] of [['Depósito',fixture.storageName,0,'TI'],['Sala de aula','Sala 101',35,'101'],['Laboratório',fixture.lab,40,'LAB']] as const){
 const room=await tx.room.create({data:{organizationId,buildingId:b.id,code:block+'-'+code,name:name+' '+block,kind,capacity}})
 if(code==='TI')rooms.push(room)
 if(code==='LAB')await tx.reservableSpace.create({data:{organizationId,roomId:room.id,typeId:labType.id}})
 }
 }
 let number=0
 for(const group of fixture.groups){
 const type=await tx.resourceType.create({data:{organizationId,name:group.name,mode:'GROUPED',icon:group===fixture.groups[0]?'Laptop':'Tablet',color:group===fixture.groups[0]?'#2563eb':'#7756d9'}})
 for(const [index,capacity] of group.capacities.entries()){
 const suffix=String(index+1).padStart(2,'0'),code=group.prefix+'-'+suffix
 const cart=await tx.deviceCart.create({data:{organizationId,name:'Carrinho '+group.name+' '+suffix,code,typeId:type.id,roomId:rooms[number++%rooms.length].id,capacity}})
 const demo:DeviceStatus[]=['MAINTENANCE','MAINTENANCE','ACTIVE','ACTIVE','ACTIVE','ACTIVE']
 if(index===1)demo.push('BLOCKED','LOST','RETIRED')
 const devices=await createDevices(tx,ctx,Array.from({length:capacity},(_,i)=>{
 const key=code+'-'+String(i+1).padStart(3,'0')
 return {code:key,name:group.name+' '+key,typeId:type.id,cartId:cart.id,asset:'P-'+key,serial:'SN-'+key,status:demo[i]??'AVAILABLE',model:group.model,condition:i%5===0?'FAIR' as const:'GOOD' as const}
 }),'Carga inicial de desenvolvimento')
 for(const [i,d] of devices.slice(0,3).entries()){
 const closed=i===2,createdAt=new Date(Date.now()-(index+i*30+1)*86400000)
 await tx.maintenance.create({data:{organizationId,deviceId:d.id,cartId:cart.id,title:i===1?'Inspeção preventiva':'Revisão de bateria',kind:i===1?'PREVENTIVE':'CORRECTIVE',reason:'Verificação de autonomia e carregamento',assigneeId:ctx.memberId,createdAt,startedAt:createdAt,status:closed?'COMPLETED':'IN_PROGRESS',dueAt:new Date(Date.now()+(index+i+1)*86400000),finishedAt:closed?new Date():null,solution:closed?'Conectores revisados.':null}})
 }
 }
 }
},{timeout:60000})
}
