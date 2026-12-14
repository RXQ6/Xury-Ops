import { useRef } from 'react';
import { Link } from 'react-router-dom';
import { Coffee, CupSoda, Eye, Leaf, Package, X } from 'lucide-react';
import { money, type BusinessRecord } from '../../api/commerce';
import { Button } from '../../design/ui/button';
import { Status } from '../../design/module-ui';

export function ProductIcon({name}:{name:string}) {
  const [Icon,color]=/茶|乌龙/.test(name)?[Leaf,'text-positive bg-positive/10']
    :/咖啡|拿铁/.test(name)?[Coffee,'text-amber-800 bg-amber-500/10 dark:text-amber-300']
    :/杯|壶/.test(name)?[CupSoda,'text-emphasis bg-accent']:[Package,'text-muted-foreground bg-muted'];
  return <span className={'mr-3 inline-grid size-8 place-items-center rounded-md align-middle '+color}><Icon size={17} aria-hidden/></span>;
}

export function ProductPreview({record,href,from}:{record:BusinessRecord;href:string;from:string}) {
  const dialog=useRef<HTMLDialogElement>(null);
  return <>
    <Button aria-label={'预览 '+record.name} variant="ghost" className="px-2" onClick={()=>dialog.current?.showModal()}><Eye size={16}/></Button>
    <dialog ref={dialog} aria-label="商品预览" className="m-auto w-96 max-w-[92vw] whitespace-normal rounded-xl bg-card p-5 text-left text-foreground shadow-xl">
      <div className="flex items-center justify-between gap-3">
        <h2 className="break-all text-base font-semibold"><ProductIcon name={String(record.name)}/>{record.name}</h2>
        <Button variant="ghost" aria-label="关闭预览" onClick={()=>dialog.current?.close()}><X size={16}/></Button>
      </div>
      <p className="my-4 break-words text-muted-foreground">{record.description||'暂无商品说明'}</p>
      <p>{record.categoryName}　{money(record.price)}　<Status value={String(record.status)}/></p>
      <Button className="mt-5 w-full" asChild><Link to={href} state={{from}}>查看商品详情</Link></Button>
    </dialog>
  </>;
}
