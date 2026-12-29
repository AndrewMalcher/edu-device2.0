import Link from 'next/link'
import {notFound} from 'next/navigation'
import type {Context} from '@/application/access'
import {permits} from '@/domain/access'
import {Stock} from './stock'
import {Transfers} from './transfers'
import {Upkeep} from './upkeep'
import {Catalog} from './catalog'
import {Devices} from './devices'
import {History} from './device-history'
export const inventoryPages={inventario:'Inventário',equipamentos:'Equipamentos',carrinhos:'Carrinhos',tipos:'Tipos de recursos',salas:'Salas e blocos',espacos:'Espaços reserváveis',manutencoes:'Manutenções',movimentacoes:'Movimentações',ocorrencias:'Ocorrências',importacao:'Importar e exportar'}
export async function Inventory({ctx,page,query}:{ctx:Context,page:string,query:Record<string,string>}){
 if(!ctx.memberId||!permits(ctx,page))notFound()
 const active=page as keyof typeof inventoryPages
 const links=Object.entries(inventoryPages).filter(([id])=>permits(ctx,id))
 return <div className="inventory">
 <div className="heading"><div><h1>{ctx.role==='TEACHER'?'Recursos da instituição':inventoryPages[active]}</h1><p>{ctx.organizationName} · {ctx.role==='TEACHER'?'Consulta de capacidade':'Gestão de recursos tecnológicos'}</p></div></div>
 {links.length>1&&<div className="inventory-tabs" role="navigation" aria-label="Inventário">{links.map(([id,title])=><Link key={id} href={'/?'+new URLSearchParams({org:ctx.org,page:id})} aria-current={page===id?'page':undefined}>{id==='inventario'?'Visão geral':title}</Link>)}</div>}
 {page==='inventario'?<Stock ctx={ctx} query={query}/>:page==='equipamentos'?<Devices ctx={ctx} query={query}/>:page==='manutencoes'?<Upkeep ctx={ctx} query={query}/>:page==='importacao'?<Transfers ctx={ctx} query={query}/>:['movimentacoes','ocorrencias'].includes(page)?<History ctx={ctx} query={query} page={page}/>:<Catalog ctx={ctx} query={query} page={page}/>}
 </div>
}
