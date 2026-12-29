import type { Prisma } from "@prisma/client";
import type { Context } from "./access";
import { InputError, type Tx } from "./secure";
import { canSeeCatalog } from "./catalog";
import { capacity } from "../domain/capacity";
import { pageSize, type Category, type CatalogFilters } from "../domain/catalog";

const cartFields = {
  type:{select:{name:true,active:true,icon:true,color:true}},
  room:{include:{building:true}},
  devicecart:{select:{id:true,status:true}},
} as const;
type CartRecord=Prisma.DeviceCartGetPayload<{include:typeof cartFields}>;
function summarizeCart(cart:CartRecord) {
  const {devicecart,...record}=cart;
  const counts=capacity(devicecart.map(d=>({...d,type:record.type,cart:{status:record.status}})));
  return {...record,counts};
}
export type CartSummary=ReturnType<typeof summarizeCart>;

export async function catalogOptions(tx:Tx,ctx:Context,category:Category,editor:boolean) {
  if(!canSeeCatalog(ctx))throw new InputError("Acesso ao inventário não autorizado.");
  const organizationId=ctx.org;
  const grouped=category==="carrinhos";
  const fields={id:true,name:true,code:true};
  const buildings=!editor||category==="salas" ? await tx.building.findMany({where:{organizationId,...(editor&&{active:true})},select:fields,orderBy:{name:"asc"}}):[];
  const types=grouped||category==="espacos"?await tx.resourceType.findMany({
    where:{organizationId,mode:grouped?"GROUPED":"SPACE",...(editor&&{active:true,...(!grouped&&{reservable:true})})},
    select:{id:true,name:true},orderBy:{name:"asc"}
  }):[];
  const rooms=editor&&(grouped||category==="espacos")?await tx.room.findMany({
    where:{organizationId,active:true,building:{active:true}},
    select:{...fields,building:{select:{name:true}}},orderBy:[{building:{name:"asc"}},{name:"asc"}]
  }):[];
  return {buildings,types,rooms};
}

export async function catalogList(tx:Tx,ctx:Context,category:Category,filters:CatalogFilters){
  if(!canSeeCatalog(ctx))throw new InputError("Acesso ao inventário não autorizado.");
  const {p,q,status,buildingId,typeId,mode,reservable,sort}=filters;
  const organizationId=ctx.org;
  const opts={take:pageSize+1,skip:(p-1)*pageSize};
  const text={contains:q,mode:"insensitive" as const};
  const orderBy=sort==="recent"?{createdAt:"desc" as const}:{name:sort};
  const where={organizationId,...((status==="ativo"||status==="inativo")&&{active:status==="ativo"})};
  const location=buildingId?{buildingId}:{};
  const named=[{name:text},{code:text},{description:text}];
  switch(category){
    case "tipos":return {category,rows:await tx.resourceType.findMany({...opts,where:{
      ...where,...(mode&&{mode}),...(reservable&&{reservable:reservable==="sim"}),
      ...(q&&{OR:[{name:text},{description:text}]})
    },orderBy:[orderBy,{id:"asc"}]})};
    case "blocos":return {category,rows:await tx.building.findMany({...opts,where:{
      ...where,...(q&&{OR:named})
    },include:{_count:{select:{roombuilding:true}}},orderBy:[orderBy,{id:"asc"}]})};
    case "salas":return {category,rows:await tx.room.findMany({...opts,where:{
      ...where,...location,...(q&&{OR:[...named,{kind:text},{building:{name:text}}]})
    },include:{building:true},orderBy:[orderBy,{id:"asc"}]})};
    case "espacos":return {category,rows:await tx.reservableSpace.findMany({...opts,where:{
      ...where,...(typeId&&{typeId}),room:location,...(q&&{OR:[{type:{name:text}},{room:{name:text}},{room:{code:text}},{room:{building:{name:text}}}]})
    },include:{room:{include:{building:true}},type:true},orderBy:[sort==="recent"?{createdAt:"desc"}:{room:{name:sort}},{id:"asc"}]})};
    case "carrinhos":return {category,rows:(await tx.deviceCart.findMany({...opts,where:{
      organizationId,...(typeId&&{typeId}),...(buildingId&&{room:location}),...(status&&status!=="ativo"&&status!=="inativo"&&{status}),
      ...(q&&{OR:[...named,{type:{name:text}},{room:{name:text}},{room:{building:{name:text}}}]})
    },include:cartFields,orderBy:[orderBy,{id:"asc"}]})).map(summarizeCart)};
  }
}

export async function cartDetails(tx:Tx,ctx:Context,id:string,p:number){
  if(!canSeeCatalog(ctx))throw new InputError("Acesso ao inventário não autorizado.");
  const organizationId=ctx.org;
  const cart=await tx.deviceCart.findUnique({where:{organizationId_id:{organizationId,id}},include:cartFields});
  if(!cart)return null;
  const where={organizationId,cartId:id};
  const devices=await tx.device.findMany({where,select:{id:true,code:true,name:true,status:true},orderBy:{code:"asc"},take:pageSize+1,skip:(p-1)*pageSize});
  const latest={orderBy:[{createdAt:"desc" as const},{id:"asc" as const}],take:8};
  const movements=await tx.deviceMovement.findMany({
    where:{organizationId,OR:[{fromCartId:id},{toCartId:id}]},...latest,
    select:{id:true,createdAt:true,device:{select:{code:true}},reason:true,fromCartId:true,toCartId:true}
  });
  const maintenance=await tx.maintenance.findMany({where,...latest,select:{id:true,createdAt:true,device:{select:{code:true}},title:true,status:true}});
  return {cart:summarizeCart(cart),devices,movements,maintenance};
}
