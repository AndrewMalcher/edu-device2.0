import { ArrowRight, LayoutGrid, List, Plus, Search } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Context } from "../application/access";
import { canEditCatalog, canSeeCatalog, setCatalogState } from "../application/catalog";
import { catalogList, catalogOptions } from "../application/catalog-query";
import { mutate } from "../application/secure";
import { catalogFilters, catalogId, cartStatuses, modes, pageSize, targets, type Category } from "../domain/catalog";
import { scoped } from "../infrastructure/scope";
import { ActionForm } from "./action-form";
import { CartCard, CartDetails, locationOf, TypeIcon } from "./catalog-cart";
import { CatalogEditor, createLabels, Options } from "./catalog-editor";
import { Button } from "./ui/button";

const headings={
  tipos:["Tipo","Modalidade","Reserva"],
  blocos:["Bloco","Código","Salas"],
  salas:["Sala","Bloco","Ambiente","Capacidade"],
  espacos:["Espaço","Bloco","Tipo","Pessoas","Unidades"],
  carrinhos:["Carrinho","Tipo","Local","Ocupação","Operacionais","Em manutenção","Indisponíveis"],
};

function Rows({data,editable,base,view}:{view:string,data:Awaited<ReturnType<typeof catalogList>>,editable:boolean,base:string}){
  if(data.category==="carrinhos"&&view==="cards"){
    return <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 2xl:grid-cols-3">{data.rows.slice(0,pageSize).map(cart=><CartCard cart={cart} base={base} editable={editable} key={cart.id}/>)}</div>;
  }
  const headers=headings[data.category];
  function row(item:{id:string;name:string;active?:boolean;status?:keyof typeof cartStatuses},cells:React.ReactNode){
    const state=item.status??(item.active?"AVAILABLE":"RETIRED");
    return <tr key={item.id}>
      {editable&&<td><input type="checkbox" name="ids" className="size-4" aria-label={"Selecionar "+item.name} value={item.id}/></td>}
      {cells}
      <td><span className={"badge "+state}>{item.status?cartStatuses[item.status]:item.active?"Ativo":"Inativo"}</span></td>
      {(editable||item.status)&&<td>
        {editable&&<Link href={base+"&edit="+encodeURIComponent(item.id)}>Editar</Link>}
        {item.status&&<Link className="ml-4" href={base+"&detail="+encodeURIComponent(item.id)}>Ver detalhes</Link>}
      </td>}
    </tr>;
  }
  return <section className="card table-card"><div className="overflow-auto"><table>
    <thead><tr>{editable&&<th>Sel.</th>}{headers.map(label=><th key={label}>{label}</th>)}<th>Status</th>{(editable||data.category==="carrinhos")&&<th>Ações</th>}</tr></thead>
    <tbody>
      {data.category==="tipos"&&data.rows.slice(0,pageSize).map(r=>row(r,<>
        <td><div className="flex items-center gap-3"><TypeIcon icon={r.icon} color={r.color}/><div><strong>{r.name}</strong><small className="max-w-sm whitespace-normal wrap-anywhere">{r.description}</small></div></div></td>
        <td>{modes[r.mode]}</td><td>{r.reservable?"Permitida":"Não permitida"}</td>
      </>))}
      {data.category==="blocos"&&data.rows.slice(0,pageSize).map(r=>row(r,<>
        <td><strong>{r.name}</strong><small className="max-w-sm whitespace-normal wrap-anywhere">{r.description}</small></td>
        <td>{r.code}</td><td>{r._count.roombuilding}</td>
      </>))}
      {data.category==="salas"&&data.rows.slice(0,pageSize).map(r=>row(r,<>
        <td><strong>{r.name}</strong><small>{r.code}</small></td><td>{r.building.name}{!r.building.active&&" (inativo)"}<small>{r.floor&&"Andar "+r.floor}</small></td>
        <td>{r.kind}</td><td>{r.capacity||"—"} pessoas</td>
      </>))}
      {data.category==="espacos"&&data.rows.slice(0,pageSize).map(r=>row({...r,name:r.room.name},<>
        <td><strong>{r.room.name}</strong><small>{r.room.code}</small>
        {(!r.type.active||!r.room.active||!r.room.building.active)&&<small>Vínculo inativo</small>}</td>
        <td>{r.room.building.name}</td><td>{r.type.name}</td><td>{r.room.capacity||"—"}</td><td>1 espaço</td>
      </>))}
      {data.category==="carrinhos"&&data.rows.slice(0,pageSize).map(r=>row(r,<>
        <td><strong>{r.name}</strong><small>{r.code}</small></td><td>{r.type.name}</td><td>{locationOf(r)}</td>
        <td>{r.counts.total} de {r.capacity}</td><td>{r.counts.operational}</td><td>{r.counts.maintenance}</td><td>{r.counts.blocked}</td>
      </>))}
    </tbody>
  </table></div></section>
}

