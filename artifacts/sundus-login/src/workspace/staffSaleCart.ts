import type { StaffProduct, StaffSaleInput } from "@workspace/api-client-react";
export function reviewSale(catalog:StaffProduct[],cart:Record<number,number>,requestId:string):StaffSaleInput {
  const lines=Object.entries(cart).filter(([,quantity])=>quantity>0).map(([id,quantity])=>{
    const product=catalog.find(p=>p.productId===Number(id));
    if(!Number.isInteger(quantity)||quantity>10000||!product?.active||quantity>product.available)throw new Error("STOCK");
    return {productId:product.productId,quantity,expectedUnitCents:product.unitCents};
  });
  if(!lines.length)throw new Error("EMPTY");
  return {requestId,lines};
}
export const saleTotal=(draft:StaffSaleInput)=>draft.lines.reduce((sum,line)=>sum+line.quantity*line.expectedUnitCents,0);
export const definitiveSaleFailure=(status:number|undefined)=>status!==undefined&&status>=400&&status<500&&![408,429].includes(status);
