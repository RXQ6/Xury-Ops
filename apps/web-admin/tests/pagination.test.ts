import { it, expect } from 'vitest';
import { collectPages } from '../src/api/pages';

it('loads beyond the first 100 and propagates later failures', async () => {
  const page = (index:number) => Promise.resolve({total:101,page:index,pageSize:100,
    items:Array.from({length:index===1?100:1},(_,i)=>({id:String((index-1)*100+i)}))});
  expect((await collectPages(page)).at(-1)?.id).toBe('100');
  await expect(collectPages(i=> i===1 ? page(i) : Promise.reject(new Error('failed')))).rejects.toThrow('failed');
  await expect(collectPages(()=>page(1))).rejects.toThrow();
});
