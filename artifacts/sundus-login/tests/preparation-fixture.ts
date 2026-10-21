import type { PreparationOrder } from "@workspace/api-client-react";
export function preparationFixture():PreparationOrder{
  return {
    id:"fixture-order",storeId:42,storeIndex:0,branch:["Fixture branch","فرع الاختبار"],version:"v1",invalidated:false,terminal:false,
    prepStatus:"Preparing",orderStatus:"Preparing",created:"2026-10-21T09:00:00Z",
    customer:{name:"Fixture customer",contact:"+970599000111",city:"Fixture city",address:null,instructions:null,handle:null,message:null,source:"Recorded fixture source"},
    lines:[2,1,4].map((quantity,index)=>({id:`line-${index}`,productId:index+1,name:[`Fixture product ${index+1}`,`صنف ${index+1}`],code:`ITEM-${index+1}`,
      quantity,unitCents:1235,lineCents:quantity*1235,instructions:index===0?"Keep upright":null,status:"Pending",note:"",shortage:false,orderStatus:"Preparing"})),
    productCount:3,units:7,preparedLines:0,subtotalCents:8645,discountsCents:null,deliveryCents:null,finalTotalCents:null,
    shortage:false,approvalMissing:false,history:[],
  };
}
