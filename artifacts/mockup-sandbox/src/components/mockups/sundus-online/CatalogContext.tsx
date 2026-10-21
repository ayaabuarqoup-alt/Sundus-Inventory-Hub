import { createContext, useContext } from "react";
import { ownerData } from "./ownerLogic";
export const CatalogContext=createContext(ownerData({baseline:[],records:[],activities:[]}));
export function useCatalog(){const data=useContext(CatalogContext);return {...data,stores:data.stores.map(s=>s.name)};}
