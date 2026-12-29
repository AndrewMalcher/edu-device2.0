import { z } from "zod";
import type { ControlMode, DeviceStatus } from "@prisma/client";

export const modes:Record<ControlMode,string> = {
  INDIVIDUAL:"Individual",
  GROUPED:"Agrupado",
  SPACE:"Espaço físico",
};

export const cartStatuses:Record<DeviceStatus,string> = {
  AVAILABLE:"Disponível",
  ACTIVE:"Em utilização",
  MAINTENANCE:"Em manutenção",
  BLOCKED:"Indisponível",
  LOST:"Extraviado",
  RETIRED:"Desativado",
};

export const typeIcons = {
  Monitor:"Monitor", Laptop:"Portátil", Tablet:"Tela tátil", Projector:"Projeção",
  Mic:"Áudio", Video:"Vídeo", Box:"Caixa", Building2:"Prédio", LayoutGrid:"Grade",
};

export const targets = {
  tipos:"ResourceType",
  blocos:"Building",
  salas:"Room",
  espacos:"ReservableSpace",
  carrinhos:"DeviceCart",
};
export type Category = keyof typeof targets;
const category=z.enum(["tipos","blocos","salas","espacos","carrinhos"]);
export const catalogId=z.string().trim().min(1).max(100);
const name=z.string().trim().min(1).max(120);
const code=z.string().trim().min(1).max(64).toUpperCase();
const description=z.string().trim().max(1200).optional().transform(v=>v||null);
const number=z.string().regex(/^\d{1,7}$/).transform(Number).pipe(z.number().int().positive());
const typeId=catalogId;
const roomId=catalogId;
export const catalogInput=z.discriminatedUnion("category",[
  z.object({category:z.literal("tipos"),data:z.object({name,description,
    icon:z.enum(Object.keys(typeIcons) as [keyof typeof typeIcons,...(keyof typeof typeIcons)[]]),
    color:z.string().regex(/^#[a-fA-F0-9]{6}$/),
    mode:z.enum(["INDIVIDUAL","GROUPED","SPACE"]),
    reservable:z.literal("on").optional().transform(Boolean)})}),
  z.object({category:z.literal("blocos"),data:z.object({name,code,description})}),
  z.object({category:z.literal("salas"),data:z.object({name,code,description,kind:name,
    capacity:number,buildingId:catalogId,floor:z.string().trim().max(64).optional().transform(v=>v||null)})}),
  z.object({category:z.literal("espacos"),data:z.object({roomId,typeId})}),
  z.object({category:z.literal("carrinhos"),data:z.object({name,code,description,notes:description,
    roomId:z.union([roomId,z.literal("")]).transform(v=>v||null),typeId,capacity:number,
    status:z.enum(["AVAILABLE","ACTIVE","BLOCKED","MAINTENANCE","LOST","RETIRED"])})}),
]);

export const catalogFilters=z.object({
  q:z.string().trim().max(120).catch(""),
  mode:z.enum(["INDIVIDUAL","GROUPED","SPACE",""]).catch(""),
  status:z.enum(["ativo","inativo","AVAILABLE","ACTIVE","BLOCKED","MAINTENANCE","LOST","RETIRED",""]).catch(""),
  reservable:z.enum(["sim","nao",""]).catch(""),
  typeId:catalogId.catch(""),
  buildingId:catalogId.catch(""),
  p:z.coerce.number().int().min(1).max(100000).catch(1),
  sort:z.enum(["asc","desc","recent"]).catch("asc"),
  view:z.enum(["cards","table"]).catch("cards"),
});
export type CatalogFilters=z.infer<typeof catalogFilters>;
export const bulkSelection=z.object({
  category,
  ids:z.array(catalogId).min(1).max(24).transform(ids=>[...new Set(ids)]),
  action:z.enum(["activate","deactivate"]),
});
export const pageSize = 12;
export const reason = z.string().trim().min(3).max(400);
export function percentage(amount:number,total:number){return total>0?Math.round(amount*100/total):0}

