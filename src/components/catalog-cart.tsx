import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, Box, Building2, Laptop, LayoutGrid, MapPin, Mic, Monitor, Projector, Tablet, Video } from "lucide-react";
import type { Context } from "../application/access";
import { canEditCatalog } from "../application/catalog";
import { cartDetails, type CartSummary } from "../application/catalog-query";
import { cartStatuses, pageSize, percentage } from "../domain/catalog";
import { maintenanceStatuses } from "../domain/upkeep";
import { scoped } from "../infrastructure/scope";

const icons={Box,Building2,Laptop,LayoutGrid,Mic,Monitor,Projector,Tablet,Video};
export function TypeIcon({icon,color}:{icon:string;color:string}){
  const Icon=Object.hasOwn(icons,icon)?icons[icon as keyof typeof icons]:Box;
  return <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-line" style={{color,backgroundColor:color+"14"}}><Icon size={21} aria-hidden/></span>
}
export function locationOf(c:CartSummary){
  return c.room?c.room.building.name+" · "+c.room.name:"Sem sala";
}

export function CartCard({cart,base,editable,detail=false}:{cart:CartSummary,base:string,editable:boolean,detail?:boolean}){
  const {counts}=cart;
  const occupancy=percentage(counts.total,cart.capacity);
  return <article className="card">
    <div className="flex gap-3 items-start mb-4">
      <TypeIcon icon={cart.type.icon} color={cart.type.color}/>
      <div className="grow min-w-0 wrap-anywhere">
        <h2>{cart.name}</h2>
        <small>{cart.code} · {cart.type.name}{!cart.type.active&&" (tipo inativo)"}</small>
      </div>
      {editable&&!detail&&<input aria-label={"Selecionar "+cart.name} className="size-4 shrink-0" type="checkbox" name="ids" value={cart.id}/>}
    </div>
    <div className="flex justify-between gap-3 items-center flex-wrap mb-5">
      <span className="text-muted text-sm inline-flex gap-1 items-center wrap-anywhere"><MapPin size={14}/>{locationOf(cart)}</span>
      <span className={"badge "+cart.status}>{cartStatuses[cart.status]}</span>
    </div>
    <div className="flex justify-between text-sm mb-2">
      <span>Ocupação · {occupancy}%</span>
      <strong>{counts.total} de {cart.capacity}</strong>
    </div>
    <div role="meter" aria-label="Ocupação do carrinho" aria-valuenow={counts.total} aria-valuemin={0} aria-valuemax={cart.capacity} className="h-2 rounded-full overflow-hidden bg-soft">
      <div className="h-full rounded-full bg-blue-600" style={{width:occupancy+"%"}}/>
    </div>
    <dl className="grid grid-cols-2 gap-4 my-5 text-sm">
      {([
        ["Cadastrados",counts.total],
        ["Operacionais",counts.operational+" ("+percentage(counts.operational,counts.total)+"%)"],
        ["Em manutenção",counts.maintenance],
        ["Indisponíveis",counts.blocked],
        ...(detail?[["Disponíveis agora",counts.available],["Em utilização",counts.inUse],["Extraviados",counts.lost],["Desativados",counts.retired]]:[]),
      ]).map(([label,value])=><div key={label}>
        <dt className="text-xs text-muted">{label}</dt>
        <dd className="text-lg font-semibold mt-1">{value}</dd>
      </div>)}
    </dl>
    <div className="flex gap-4 items-center justify-between border-t border-line pt-4 font-medium">
      {editable&&<Link href={base+"&edit="+encodeURIComponent(cart.id)}>Editar</Link>}
      {!detail?<Link className="inline-flex gap-1 items-center" href={base+"&detail="+encodeURIComponent(cart.id)}>Ver detalhes <ArrowRight size={16}/></Link>:<Link href={base}>Ver carrinhos</Link>}
    </div>
  </article>
}

