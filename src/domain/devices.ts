import {z} from 'zod'
import type {Prisma,Conservation,DeviceStatus} from '@prisma/client'
export const conditions:Record<Conservation,string>={NEW:'Novo',EXCELLENT:'Excelente',GOOD:'Bom',FAIR:'Regular',POOR:'Ruim',DAMAGED:'Danificado'}
const statusValues=['AVAILABLE','ACTIVE','MAINTENANCE','BLOCKED','RETIRED','LOST'] as const satisfies readonly DeviceStatus[]
export const statusSchema=z.enum(statusValues)
const conservation=z.enum(['NEW','EXCELLENT','GOOD','FAIR','POOR','DAMAGED'])
export const ref=z.string().trim().min(1).max(120)
const text=(length=120)=>z.string().trim().max(length).nullish().transform(x=>x||null)
const identifier=text().transform(x=>x?.toUpperCase()||null)
export const locationSchema=z.object({roomId:text(),cartId:text(),location:text()})
export const deviceSchema=locationSchema.extend({
 name:ref,code:ref.toUpperCase(),typeId:ref,asset:identifier,serial:identifier,manufacturer:text(),model:text(),description:text(2000),notes:text(2000),
 condition:conservation,status:statusSchema,
 acquiredOn:text().refine(v=>!v||z.iso.date().safeParse(v).success),
 acquisitionValue:text().transform(v=>v?.replace(',','.')||null).refine(v=>!v||/^\d{1,12}(\.\d{1,2})?$/.test(v))
})
export type DeviceInput=z.input<typeof deviceSchema>
export const batchSchema=deviceSchema.pick({typeId:true,roomId:true,cartId:true,location:true,manufacturer:true,model:true,status:true,condition:true}).extend({prefix:ref.max(95).toUpperCase(),count:z.coerce.number().int().min(1).max(500),start:z.coerce.number().int().min(0).max(999999999)})
export function batch(data:z.output<typeof batchSchema>):DeviceInput[]{
return Array.from({length:data.count},(_,i)=>{
 const code=data.prefix.replace(/-+$/,'')+'-'+String(data.start+i).padStart(3,'0')
 return {...data,name:code,code}
})
}
export function deviceWhere(org:string,query:Record<string,string>):Prisma.DeviceWhereInput{
 const {q,typeId,cartId,roomId,buildingId,status,condition}=query
 const where:Prisma.DeviceWhereInput={organizationId:org}
 if(q&&typeof q==='string')where.OR=['code','name','serial','asset','manufacturer','model','location'].map(k=>({[k]:{contains:q.trim().slice(0,120),mode:'insensitive'}}))
 if(typeId)where.typeId=typeId
 if(cartId)where.cartId=cartId==='none'?null:cartId
 if(roomId)where.roomId=roomId
 if(buildingId)where.room={buildingId}
 if(status)where.status=statusSchema.parse(status)
 if(condition)where.condition=conservation.parse(condition)
 return where
}
