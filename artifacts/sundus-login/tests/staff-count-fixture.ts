import {seed} from "../src/workspace/workflow";
import type {OwnerProps} from "../src/workspace/OwnerUI";
export function countFixture():OwnerProps{
  const state=seed(1750000000000);
  state.records=[];state.activities=[];
  state.members=[{id:"staff-fixture",name:"Fixture employee",role:"store_staff",store:0,status:"active",team:"",method:"email",email:"",phone:"",notes:"",added:1,addedBy:""}];
  state.owner={products:[
    {id:0,sku:"REAL-A",name:["Actual table","طاولة فعلية"],category:["Furniture","أثاث"],price:10,active:true},
    {id:1,sku:"REAL-B",name:["Actual lamp","مصباح فعلي"],category:["Lighting","إضاءة"],price:20,active:true},
    {id:2,sku:"INACTIVE",name:["Inactive","غير فعال"],category:["Lighting","إضاءة"],price:20,active:false},
  ],stores:[{id:0,name:["Actual branch","الفرع الفعلي"],active:true,address:""}],categories:[],movements:[],duration:6,notifications:true,tokens:[]};
  state.baseline=[{product:0,store:0,available:7,reserved:0,updated:1},{product:1,store:0,available:2,reserved:0,updated:1},{product:2,store:0,available:4,reserved:0,updated:1}];
  return {state,actor:"staff-fixture",scope:0,ar:false,t:(en)=>en,now:1750000000000,offline:false,run:async()=>({})} as OwnerProps;
}