export async function CartDetails({ctx,base,id,p}:{ctx:Context,base:string,id:string,p:number}){
  const data=await scoped(ctx.org,tx=>cartDetails(tx,ctx,id,p));
  if(!data)notFound();
  const {cart,devices,movements,maintenance}=data;
  const editable=canEditCatalog(ctx);
  const date=(d:Date)=>d.toLocaleString("pt-BR",{timeZone:ctx.timezone,dateStyle:"short",timeStyle:"short"});
  const url="/?org="+encodeURIComponent(ctx.org)+"&page=";
  const cartParam="&cartId="+encodeURIComponent(id);
  return <div className="grid grid-cols-1 gap-5">
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      <CartCard cart={cart} editable={editable} base={base} detail/>
      <section className="card">
        <h2>Informações gerais</h2>
        <dl className="grid gap-4 my-5 wrap-anywhere">
          {[
            ["Instituição",ctx.organizationName],["Identificador",cart.id],
            ["Descrição",cart.description],["Observações",cart.notes],
            ["Cadastro",date(cart.createdAt)],["Última atualização",date(cart.updatedAt)],
          ].map(([label,value])=><div key={label}><dt className="text-xs text-muted">{label}</dt><dd>{value||"—"}</dd></div>)}
        </dl>
        <div className="flex gap-3 flex-wrap border-t border-line pt-4">
          <Link href={url+"equipamentos"+cartParam}>Consultar equipamentos</Link>
          {cart.status==="AVAILABLE"&&cart.type.active&&cart.capacity>cart.counts.total&&<>
            {editable&&<Link href={url+"equipamentos&create=1"+cartParam}>Cadastrar equipamento</Link>}
            <Link href={url+"equipamentos&moveTo="+encodeURIComponent(id)}>Associar equipamentos</Link>
          </>}
        </div>
      </section>
    </div>
    <section className="card table-card">
      <div className="table-title"><h2>Equipamentos vinculados</h2><small>Capacidade máxima de {cart.capacity} equipamentos</small></div>
      {devices.length?<div className="overflow-auto"><table><thead><tr><th>Código</th><th>Nome</th><th>Status</th><th>Consulta</th></tr></thead><tbody>
        {devices.slice(0,pageSize).map(d=><tr key={d.id}>
          <td>{d.code}</td><td>{d.name}</td><td>{cartStatuses[d.status]}</td>
          <td><Link href={url+"equipamentos&id="+encodeURIComponent(d.id)}>Histórico</Link>{editable&&<Link className="ml-4" href={url+"equipamentos&edit="+encodeURIComponent(d.id)}>Editar vínculo</Link>}</td>
        </tr>)}
      </tbody></table></div>:<p className="p-6 text-center">Nenhum equipamento nesta página.</p>}
      {(p>1||devices.length>pageSize)&&<div className="table-title">
        {p>1&&<Link href={base+"&detail="+encodeURIComponent(id)+"&p="+(p-1)}>Anterior</Link>}Página {p}
        {devices.length>pageSize&&<Link href={base+"&detail="+encodeURIComponent(id)+"&p="+(p+1)}>Próxima</Link>}
      </div>}
    </section>
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      <section className="card">
        <div className="flex justify-between items-center gap-3 flex-wrap mb-3"><h2>Movimentações recentes</h2><Link href={url+"movimentacoes"+cartParam}>Ver todas</Link></div>
        {movements.length?movements.map(m=><div className="py-3 border-t border-line wrap-anywhere" key={m.id}>
          <strong>{m.device.code}</strong> · {m.fromCartId===id?(m.toCartId===id?"Mudança de local":"Saída"):"Entrada"}
          <small>{date(m.createdAt)} · {m.reason}</small>
        </div>):<p>Sem movimentações registradas.</p>}
      </section>
      <section className="card">
        <div className="flex justify-between items-center gap-3 flex-wrap mb-3"><h2>Manutenções recentes</h2><Link href={url+"manutencoes"+cartParam}>Ver todas</Link></div>
        {maintenance.length?maintenance.map(m=><div className="py-3 border-t border-line wrap-anywhere" key={m.id}>
          <strong>{m.device.code}</strong> · {m.title}
          <small>{date(m.createdAt)} · {maintenanceStatuses[m.status]}</small>
        </div>):<p>Sem manutenções abertas neste carrinho.</p>}
      </section>
    </div>
  </div>
}

