import type { Context } from "./access";
import { audit, InputError, type Tx } from "./secure";
import { syncCartRoom } from "./devices";
import { bulkSelection, catalogInput, reason, targets, type Category } from "../domain/catalog";

export function canSeeCatalog(ctx:Context){
  return ctx.org!=="global" && !!ctx.memberId && ctx.role!=="TEACHER" && ctx.permissions.includes("inventory.read");
}
export function canEditCatalog(ctx:Context) {
  return canSeeCatalog(ctx) && ctx.permissions.includes("catalog.manage");
}

export async function catalogRecord(tx:Tx,ctx:Context,kind:Category,id:string){
  if (!canSeeCatalog(ctx)) throw new InputError("Acesso ao inventário não autorizado.");
  const where={organizationId_id:{organizationId:ctx.org,id}};
  switch(kind){
    case "tipos":return tx.resourceType.findUnique({where});
    case "blocos":return tx.building.findUnique({where});
    case "salas":return tx.room.findUnique({where});
    case "espacos":return tx.reservableSpace.findUnique({where});
    case "carrinhos":return tx.deviceCart.findUnique({where});
  }
}

type RecordData=Exclude<Awaited<ReturnType<typeof catalogRecord>>,null>;
function snapshot(item:RecordData) {
  // Descrições e observações livres não devem ir para o log de acesso.
  return Object.fromEntries(Object.entries(item).filter(([key])=>["name","code","typeId","capacity","status","mode","icon","color","active","buildingId","roomId","kind","floor","reservable"].includes(key)));
}

async function validateReferences(tx:Tx,organizationId:string,roomId:string|null,typeId:string,mode:"SPACE"|"GROUPED"){
  const type=await tx.resourceType.findFirst({where:{organizationId,id:typeId,active:true,mode,...(mode==="SPACE"?{reservable:true}:{})},select:{id:true}});
  if(!type)throw new InputError(mode==="SPACE"?"Escolha um tipo ativo e reservável de espaço físico.":"Escolha um tipo agrupado ativo da instituição.");
  if(roomId&&!await tx.room.findFirst({where:{organizationId,id:roomId,active:true,building:{active:true}},select:{id:true}}))
    throw new InputError("Escolha uma sala ativa de um bloco ativo da instituição.");
}

async function validateCartEdit(tx:Tx,organizationId:string,cartId:string,capacity:number,typeChanged:boolean){
  const where={organizationId,cartId};
  const count=await tx.device.count({where});
  if (capacity<count)throw new InputError("A capacidade não pode ser inferior à quantidade de equipamentos vinculados.");
  if(typeChanged&&(count||await tx.bookingItem.count({where})))
    throw new InputError("Há equipamentos ou reservas vinculadas. Não é possível trocar o tipo do carrinho.");
}

function changeReason(form:FormData) {
  const parsed=reason.safeParse(form.get("reason"));
  if(!parsed.success)throw new InputError("Informe o motivo da alteração com pelo menos três caracteres.");
  return parsed.data;
}