export async function Catalog({ctx,page,query}:{ctx:Context,page:string,query:Record<string,string>}){
  if(!canSeeCatalog(ctx)||!Object.hasOwn(targets,page))notFound();
  const kind:Category=page==="salas"&&query.section==="blocos"?"blocos":page as Category;
  const org=ctx.org;
  const editable=canEditCatalog(ctx),cart=kind==="carrinhos";
  const filters=catalogFilters.parse(query);
  const {p,view}=filters;
  const base="/?"+new URLSearchParams({org,page,...(kind==="blocos"?{section:"blocos"}:{})});
  if(query.create==="1"||query.edit){
    const id=catalogId.optional().safeParse(query.edit);
    if(!id.success||!editable)notFound();
    return <CatalogEditor ctx={ctx} kind={kind} id={id.data} base={base}/>;
  }
  if(cart&&query.detail){
    const id=catalogId.safeParse(query.detail);
    if(!id.success)notFound();
    return <CartDetails ctx={ctx} base={base} id={id.data} p={p}/>;
  }
  const [data,options]=await scoped(org,tx=>Promise.all([catalogList(tx,ctx,kind,filters),catalogOptions(tx,ctx,kind,false)]));
  function href(values:Partial<typeof filters>){
    const params=new URLSearchParams();
    for(const [key,v] of Object.entries({...filters,...values}))if(v)params.set(key,String(v));
    return base+"&"+params;
  }
  async function change(form:FormData){
    "use server";
    return mutate(org,"catalog.manage",(tx,actor)=>setCatalogState(tx,actor,kind,form));
  }
  const roomBase="/?org="+encodeURIComponent(org)+"&page=salas";
  const rows=<Rows data={data} editable={editable} base={base} view={view}/>;
  return <div className="grid grid-cols-1 gap-5">
    <section className="card">
      <div className="flex justify-between items-center flex-wrap gap-4 mb-5">
        {page==="salas"?<div className="flex gap-4 font-medium">
          <Link href={roomBase} aria-current={kind==="salas"?"page":undefined} className={kind==="salas"?"underline underline-offset-4":""}>Salas</Link>
          <Link href={roomBase+"&section=blocos"} aria-current={kind==="blocos"?"page":undefined} className={kind==="blocos"?"underline underline-offset-4":""}>Blocos</Link>
        </div>:cart?<div className="flex gap-4">
          <Link className="inline-flex items-center gap-2" aria-current={view==="cards"?"page":undefined} href={href({view:"cards"})}><LayoutGrid size={16}/>Cartões</Link>
          <Link className="inline-flex items-center gap-2" aria-current={view==="table"?"page":undefined} href={href({view:"table"})}><List size={16}/>Tabela</Link>
        </div>:<h2>{kind==="espacos"?"Ambientes de uso exclusivo":"Catálogo da instituição"}</h2>}
        {editable&&<Link href={base+"&create=1"} className="inline-flex items-center rounded-lg px-4 py-2 bg-blue-600 hover:bg-blue-700 !text-white font-medium gap-2"><Plus size={16}/>{createLabels[kind]}</Link>}
      </div>
      <form action="/" key={JSON.stringify(filters)} className="flex gap-3 flex-wrap items-end">
        <input type="hidden" name="org" value={org}/><input type="hidden" name="page" value={page}/>
        {kind==="blocos"&&<input type="hidden" name="section" value="blocos"/>}
        {cart&&<input type="hidden" name="view" value={view}/>}
        <label className="grow basis-52">Pesquisar<input type="search" name="q" className="field" placeholder={kind==="tipos"?"Nome ou descrição":"Nome ou código"} maxLength={120} defaultValue={filters.q}/></label>
        <label>Status<select name="status" className="field" defaultValue={filters.status}>
          <option value="">Todos</option>
          <Options map={cart?cartStatuses:{ativo:"Ativo",inativo:"Inativo"}}/>
        </select></label>
        {kind==="tipos"&&<>
          <label>Modalidade<select className="field" name="mode" defaultValue={filters.mode}><option value="">Todas</option><Options map={modes}/></select></label>
          <label>Reserva<select className="field" name="reservable" defaultValue={filters.reservable}>
            <option value="">Todas</option><option value="sim">Permitida</option><option value="nao">Não permitida</option>
          </select></label>
        </>}
        {(cart||kind==="espacos")&&<label>Tipo<select name="typeId" className="field max-w-56" defaultValue={filters.typeId}>
          <option value="">Todos</option>
          {options.types.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}
        </select></label>}
        {(cart||kind==="espacos"||kind==="salas")&&<label>Bloco<select name="buildingId" className="field max-w-56" defaultValue={filters.buildingId}>
          <option value="">Todos</option>
          {options.buildings.map(b=><option value={b.id} key={b.id}>{b.name}</option>)}
        </select></label>}
        <label>Ordenação<select name="sort" className="field" defaultValue={filters.sort}>
          <option value="asc">Nome A–Z</option><option value="desc">Nome Z–A</option><option value="recent">Mais recentes</option>
        </select></label>
        <Button variant="outline" type="submit"><Search size={16}/>Filtrar</Button><Link href={base} className="p-3">Limpar</Link>
      </form>
    </section>
    {!data.rows.length?<p className="card text-center">Nenhum registro encontrado.</p>:editable?
      <ActionForm className="grid grid-cols-1 gap-3 justify-items-start [&>*:not(button)]:w-full [&>*]:min-w-0" action={change} submit="Aplicar aos selecionados" confirm="Confirmar a mudança de situação nos registros selecionados?">
        {rows}
        <div className="flex gap-3 flex-wrap items-end">
          <label>Ação em lote<select name="action" className="field" defaultValue="" required>
            <option value="" disabled>Escolha a ação</option><option value="deactivate">Desativar</option>
            <option value="activate">{cart?"Reativar como disponível":"Ativar"}</option>
          </select></label>
          {cart&&<label className="grow basis-60">Motivo<input className="field" name="reason" minLength={3} maxLength={400} required/></label>}
        </div>
      </ActionForm>:rows}
    {(p>1||data.rows.length>pageSize)&&<div className="flex items-center flex-wrap gap-5">
      {p>1&&<Link href={href({p:p-1})}>Anterior</Link>}Página {p}
      {data.rows.length>pageSize&&<Link href={href({p:p+1})} className="inline-flex gap-1 items-center">Próxima <ArrowRight size={16}/></Link>}
    </div>}
  </div>
}

