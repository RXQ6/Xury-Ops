import { Input } from '../design/ui/input';
import { Pagination } from '../design/ui/pagination';
import { Picker } from '../design/ui/select';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Plus } from 'lucide-react';
import { useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { ApiError, getJson, requestJson, type Shop } from '../api/client';
import { platformTenantPath, type PlatformPage, type PlatformShop, type ShopInput, type Tenant, type TenantMember } from '../api/platform-shops';
import { PageHeading, PageState, panelClass, Status } from '../design/module-ui';
import { Button } from '../design/ui/button';

export function PlatformShops({creating, authorizedShops}:{creating?:boolean;authorizedShops:Shop[]}) {
  const [params,setParams]=useSearchParams();
  const location=useLocation();
  const [name,setName]=useState('');
  const [code,setCode]=useState('');
  const tenants=useQuery({queryKey:['platform','tenants'],queryFn:({signal})=>getJson<Tenant[]>('/api/v1/platform/tenants',signal)});
  if (tenants.isPending) return <PageState kind="loading" message="正在读取管理租户…"/>;
  if (tenants.isError) return <PageState kind="error" message={tenants.error.message} retry={()=>void tenants.refetch()}/>;
  if (!tenants.data.length) return <PageState kind="empty" message="当前账号没有可管理的租户。"/>;
  const tenantId=params.get('tenantId') ?? (tenants.data.length===1?tenants.data[0].id:'');
  const tenant=tenants.data.find(item=>item.id===tenantId);
  const success=(location.state as {name?:string}|null)?.name;
  return <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
    <PageHeading title={creating?'新增店铺':'平台店铺管理'} description="管理已有租户下的店铺开通与首任管理员。">
      <Button asChild><Link to={creating?'/platform/shops'+(tenant?'?tenantId='+tenant.id:''):'/shops'}><ArrowLeft size={14} aria-hidden/>返回{creating?'店铺管理':'店铺选择'}</Link></Button>
      {!creating&&<Button asChild variant="primary"><Link to={'/platform/shops/new'+(tenant?'?tenantId='+tenant.id:'')}><Plus size={15} aria-hidden/>新增店铺</Link></Button>}
    </PageHeading>
    {success&&<p role="status" className="mb-4 text-sm text-positive">「{success}」已创建并分配首任管理员。</p>}
    {!creating && (
      <div className="crystal-summary-strip mb-5">
        <div className="crystal-summary-card gap-1.5 px-4 py-3.5">
          <span className="crystal-summary-label">
            <i className="crystal-summary-dot" aria-hidden />
            顾言 · 平台管理员专席
          </span>
          <strong className="crystal-summary-value">{tenants.data.length} 个商业租户</strong>
          <span className="crystal-summary-note">跨租户门店开通与首任管理员委派</span>
        </div>
        <div className="crystal-summary-card gap-1.5 px-4 py-3.5" data-tone="positive">
          <span className="crystal-summary-label">
            <i className="crystal-summary-dot" aria-hidden />
            当前选中租户
          </span>
          <strong className="crystal-summary-value">{tenant ? tenant.name : '待选择租户'}</strong>
          <span className="crystal-summary-note">统一结算基准 Asia/Shanghai · CNY</span>
        </div>
        <div className="crystal-summary-card gap-1.5 px-4 py-3.5" data-tone="warning">
          <span className="crystal-summary-label">
            <i className="crystal-summary-dot" aria-hidden />
            权责分离边界
          </span>
          <strong className="crystal-summary-value">单店账本隔离</strong>
          <span className="crystal-summary-note">平台级仅管控组织与店铺生命周期，不接触单店交易隐私</span>
        </div>
      </div>
    )}
    <div className="mb-4 grid max-w-sm gap-1.5 text-sm font-medium">所属租户
      <Picker label="所属租户" value={tenant?.id??''} onChange={value=>setParams(value?{tenantId:value}:{})}
        options={[{value:'',label:'请选择租户'},...tenants.data.map(item=>({value:item.id,label:item.name}))]}/>
    </div>
    {tenant ? creating?<CreateShop key={tenant.id} tenantId={tenant.id} name={name} code={code} setName={setName} setCode={setCode}/>:<PlatformList key={tenant.id} tenantId={tenant.id} authorizedShops={authorizedShops}/> :
      <PageState kind="empty" message={tenantId?'该租户不可管理，请重新选择。':'请选择所属租户。'}/>}
  </main>;
}

function PlatformList({tenantId,authorizedShops}:{tenantId:string;authorizedShops:Shop[]}) {
  const [q,setQ]=useState('');
  const [page,setPage]=useState(1);
  const query=useQuery({queryKey:['platform','shops',tenantId,q,page],queryFn:({signal})=>getJson<PlatformPage<PlatformShop>>(platformTenantPath(tenantId)+'/shops?'+new URLSearchParams({q,page:String(page),pageSize:'8'}),signal)});
  return <section className={panelClass+' overflow-hidden'}>
    <div className="crystal-toolbar"><Input aria-label="搜索平台店铺" className="w-64 max-w-full rounded-full" placeholder="搜索店铺名称或编码" value={q} onChange={event=>{setQ(event.target.value);setPage(1);}}/></div>
    {query.isPending&&<PageState kind="loading" message="正在读取店铺…"/>}
    {query.isError&&<PageState kind="error" message={query.error.message} retry={()=>void query.refetch()}/>}
    {query.data?.items.length===0&&<PageState kind="empty" message="当前没有匹配的店铺。"/>}
    {!!query.data?.items.length&&<div className="overflow-x-auto"><table className="crystal-table">
      <thead><tr>{['店铺','编码','首任管理员','状态','操作'].map(label=><th scope="col" key={label}>{label}</th>)}</tr></thead>
      <tbody>{query.data.items.map(shop=><tr key={shop.id}>
        <td className="font-medium">{shop.name}</td><td><span className="crystal-code">{shop.code}</span></td><td>{shop.initialAdminName}</td>
        <td><Status value="启用"/></td><td>{authorizedShops.some(item=>item.id===shop.id)?<Link className="font-medium text-emphasis hover:underline" to={'/shops/'+shop.id+'/overview'}>进入店铺</Link>:<span className="text-muted-foreground">—</span>}</td>
      </tr>)}</tbody>
    </table></div>}
    {query.data&&<Pagination total={query.data.total} page={page} pageSize={query.data.pageSize} onChange={setPage}/>}
  </section>;
}

function CreateShop({tenantId,name,code,setName,setCode}:{tenantId:string;name:string;code:string;setName:(value:string)=>void;setCode:(value:string)=>void}) {
  const [member,setMember]=useState('');
  const [search,setSearch]=useState('');
  const [selectedMember,setSelectedMember]=useState<TenantMember>();
  const request=useRef<{fingerprint:string;key:string}|undefined>(undefined);
  const submitLock=useRef(false);
  const codeInput=useRef<HTMLInputElement>(null);
  const memberInput=useRef<HTMLButtonElement>(null);
  const navigate=useNavigate();
  const client=useQueryClient();
  const path=platformTenantPath(tenantId);
  const members=useQuery({queryKey:['platform','members',tenantId,search],queryFn:({signal})=>getJson<PlatformPage<TenantMember>>(path+'/members?'+new URLSearchParams({status:'active',q:search,pageSize:'50'}),signal)});
  const candidates=members.data?.items ?? [];
  const options=selectedMember&&!candidates.some(item=>item.userId===member)?[selectedMember,...candidates]:candidates;
  const mutation=useMutation({
    mutationFn:(payload:ShopInput)=>{
      const fingerprint=JSON.stringify(payload);
      if(request.current?.fingerprint!==fingerprint) request.current={fingerprint,key:crypto.randomUUID()};
      return requestJson<PlatformShop>(path+'/shops',{method:'POST',body:JSON.stringify(payload),headers:{'Idempotency-Key':request.current.key}});
    },
    onSuccess:async shop=>{
      await Promise.all([client.invalidateQueries({queryKey:['platform','shops',tenantId]}),client.invalidateQueries({queryKey:['shops']})]);
      navigate('/platform/shops?tenantId='+tenantId,{replace:true,state:{name:shop.name}});
    },
    onSettled:()=>{submitLock.current=false;},
    onError:error=>{
      if ('code' in error && (error.code==='SHOP_CODE_EXISTS'||error.code==='INVALID_SHOP_CODE')) codeInput.current?.focus();
      if ('code' in error && error.code==='IDEMPOTENCY_KEY_REUSED') request.current=undefined;
      if ('code' in error && error.code==='INITIAL_ADMIN_INVALID') {setMember('');setSelectedMember(undefined);void members.refetch();memberInput.current?.focus();}
    },
  });
  const errorCode=mutation.error && 'code' in mutation.error?mutation.error.code:undefined;
  const codeError=errorCode==='SHOP_CODE_EXISTS'||errorCode==='INVALID_SHOP_CODE';
  return <form className={panelClass+' grid max-w-xl gap-4 p-4 sm:p-5'} onSubmit={event=>{
    event.preventDefault();
    if(submitLock.current || !member) return;
    submitLock.current=true;
    mutation.mutate({name:name.trim(),code:code.trim().toLowerCase(),initialAdminUserId:member});
  }}>
    <label className="grid gap-1.5 text-sm">店铺名称<Input minLength={2} maxLength={50} required value={name} onChange={event=>setName(event.target.value)}/></label>
    <label className="grid gap-1.5 text-sm">店铺编码
      <Input ref={codeInput} minLength={3} maxLength={32} required value={code} onChange={event=>setCode(event.target.value)} aria-describedby={codeError?'shop-code-error':'shop-code-help'} aria-invalid={codeError}/>
      <span id="shop-code-help" className="text-xs text-muted-foreground">同一租户内唯一，接受字母、数字和连字符。</span>
      {codeError&&<span id="shop-code-error" role="alert" className="text-xs text-negative">{mutation.error?.message}</span>}
    </label>
    <label className="grid gap-1.5 text-sm">搜索租户成员<Input type="search" value={search} onChange={event=>setSearch(event.target.value)}/></label>
    <div className="grid gap-1.5 text-sm">首任店铺管理员
      <Picker label="首任店铺管理员" ref={memberInput} required value={member}
        placeholder={members.isPending?'正在加载…':'请选择成员'}
        disabled={members.isPending} options={options.map(item=>({value:item.userId,label:item.displayName}))}
        onChange={value=>{setMember(value);setSelectedMember(options.find(item=>item.userId===value));}}/>
    </div>
    {members.isError&&<div role="alert" className="text-sm text-negative">{members.error.message} <Button type="button" onClick={()=>void members.refetch()}>重试</Button></div>}
    {members.data?.items.length===0&&<p role="status" className="text-xs text-muted-foreground">没有匹配的有效租户成员。</p>}
    <p className="text-xs text-muted-foreground">时区 Asia/Shanghai · 币种 CNY</p>
    {mutation.isError&&!codeError&&<p role="alert" className="text-sm text-negative">{mutation.error.message}</p>}
    <div><Button type="submit" variant="primary" disabled={mutation.isPending||!member||(mutation.error instanceof ApiError&&mutation.error.status===403)}>{mutation.isPending?'正在创建…':'创建店铺'}</Button></div>
  </form>;
}
