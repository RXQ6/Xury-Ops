import {type QueryClient} from '@tanstack/react-query';
import {roleNames,type Resource,type Session,type Value} from '../../api/commerce';
import {modules} from '../business-config';
export type Scope = { shopId:string; profile:Session };
export type Props = Scope & { resource:Resource };
export const apiPath = (shopId:string,resource:Resource) => '/api/v1/shops/'+encodeURIComponent(shopId)+'/'+resource;
export const pagePath = (shopId:string,resource:Resource) => '/shops/'+shopId+'/'+modules[resource].path;
export const itemPath = (shopId:string,resource:Resource,id:Value) => pagePath(shopId,resource)+'/'+encodeURIComponent(String(id));
export const businessQuery = (shopId:string,resource:Resource) => ['business',shopId,resource];
export const roleLabel = (value:Value) => roleNames[value as Session['role']] ?? String(value);


export async function refreshShop(client:QueryClient,shopId:string) {
  await Promise.all(['business','sales','agent-objects'].map(group=>
    client.invalidateQueries({queryKey:[group,shopId]})
  ));
}
