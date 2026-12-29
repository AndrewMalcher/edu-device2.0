import "dotenv/config";
import { randomUUID } from "node:crypto";
import { test, expect, afterAll } from "vitest";
import { db } from "../src/infrastructure/db";
import { setScope } from "../src/infrastructure/scope";
import { contextsFor, type Context } from "../src/application/access";
import { type Tx } from "../src/application/secure";
import { saveCatalog, setCatalogState, catalogRecord } from "../src/application/catalog";
import { cartDetails, catalogList } from "../src/application/catalog-query";
import { createDevices } from "../src/application/devices";
import { catalogInput, catalogFilters, percentage } from "../src/domain/catalog";

const local=process.env.DATABASE_URL&&new URL(process.env.DATABASE_URL).hostname==="127.0.0.1";
afterAll(()=>db.$disconnect());

function form(data:Record<string,string>){
  const f=new FormData();
  for(const [key,value] of Object.entries(data))f.set(key,value);
  return f;
}
const type={name:"Tipo",mode:"GROUPED",icon:"Monitor",color:"#123456",reservable:"on"};
const building={name:"Bloco Norte",code:"bn"};
const room={name:"Auditório",code:"a",capacity:"25",kind:"Auditório"};
const cart={name:"Carrinho",code:"cart",capacity:"2",status:"AVAILABLE"};

test("valida cores, ícones e capacidade do catálogo no servidor",()=>{
  expect(catalogInput.safeParse({category:"tipos",data:{...type,color:"url(file)"}}).success).toBe(false);
  expect(catalogInput.safeParse({category:"tipos",data:{...type,icon:"arbitrário"}}).success).toBe(false);
  for(const value of ["-1","0","1.5","2e2",""]){
    expect(catalogInput.safeParse({category:"carrinhos",data:{...cart,capacity:value,typeId:"x",roomId:""}}).success).toBe(false);
  }
  expect(percentage(0,0)).toBe(0);
  expect(percentage(2,3)).toBe(67);
});

async function fixture(work:(tx:Tx,ctx:Context,other:string)=>Promise<void>){
  const rollback=new Error("Desfazer o teste");
  await expect(db.$transaction(async tx=>{
    const settings={timezone:"America/Manaus",advanceDays:30,cancelMinutes:30,simultaneousLimit:1};
    const org=await tx.organization.create({data:{name:"Teste",organizationsettings:{create:settings}}});
    const other=await tx.organization.create({data:{name:"Outra"}});
    const user=await tx.user.create({data:{name:"Usuário",email:randomUUID()+"@teste.invalid"}});
    await tx.organizationMembership.create({data:{userId:user.id,organizationId:org.id,role:"ADMIN",acceptedAt:new Date()}});
    const [ctx]=await contextsFor(tx,user.id);
    await setScope(tx,ctx.org);
    await work(tx,ctx,other.id);
    throw rollback;
  },{timeout:15000,isolationLevel:"Serializable"})).rejects.toBe(rollback);
}

test.skipIf(!local)("hierarquia institucional, salas, espaço exclusivo e auditoria",async()=>fixture(async(tx,ctx,other)=>{
  const id=await saveCatalog(tx,ctx,"blocos",form(building));
  expect(await catalogRecord(tx,ctx,"blocos",id)).toMatchObject({code:"BN",active:true});
  const roomId=await saveCatalog(tx,ctx,"salas",form({...room,buildingId:id}));
  const foreign=await tx.building.create({data:{...building,organizationId:other}});
  await expect(saveCatalog(tx,ctx,"salas",form({...room,code:"B",buildingId:foreign.id}))).rejects.toThrow(/bloco ativo/);
  const typeId=await saveCatalog(tx,ctx,"tipos",form({...type,mode:"SPACE"}));
  await saveCatalog(tx,ctx,"espacos",form({typeId,roomId}));
  await expect(saveCatalog(tx,ctx,"espacos",form({typeId,roomId}))).rejects.toThrow(/já possui/);
  const list=await catalogList(tx,ctx,"espacos",catalogFilters.parse({q:"Norte",buildingId:id}));
  expect(list.rows).toHaveLength(1);
  expect(list.rows[0]).toMatchObject({room:{capacity:25}});
  await setCatalogState(tx,ctx,"blocos",form({ids:id,action:"deactivate"}));
  await expect(saveCatalog(tx,ctx,"salas",form({...room,buildingId:id}))).rejects.toThrow(/bloco ativo/);
  await setCatalogState(tx,ctx,"blocos",form({ids:id,action:"activate"}));
  const logs=await tx.auditLog.findMany({where:{targetId:id,organizationId:ctx.org,actorId:ctx.memberId}});
  expect(logs).toHaveLength(3);
}));

