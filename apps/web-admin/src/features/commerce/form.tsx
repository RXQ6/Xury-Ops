import { Textarea } from '../../design/ui/textarea';
import { Input } from '../../design/ui/input';
import { DatePicker } from '../../design/ui/date-picker';
import { Lookup } from '../../design/ui/combobox';
import { Picker, choices } from '../../design/ui/select';
import {useMutation, useQuery, useQueryClient} from '@tanstack/react-query';
import {ArrowLeft} from 'lucide-react';
import {type FormEvent, type ReactNode, useState} from 'react';
import {Link, useNavigate, useParams, useSearchParams} from 'react-router-dom';
import {getJson, requestJson} from '../../api/client';
import {canWrite, type BusinessRecord, type Value} from '../../api/commerce';
import {Button} from '../../design/ui/button';
import {PageHeading, PageState, panelClass} from '../../design/module-ui';
import {modules, type Field} from '../business-config';
import {moduleMeta} from './list';

import {allRecords} from '../../api/pages';
import {apiPath, pagePath, itemPath, businessQuery, refreshShop, type Props} from './records';
export function FieldControl({ shopId, definition, defaultValue }: {shopId:string; definition:Field; defaultValue?:Value}) {
  const { key,label,lookup,options,type,optional } = definition;
  const query = useQuery({ queryKey:['business',shopId,lookup,'options'],enabled:!!lookup,
    queryFn:({signal})=>allRecords(shopId,lookup!,signal) });
  const control = {name:key,required:!optional,defaultValue:defaultValue ?? ''};
  let element:ReactNode;
  const picker = {name:key,label,required:!optional,defaultValue:String(defaultValue??'')};
  if(type==='date') return <DatePicker {...picker}/>;
  if(lookup || options) return <div className="grid min-w-0 gap-1.5 text-[13px]">
    <span className="font-medium">{label}</span>
    {lookup ? <>
      <Lookup {...picker} disabled={query.isPending||query.isError}
        placeholder={query.isPending?'正在加载…':query.isError?'选项加载失败':'请选择'+label}
        options={(query.data??[]).map(item=>({value:item.id,label:item.name+' · '+item.id}))}/>
      {query.isError&&<Button type="button" onClick={()=>void query.refetch()}>重新加载{label}</Button>}
    </> : <Picker {...picker} options={[...(optional?[{value:'',label:'不选择'}]:[]),...choices(options??[])]}/>}
  </div>;
  if (type === 'textarea') element = <Textarea {...control} rows={4}/>;
  else element = <Input {...control} type={type ?? 'text'} min={type==='number'?0:undefined} step={type==='number'?'any':undefined} maxLength={type===undefined?120:undefined}/>;
  return <label className="grid min-w-0 gap-1.5 text-[13px]"><span className="font-medium">{label}</span>{element}</label>;
}

export function readForm(event:FormEvent<HTMLFormElement>) {
  event.preventDefault();
  return Object.fromEntries(Array.from(new FormData(event.currentTarget),([key,value])=>[key,String(value)]));
}

export function BusinessForm({ resource,shopId,profile,editing = false }: Props & { editing?:boolean }) {
  const { id } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const config = modules[resource];
  const base = pagePath(shopId,resource);
  const [csv,setCsv] = useState('skuId,onHand\nCF-006,35');
  const [preview,setPreview] = useState(false);
  const [fileError,setFileError] = useState('');
  const query = useQuery({queryKey:[...businessQuery(shopId,resource),id],enabled:editing && !!id && canWrite(profile.role,resource),
    queryFn:({signal})=>getJson<BusinessRecord>(apiPath(shopId,resource)+'/'+id,signal)});
  const mutation = useMutation({
    mutationFn:(values:Record<string,Value>)=>requestJson<BusinessRecord>(apiPath(shopId,resource)+(editing?'/'+id:''),{method:editing?'PATCH':'POST',body:JSON.stringify(values)}),
    onSuccess: async record => {
      await refreshShop(queryClient,shopId);
      navigate(itemPath(shopId,resource,record.id), { replace:true,state:{success:editing?'记录已更新。':'记录已创建。'} });
    },
  });
  if (!canWrite(profile.role,resource)) return <PageState kind="error" message="当前角色无权修改该业务。"/>;
  if (editing && query.isPending) return <PageState kind="loading" message="正在加载表单…"/>;
  if (editing && query.isError) return <PageState kind="error" message={query.error.message} retry={()=>void query.refetch()}/>;
  const fields = config.fields ?? [];
  return <>
    <PageHeading title={(editing?'编辑':'新建')+config.singular} icon={moduleMeta[resource]?.icon} description={moduleMeta[resource]?.subtitle}><Button asChild><Link to={editing?itemPath(shopId,resource,id!):base}><ArrowLeft size={14}/>返回</Link></Button></PageHeading>
    <form className={panelClass+' max-w-3xl overflow-hidden'} onSubmit={event=>{const values=readForm(event); mutation.mutate(values);}}>
      <div className="crystal-card-title">{editing?'编辑信息':'填写基本信息'}</div>
      <div className="space-y-5 p-5 sm:p-6">
      {resource==='imports' ? <div className="space-y-3">
        <label className="grid gap-1 text-sm">上传库存 CSV<Input type="file" accept=".csv,text/csv" onChange={async event=>{
          const file=event.target.files?.[0];
          if(!file)return;
          setPreview(false);
          if(file.size>65536){setFileError('CSV 文件不得超过 64 KB。'); return;}
          try {setCsv((await file.text()).replace(/^\uFEFF/,''));setFileError('');}
          catch {setFileError('无法读取文件。');}
        }}/></label>
        {fileError&&<p role="alert" className="text-sm text-negative">{fileError}</p>}
        <label className="grid gap-2 text-sm">库存 CSV<span className="text-xs text-muted-foreground">表头 skuId,onHand。支持 1–200 行，现货不能低于预占。</span><Textarea name="csv" className="font-mono" rows={6} value={csv} onChange={event=>{setCsv(event.target.value);setPreview(false);}} required/></label>
        <Button type="button" onClick={()=>setPreview(true)}>预览</Button>
        {preview && <pre className="max-h-44 overflow-auto rounded-md bg-muted p-3 text-xs">{csv.trim()}</pre>}
      </div> : <div className="grid gap-4 sm:grid-cols-2">
        {fields.map(definition=><FieldControl key={definition.key} shopId={shopId} definition={definition} defaultValue={query.data?.[definition.key] ?? params.get(definition.key) ?? undefined}/>)}
      </div>}
      {mutation.isError && <p role="alert" className="text-sm text-negative">{mutation.error.message}</p>}
      <Button variant="accent" type="submit" disabled={mutation.isPending || (resource==='imports'&&!preview)}>{mutation.isPending?'正在提交…':resource==='imports'?'确认导入':'保存'}</Button>
      </div>
    </form>
  </>;
}
