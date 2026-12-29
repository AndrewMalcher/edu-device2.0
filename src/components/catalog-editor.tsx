import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { type Context } from "../application/access";
import { canEditCatalog, catalogRecord, saveCatalog } from "../application/catalog";
import { catalogOptions } from "../application/catalog-query";
import { mutate } from "../application/secure";
import { cartStatuses, modes, typeIcons, type Category } from "../domain/catalog";
import { scoped } from "../infrastructure/scope";
import { ActionForm } from "./action-form";

export const createLabels={tipos:"Novo tipo",blocos:"Novo bloco",salas:"Nova sala",espacos:"Novo espaço",carrinhos:"Novo carrinho"};
const editLabels={tipos:"Editar tipo",blocos:"Editar bloco",salas:"Editar sala",espacos:"Editar espaço",carrinhos:"Editar carrinho"};

export function LocationOptions({rooms}:{rooms:{id:string,name:string,code:string,building:{name:string}}[]}){
  return rooms.map(room=><option key={room.id} value={room.id}>{room.building.name} · {room.name} ({room.code})</option>);
}

export function Options({map}:{map:Record<string,string>}){
  return Object.entries(map).map(([id,name])=><option key={id} value={id}>{name}</option>);
}

type EditorValues={
  name:string;code:string;description:string|null;icon:string;color:string;mode:string;reservable:boolean;
  capacity:number;typeId:string;roomId:string|null;status:string;buildingId:string;kind:string;floor:string|null;notes:string|null;
};