test.skipIf(!local)("carrinho, limite de capacidade, movimentação dos vínculos e desativação lógica",async()=>fixture(async(tx,ctx)=>{
  const typeId=await saveCatalog(tx,ctx,"tipos",form(type));
  const otherType=await saveCatalog(tx,ctx,"tipos",form({...type,name:"Outro"}));
  const buildingId=await saveCatalog(tx,ctx,"blocos",form(building));
  const roomId=await saveCatalog(tx,ctx,"salas",form({...room,buildingId}));
  const input={...cart,typeId,roomId:""};
  const id=await saveCatalog(tx,ctx,"carrinhos",form(input));
  const version=(await catalogRecord(tx,ctx,"carrinhos",id))!.updatedAt.toISOString();
  const common={name:"Equipamento",typeId,cartId:id,condition:"NEW" as const};
  await createDevices(tx,ctx,[{...common,code:"X",status:"AVAILABLE"},{...common,code:"Y",status:"MAINTENANCE"}]);
  const update={...input,version};
  await expect(saveCatalog(tx,ctx,"carrinhos",form({...update,capacity:"1"}),id)).rejects.toThrow(/capacidade/);
  await expect(saveCatalog(tx,ctx,"carrinhos",form({...update,typeId:otherType}),id)).rejects.toThrow(/trocar o tipo/);
  await expect(saveCatalog(tx,ctx,"carrinhos",form({...update,roomId}),id)).rejects.toThrow(/motivo/);
  await saveCatalog(tx,ctx,"carrinhos",form({...update,roomId,reason:"Novo local"}),id);
  const detail=await cartDetails(tx,ctx,id,1);
  expect(detail?.cart.counts).toMatchObject({total:2,operational:1,maintenance:1});
  expect(detail?.movements.filter(m=>m.reason==="Novo local")).toHaveLength(2);
  expect(await tx.device.count({where:{organizationId:ctx.org,roomId,cartId:id}})).toBe(2);
  await setCatalogState(tx,ctx,"carrinhos",form({ids:id,action:"deactivate",reason:"Aposentadoria"}));
  expect((await cartDetails(tx,ctx,id,1))?.cart.counts).toMatchObject({total:2,operational:0});
  await expect(createDevices(tx,ctx,[{...common,code:"Z",status:"AVAILABLE"}])).rejects.toThrow(/indisponível/);
}));

test.skipIf(!local)("isolamento das leituras e gravações do catálogo por instituição e perfil",async()=>fixture(async(tx,ctx,other)=>{
  const foreign=await tx.resourceType.create({data:{organizationId:other,name:"Tipo",mode:"GROUPED"}});
  const operator={...ctx,role:"IT_OPERATOR" as const,permissions:["inventory.read"]};
  const teacher={...ctx,role:"TEACHER" as const};
  expect(await catalogRecord(tx,operator,"tipos",foreign.id)).toBeNull();
  await expect(saveCatalog(tx,operator,"tipos",form(type))).rejects.toThrow(/não autorizado/);
  await expect(catalogRecord(tx,teacher,"tipos",foreign.id)).rejects.toThrow(/não autorizado/);
  await expect(saveCatalog(tx,ctx,"carrinhos",form({...cart,roomId:"",typeId:foreign.id}))).rejects.toThrow(/agrupado/);
  const id=await saveCatalog(tx,ctx,"tipos",form({...type,mode:"INDIVIDUAL"}));
  await expect(saveCatalog(tx,ctx,"carrinhos",form({...cart,roomId:"",typeId:id}))).rejects.toThrow(/agrupado/);
  await expect(setCatalogState(tx,ctx,"tipos",form({ids:foreign.id,action:"deactivate"}))).rejects.toThrow(/indisponível/);
}));

