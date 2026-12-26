import { Picker } from '../design/ui/select';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ChevronRight } from 'lucide-react';
import { lazy, Suspense, useState } from 'react';
import { Link, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { getJson, requestJson, type Shop } from '../api/client';
import { roleNames, type Session } from '../api/commerce';
import { Brand } from '../design/brand';
import { Button } from '../design/ui/button';
import { PageHeading, PageState, panelClass } from '../design/module-ui';
import { Missing } from './missing';
import { Workspace } from './workspace';

const PlatformShops = lazy(() => import('../features/platform-shops').then(m=>({default:m.PlatformShops})));

export function App(){
  return <Suspense fallback={<PageState kind="loading" message="正在进入工作区…"/>}><SessionRouter/></Suspense>;
}
function SessionRouter() {
  const client = useQueryClient();
  const session = useQuery({queryKey:['session'],queryFn:({signal})=>getJson<Session|null>('/api/v1/auth/session',signal)});
  const shops = useQuery({ queryKey: ['shops',session.data?.role], enabled:!!session.data, queryFn: ({ signal }) => getJson<Shop[]>('/api/v1/shops', signal) });
  const signOut=useMutation({mutationFn:()=>requestJson('/api/v1/auth/logout',{method:'POST'}),onSuccess:async()=>{
    await client.cancelQueries();
    client.setQueryData(['session'],null);
    client.removeQueries({predicate:query=>query.queryKey[0]!=='session'});
  }});
  if (session.isPending) return <PageState kind="loading" message="正在读取演示会话…"/>;
  if (session.isError) return <PageState kind="error" message={session.error.message} retry={()=>void session.refetch()}/>;
  if (!session.data) return <Routes><Route path="/login" element={<Login/>}/><Route path="*" element={<Navigate to="/login" replace/>}/></Routes>;
  if (shops.isPending) return <main className="p-8" role="status">正在加载店铺…</main>;
  if (shops.isError) return <main className="p-8"><p role="alert">无法加载店铺。</p><Button onClick={() => void shops.refetch()}>重试</Button></main>;
  const platform=session.data.role==='platform';
  const entry = shops.data.length?'/shops/'+shops.data[0].id+'/overview':platform?'/platform/shops':'/shops';
  return (
    <Routes>
      <Route path="/" element={<Navigate to={entry} replace />} />
      <Route path="/login" element={<Login backTo={entry} />} />
      <Route path="/shops" element={<ShopPicker shops={shops.data} platform={platform}/>}/>
      <Route path="/platform/shops" element={platform?<PlatformShops authorizedShops={shops.data}/>:<PageState kind="error" message="当前账号无权管理平台店铺。"/>}/>
      <Route path="/platform/shops/new" element={platform?<PlatformShops key="new-shop" creating authorizedShops={shops.data}/>:<PageState kind="error" message="当前账号无权管理平台店铺。"/>}/>
      <Route path="/shops/:shopId/*" element={<Workspace shops={shops.data} entry={entry} profile={session.data} signOut={()=>signOut.mutate()} />} />
      <Route path="*" element={<Missing entry={entry} title="找不到该页面" />} />
    </Routes>
  );
}

function Login({ backTo }: { backTo?: string }) {
  const client=useQueryClient();
  const navigate=useNavigate();
  const location=useLocation();
  const rawFrom=(location.state as {from?:string}|null)?.from;
  const from=typeof rawFrom==='string'&&rawFrom.startsWith('/')&&!rawFrom.startsWith('//')&&rawFrom!=='/login'?rawFrom:undefined;
  const returnPath=backTo ? (from ?? backTo) : undefined;
  const [role,setRole]=useState<Session['role']>('admin');
  const mutation=useMutation({mutationFn:()=>requestJson<Session>('/api/v1/auth/login',{method:'POST',body:JSON.stringify({role})}),onSuccess:async profile=>{
    await client.cancelQueries();
    client.setQueryData(['session'],profile);
    client.removeQueries({predicate:query=>query.queryKey[0]!=='session'&&!(query.queryKey[0]==='shops'&&query.queryKey[1]===profile.role)});
    navigate('/shops',{replace:true});
  }});
  return <main className="mx-auto max-w-md px-4 py-14">
    <div className="flex items-center justify-between gap-3">
      <Brand/>
      {returnPath&&<Button asChild variant="outline" className="min-h-8 h-8 px-2.5 text-xs">
        <Link to={returnPath}><ArrowLeft size={14} aria-hidden/>返回上一界面</Link>
      </Button>}
    </div>
    <div className="h-8"/><PageHeading title="选择演示身份" description="使用演示身份体验对应岗位的菜单与操作权限。"/>
    <form className={panelClass+' grid gap-4 p-5'} onSubmit={event=>{event.preventDefault();mutation.mutate();}}>
      <div className="grid gap-2 text-sm"><span>演示角色</span>
        <Picker label="演示角色" variant="role" value={role} disabled={mutation.isPending}
          onChange={next=>setRole(next as Session['role'])}
          options={Object.entries(roleNames).map(([value,label])=>({value,label}))}/>
      </div>
      {mutation.isError&&<p role="alert" className="text-negative text-sm">{mutation.error.message}</p>}
      <Button type="submit" variant="primary" disabled={mutation.isPending}>进入演示工作区</Button>
    </form>
  </main>;
}

function ShopPicker({shops,platform}:{shops:Shop[];platform:boolean}) {
  return <main className="mx-auto max-w-xl px-4 py-14">
    <Brand/><div className="h-8"/><PageHeading title="选择店铺"><Button asChild><Link to="/login">切换角色</Link></Button>{platform&&<Button asChild variant="primary"><Link to="/platform/shops">平台店铺管理</Link></Button>}</PageHeading>
    {!shops.length&&<PageState kind="empty" message={platform?"平台管理员负责开通店铺。进入平台店铺管理，或切换为店铺成员查看经营数据。":"当前账号没有可进入的经营店铺。"}/>}
    <div className={panelClass+' divide-y divide-border'}>{shops.map(shop=><Link key={shop.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm hover:bg-muted" to={'/shops/'+shop.id+'/overview'}>{shop.name}<ChevronRight size={15}/></Link>)}</div>
  </main>;
}
