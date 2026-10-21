import { createContext, useContext } from "react";
import { ownerData } from "./ownerLogic";
export const CatalogContext=createContext(ownerData({baseline:[],records:[],activities:[],owner:{products:[],stores:[],categories:[],movements:[],tokens:[],duration:6,notifications:false}}));
export function useCatalog(){const data=useContext(CatalogContext);return {...data,stores:data.stores.map(s=>s.name)};}
