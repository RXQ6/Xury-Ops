import { Hint } from '../../design/ui/tooltip';
import { Modal } from '../../design/ui/dialog';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Coffee, CupSoda, Eye, Leaf, Package, X } from 'lucide-react';
import { money, type BusinessRecord } from '../../api/commerce';
import { Button } from '../../design/ui/button';
import { Status } from '../../design/module-ui';
import { getProductMedia } from './product-media';

export function ProductFallbackIcon({ name, size = 15 }: { name: string; size?: number }) {
  const [Icon, tone] = /茶|乌龙/.test(name) ? [Leaf, 'emerald']
    : /咖啡|拿铁/.test(name) ? [Coffee, 'amber']
    : /杯|壶/.test(name) ? [CupSoda, 'indigo'] : [Package, 'slate'];
  return <span className="crystal-tile" data-tone={tone} aria-hidden><Icon size={size} aria-hidden /></span>;
}

export function ProductIcon({ name }: { name: string }) {
  const media = getProductMedia({ id: '', shopId: '', name });
  if (media.image) {
    return <span className="crystal-thumb" aria-hidden>
      <img src={media.image} alt="" loading="lazy" />
    </span>;
  }
  return <ProductFallbackIcon name={name} />;
}

export function ProductHero({ record }: { record: BusinessRecord }) {
  const name = String(record.name ?? '');
  const media = getProductMedia(record);
  return <section className="crystal-panel crystal-product-hero mb-4" aria-label="商品图与描述">
    <div className="crystal-product-stage">
      {media.image
        ? <img src={media.image} alt={name} />
        : <ProductFallbackIcon name={name} size={32} />}
    </div>
    <div className="crystal-product-copy">
      <div className="flex flex-wrap items-center gap-2">
        {record.categoryName && <span className="crystal-tag" data-tone="indigo">{String(record.categoryName)}</span>}
        {record.status && <Status value={String(record.status)} />}
      </div>
      <p className="crystal-product-tagline">{media.tagline}</p>
      <p className="crystal-product-desc">{media.description}</p>
      {media.specs.length > 0 && <dl className="crystal-product-specs">
        {media.specs.map(spec => <div key={spec.label} className="crystal-spec-tile">
          <dt>{spec.label}</dt>
          <dd>{spec.value}</dd>
        </div>)}
      </dl>}
    </div>
  </section>;
}

export function ProductPreview({ record, href, from }: { record: BusinessRecord; href: string; from: string }) {
  const [open, setOpen] = useState(false);
  const name = String(record.name ?? '');
  const media = getProductMedia(record);
  return <>
    <Hint text="快速预览"><Button aria-label={'预览 ' + name} variant="ghost" className="px-2" onClick={() => setOpen(true)}><Eye size={16} /></Button></Hint>
    {open && <Modal label="商品预览" onClose={() => setOpen(false)} className="crystal-preview-modal">
      <div className="crystal-preview-grid">
        <div className="crystal-preview-media">
          {media.image
            ? <img src={media.image} alt={name} />
            : <div className="crystal-preview-empty"><ProductFallbackIcon name={name} size={34} /></div>}
          {record.categoryName && <span className="crystal-tag crystal-preview-cat" data-tone="indigo">{String(record.categoryName)}</span>}
        </div>
        <div className="crystal-preview-body">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h2 className="break-words text-lg font-semibold tracking-tight text-foreground">{name}</h2>
              <p className="mt-1 text-xs text-muted-foreground">{media.tagline}</p>
            </div>
            <Button variant="ghost" className="min-h-8 shrink-0 px-2" aria-label="关闭预览" onClick={() => setOpen(false)}><X size={16} /></Button>
          </div>
          <div className="mt-3.5 flex flex-wrap items-center gap-2.5">
            <strong className="text-[22px] font-bold tracking-tight text-foreground tabular-nums">{money(record.price)}</strong>
            <Status value={String(record.status)} />
          </div>
          <div className="crystal-preview-section">
            <h3>商品描述</h3>
            <p>{media.description}</p>
          </div>
          {media.specs.length > 0 && <dl className="crystal-preview-specs">
            {media.specs.map(spec => <div key={spec.label}>
              <dt>{spec.label}</dt>
              <dd>{spec.value}</dd>
            </div>)}
          </dl>}
          <div className="mt-auto flex items-center gap-2 pt-4">
            <Button type="button" onClick={() => setOpen(false)}>关闭</Button>
            <Button variant="accent" className="flex-1" asChild>
              <Link to={href} state={{ from }}>查看商品详情<ArrowUpRight size={15} aria-hidden /></Link>
            </Button>
          </div>
        </div>
      </div>
    </Modal>}
  </>;
}