export async function CatalogEditor({ctx,kind,id,base}:{ctx:Context;kind:Category;id?:string;base:string}){
  if(!canEditCatalog(ctx))notFound();
  const org=ctx.org;
  const {item,options}=await scoped(org,async tx=>({
    item:id?await catalogRecord(tx,ctx,kind,id):null,
    options:await catalogOptions(tx,ctx,kind,true),
  }));
  if(id&&!item)notFound();
  const value:Partial<EditorValues>=item??{};
  const cart=kind==="carrinhos",space=kind==="espacos";
  const needsType=(cart||space)&&!options.types.length;
  const needsBuilding=kind==="salas"&&!options.buildings.length;
  const needsRoom=space&&!options.rooms.length;
  const invalidType=value.typeId&&!options.types.some(t=>t.id===value.typeId);
  const invalidRoom=value.roomId&&!options.rooms.some(r=>r.id===value.roomId);
  async function save(form:FormData){
    "use server";
    const result=await mutate(org,"catalog.manage",async(tx,actor)=>{
      await saveCatalog(tx,actor,kind,form,id);
    });
    if(result.ok)redirect(base);
    return result;
  }

  return <section className="card max-w-4xl">
    <div className="flex flex-wrap gap-3 justify-between items-center mb-5">
      <h2>{id?editLabels[kind]:createLabels[kind]}</h2>
      <Link href={base}>Voltar à lista</Link>
    </div>
    {item&&<small className="mb-4 wrap-anywhere">ID {item.id} · Cadastro em {item.createdAt.toLocaleDateString("pt-BR",{timeZone:ctx.timezone})} · Atualização em {item.updatedAt.toLocaleString("pt-BR",{timeZone:ctx.timezone})}</small>}
    {needsType&&<p className="mb-4">Nenhum tipo {cart?"agrupado ativo":"ativo e reservável de espaço físico"}. <Link href={"/?org="+encodeURIComponent(org)+"&page=tipos"}>Configurar tipos</Link></p>}
    {needsBuilding&&<p className="mb-4">Cadastre ou reative um bloco. <Link href={base+"&section=blocos"}>Ver blocos</Link></p>}
    {needsRoom&&<p className="mb-4">É necessário ter uma sala ativa. <Link href={"/?org="+encodeURIComponent(org)+"&page=salas"}>Ver salas</Link></p>}
    {!needsType&&!needsBuilding&&!needsRoom&&<ActionForm action={save} submit={id?"Salvar alterações":"Cadastrar"} confirm={id?"Salvar as alterações deste cadastro?":undefined}>
      {item&&<input type="hidden" name="version" value={item.updatedAt.toISOString()}/>}
      <div className="grid gap-4 sm:grid-cols-2 mb-6">
        {!space&&<label>Nome<input required name="name" maxLength={120} className="field" defaultValue={value.name}/></label>}
        {!space&&kind!=="tipos"&&<label>Código<input required name="code" maxLength={64} className="field" defaultValue={value.code}/></label>}
        {kind==="tipos"&&<>
          <label>Modalidade de controle<select name="mode" className="field" defaultValue={value.mode}><Options map={modes}/></select></label>
          <label>Ícone<select name="icon" className="field" defaultValue={value.icon}><Options map={typeIcons}/></select></label>
          <label>Cor de identificação<input type="color" name="color" className="field" defaultValue={value.color??"#2563eb"}/></label>
          <label className="sm:col-span-2 flex items-center gap-2"><input name="reservable" type="checkbox" defaultChecked={value.reservable??true}/>Permitir reserva</label>
        </>}
        {kind==="salas"&&<>
          <label>Bloco<select name="buildingId" required className="field" defaultValue={value.buildingId??""}>
            <option value="">Escolha o bloco</option>
            {options.buildings.map(b=><option key={b.id} value={b.id}>{b.name} ({b.code})</option>)}
          </select></label>
          <label>Tipo de ambiente<input required name="kind" className="field" defaultValue={value.kind} maxLength={120}/></label>
          <label>Andar (opcional)<input name="floor" maxLength={64} className="field" defaultValue={value.floor??""}/></label>
        </>}
        {(cart||space)&&<>
          <label>Tipo de recurso<select name="typeId" required className="field" defaultValue={invalidType?"":value.typeId??""}>
            <option value="">{invalidType?"Tipo inativo. Selecione outro":"Escolha o tipo"}</option>
            {options.types.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}
          </select></label>
          <label>{space?"Sala":"Armazenamento · bloco e sala"}<select name="roomId" className="field" required={space} disabled={space&&!!id} defaultValue={value.roomId??""}>
            <option value="">{space?"Escolha a sala":"Sem sala de armazenamento"}</option>
            {invalidRoom&&<option value={value.roomId!}>Sala ou bloco inativo</option>}
            <LocationOptions rooms={options.rooms}/>
          </select>
          {space&&id&&<input type="hidden" name="roomId" value={value.roomId!}/>}
          {invalidRoom&&<small>Reative a sala e o bloco para manter este vínculo.</small>}
          </label>
          {space&&<p className="sm:col-span-2">Cada sala corresponde a um único espaço de uso exclusivo, independentemente da capacidade de pessoas.</p>}
        </>}
        {(kind==="salas"||cart)&&<label>{cart?"Capacidade máxima de equipamentos":"Capacidade de pessoas"}<input type="number" required min={1} max={9999999} name="capacity" className="field" defaultValue={value.capacity}/></label>}
        {cart&&<label>Status operacional<select name="status" className="field" defaultValue={value.status}><Options map={cartStatuses}/></select></label>}
        {!space&&<label className={cart?"":"sm:col-span-2"}>Descrição (opcional)<textarea className="field" name="description" maxLength={1200} defaultValue={value.description??""}/></label>}
        {cart&&<label>Observações (opcional)<textarea className="field" name="notes" maxLength={1200} defaultValue={value.notes??""}/></label>}
        {cart&&id&&<label className="sm:col-span-2">Motivo da mudança de sala ou status<input name="reason" className="field" minLength={3} maxLength={400}/><small>Obrigatório ao mudar a sala ou o status. Alterar a sala de armazenamento movimenta todos os equipamentos deste carrinho.</small></label>}
      </div>
    </ActionForm>}
  </section>
}
