import type {DeviceStatus} from '@prisma/client'
export type Unit={id:string,status:DeviceStatus,typeId?:string,cartId?:string|null,roomId?:string|null,location?:string|null,type?:{active:boolean},cart?:{status:DeviceStatus}|null}
function unique(items:readonly Unit[]){return [...new Map(items.map(d=>[d.id,d])).values()]}
export function capacity(devices:readonly Unit[]){
const totals={total:0,active:0,operational:0,available:0,inUse:0,maintenance:0,blocked:0,lost:0,retired:0}
for(const item of unique(devices)){
 totals.total++
 if(item.status==='RETIRED'){totals.retired++;continue}
 totals.active++
 if(item.status==='LOST')totals.lost++
 else if(item.status==='MAINTENANCE')totals.maintenance++
 else if(item.status==='BLOCKED'||item.type?.active===false||item.cart&&!['AVAILABLE','ACTIVE'].includes(item.cart.status))totals.blocked++
 else {
 totals.operational++
 if(item.status==='ACTIVE'||item.cart?.status==='ACTIVE')totals.inUse++
 else totals.available++
 }
}
return totals
}
export function capacities(devices:readonly Unit[]){
const units=unique(devices)
function group(key:(unit:Unit)=>string){
 const groups=new Map<string,Unit[]>()
 for(const d of units){const bucket=key(d);if(!groups.has(bucket))groups.set(bucket,[]);groups.get(bucket)!.push(d)}
 return Array.from(groups,([id,items])=>({id,...capacity(items)}))
}
return {...capacity(units),byType:group(d=>d.typeId??''),byCart:group(d=>d.cartId??''),byLocation:group(d=>JSON.stringify([d.roomId??null,d.location??null]))}
}