// Chamado dentro da transação serializável de mutate. O escopo vem da sessão revalidada.
export async function saveCatalog(tx:Tx,ctx:Context,kind:Category,form:FormData,id?:string){
  if(!canEditCatalog(ctx))throw new InputError("Gerenciamento de cadastros não autorizado.");
  const parsed=catalogInput.safeParse({data:Object.fromEntries(form),category:kind});
  if(!parsed.success)throw new InputError("Confira os campos obrigatórios, os formatos e as capacidades informadas.");
  const {category,data}=parsed.data;
  const organizationId=ctx.org;
  const before=id?await catalogRecord(tx,ctx,kind,id):null;
  if(id&&(!before||before.updatedAt.toISOString()!==form.get("version")))throw new InputError("Registro indisponível ou alterado. Atualize a página.");
  const where={organizationId_id:{organizationId,id:id??""}};
  let item:RecordData;
  let movementReason:string|undefined;
  switch(category){
    case "tipos":{
      if(before&&"mode" in before&&before.mode!==data.mode){
        const linked={organizationId,typeId:before.id};
        if(await tx.device.count({where:linked})||await tx.deviceCart.count({where:linked})||await tx.reservableSpace.count({where:linked})||await tx.bookingItem.count({where:linked}))
          throw new InputError("A modalidade não pode mudar enquanto houver vínculos com este tipo.");
      }
      if(before&&!data.reservable&&await tx.reservableSpace.count({where:{organizationId,typeId:before.id,active:true}}))
        throw new InputError("Desative os espaços vinculados antes de retirar a permissão de reserva.");
      item=before?await tx.resourceType.update({where,data}):await tx.resourceType.create({data:{...data,organizationId}});
      break;
    }
    case "blocos":{
      item=before?await tx.building.update({where,data}):await tx.building.create({data:{...data,organizationId}});
      break;
    }
    case "salas":{
      const building=await tx.building.findFirst({where:{organizationId,id:data.buildingId,active:true},select:{id:true}});
      if(!building) throw new InputError("Escolha um bloco ativo da instituição.");
      item=before?await tx.room.update({where,data}):await tx.room.create({data:{...data,organizationId}});
      break;
    }
    case "espacos":{
      await validateReferences(tx,organizationId,data.roomId,data.typeId,"SPACE");
      if(before&&"roomId" in before&&before.roomId!==data.roomId)
        throw new InputError("O espaço é exclusivo da sala de origem. Cadastre outro para uma nova sala.");
      if(!before&&await tx.reservableSpace.findFirst({where:{organizationId,roomId:data.roomId},select:{id:true}}))
        throw new InputError("Esta sala já possui um espaço. Edite ou reative o cadastro existente.");
      item=before?await tx.reservableSpace.update({where,data}):await tx.reservableSpace.create({data:{...data,organizationId}});
      break;
    }
    case "carrinhos":{
      await validateReferences(tx,organizationId,data.roomId,data.typeId,"GROUPED");
      if(before&&"status" in before) {
        await validateCartEdit(tx,organizationId,before.id,data.capacity,before.typeId!==data.typeId);
        if(data.roomId!==before.roomId||data.status!==before.status)movementReason=changeReason(form);
      }
      item=before?await tx.deviceCart.update({where,data}):await tx.deviceCart.create({data:{...data,organizationId}});
      if(before&&"status" in before&&data.roomId!==before.roomId)
        await syncCartRoom(tx,ctx,before.id,data.roomId,movementReason!);
      break;
    }
  }
  await audit(tx,ctx,{organizationId,target:targets[kind],targetId:item.id,
    action:before?"Edição de cadastro":"Novo cadastro",
    before:before?snapshot(before):undefined,
    after:{...snapshot(item),...(movementReason?{reason:movementReason}:{})}});
  return item.id;
}

export async function setCatalogState(tx:Tx,ctx:Context,category:Category,form:FormData){
  if(!canEditCatalog(ctx))throw new InputError("Gerenciamento de cadastros não autorizado.");
  const parsed=bulkSelection.safeParse({category,ids:form.getAll("ids"),action:form.get("action")});
  if(!parsed.success)throw new InputError("Selecione os registros e a ação desejada.");
  const {ids,action}=parsed.data;
  const organizationId=ctx.org;
  const active=action==="activate";
  const motive=category==="carrinhos"?changeReason(form):null;
  let changed=0;
  for(const id of ids.sort()){
    const current=await catalogRecord(tx,ctx,category,id);
    if(!current)throw new InputError("Registro indisponível na instituição.");
    if("active" in current?current.active===active:(current.status!=="RETIRED")===active)continue;
    const where={organizationId_id:{organizationId,id}};
    const data={active};
    let item:RecordData;
    switch(category){
      case "tipos":item=await tx.resourceType.update({where,data});break;
      case "blocos":item=await tx.building.update({where,data});break;
      case "salas":{
        if(active&&!await tx.room.findFirst({where:{id,organizationId,building:{active:true}},select:{id:true}}))throw new InputError("Reative o bloco antes de ativar a sala.");
        item=await tx.room.update({where,data});break;
      }
      case "espacos":{
        if(active&&"typeId" in current)await validateReferences(tx,organizationId,current.roomId,current.typeId,"SPACE");
        item=await tx.reservableSpace.update({where,data});break;
      }
      case "carrinhos":{
        if(active&&"typeId" in current)await validateReferences(tx,organizationId,current.roomId,current.typeId,"GROUPED");
        item=await tx.deviceCart.update({where,data:{status:active?"AVAILABLE":"RETIRED"}});break;
      }
    }
    await audit(tx,ctx,{organizationId,target:targets[category],targetId:id,action:active?"Ativação":"Desativação",
      before:snapshot(current),after:{...snapshot(item),...(motive?{reason:motive}:{})}});
    changed++;
  }
  if(!changed)throw new InputError("Os registros selecionados já estavam na situação desejada.");
  return changed===1?"Um registro atualizado.":changed+" registros atualizados.";
}

