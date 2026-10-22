export type TransferAction = "create"|"approve"|"reject"|"cancel"|"dispatch"|"receive"|"returnDispatch"|"returnReceive";
export interface TransferCommand {
  requestId:string; action:TransferAction; transferId?:string; version?:number;
  transferType?:"permanent"|"loan"; sourceId?:number; destinationId?:number;
  reason?:string; returnDate?:string; lines?:{productId:number;quantity:number}[];
}
export interface BranchTransfer {
  id:string; type:"permanent"|"loan"; sourceId:number; destinationId:number;
  sourceName:string; destinationName:string; reason:string; returnDate:string|null;
  status:string; version:number; createdAt:string; overdue:boolean;
  lines:{productId:number;name:string;sku:string;quantity:number;dispatched:number;received:number;returnDispatched:number;returned:number}[];
  events:{action:string;actor:string;at:string;note:string;lines:{productId:number;quantity:number}[]}[];
}
export interface ManagerSale {
  id:string;reference:string;channel:"walkin"|"online";productId:number;name:string;category:string;
  quantity:number;revenueCents:number|null;date:string;at:string;
}
export interface ManagerSummary {
  knownGrossCents:number;unknownRevenueLines:number;units:number;transactions:number;
  grossCents:number|null;discountsCents:null;returnsCents:null;netCents:null;cogsCents:null;
  grossProfitCents:null;grossMargin:null;expensesCents:null;netProfitCents:null;
}
export interface ManagerDashboard {
  branch:{id:number;name:string};timezone:string;from:string;to:string;previousFrom:string;previousTo:string;
  canApprove:boolean;actorStoreId:number|null;
  products:{id:number;sku:string;name:string;category:string;active:boolean;onHand:number;reserved:number;available:number;updated:string}[];
  stores:{id:number;name:string}[];availability:{storeId:number;productId:number;available:number}[];
  sales:ManagerSale[];summary:ManagerSummary;previousSummary:ManagerSummary;
  daily:{day:string;knownGrossCents:number;unknownRevenueLines:number;units:number}[];
  performance:{productId:number;name:string;category:string;units:number;knownRevenueCents:number;unknownRevenueLines:number;previousUnits:number;previousRevenueCents:number}[];
  orders:{id:string;status:string;units:number;createdAt:string}[];
  transfers:BranchTransfer[];limitations:string[];
}
