import type { BusinessRecord } from '../../api/commerce';
import camelliaTeaImg from '../../assets/products/camellia-tea.webp';
import coffeeConcentrateImg from '../../assets/products/coffee-concentrate.webp';
import coffeeSpoonImg from '../../assets/products/coffee-spoon.webp';
import coldBrewImg from '../../assets/products/cold-brew.webp';
import darkRoastBeansImg from '../../assets/products/dark-roast-beans.webp';
import dripperImg from '../../assets/products/dripper.webp';
import enamelMugImg from '../../assets/products/enamel-mug.webp';
import glassServerImg from '../../assets/products/glass-server.webp';
import oatLatteImg from '../../assets/products/oat-latte.webp';
import osmanthusOolongImg from '../../assets/products/osmanthus-oolong.webp';
import travelFiltersImg from '../../assets/products/travel-filters.webp';
import whitePeachOolongImg from '../../assets/products/white-peach-oolong.webp';

export type ProductSpec = { label: string; value: string };
export type ProductCatalogMeta = {
  image: string;
  tagline: string;
  description: string;
  specs: readonly ProductSpec[];
};

const catalogByName: Record<string, ProductCatalogMeta> = {
  冷萃咖啡: {
    image: coldBrewImg,
    tagline: '16 小时低温慢萃 · 柔滑坚果焦糖尾韵',
    description: '甄选埃塞俄比亚与哥伦比亚拼配中深烘豆，经 16 小时冰水缓慢萃取，保留清透黑巧与烤榛果香气，低酸顺口，开盖直饮或加冰加奶皆宜。',
    specs: [
      { label: '净含量', value: '330 ml / 瓶' },
      { label: '工艺', value: '16h 低温慢萃' },
      { label: '储存', value: '0–4℃ 冷藏' },
    ],
  },
  燕麦拿铁: {
    image: oatLatteImg,
    tagline: '植物基丝绒燕麦奶 · 现萃意式双份浓缩',
    description: '以低糖酶解燕麦奶融合深烘意式浓缩，入口呈现自然谷物甜感与细腻奶泡层次，0 乳糖负担，冷饮冰爽、温热醇厚。',
    specs: [
      { label: '净含量', value: '280 ml / 杯' },
      { label: '基底', value: '酶解燕麦奶' },
      { label: '赏味', value: '冷藏 14 天' },
    ],
  },
  手冲滤杯: {
    image: dripperImg,
    tagline: '哑光骨瓷肋骨导流 · 均匀萃取花果风味',
    description: '采用 1300℃ 高温烧制哑光珠光陶瓷，内壁螺旋肋骨加速空气排出与水流平衡，新手也能轻松冲出干净通透的手冲层次。',
    specs: [
      { label: '规格', value: 'V60 01/02 通用' },
      { label: '材质', value: '哑光高温陶瓷' },
      { label: '保养', value: '支持洗碗机' },
    ],
  },
  山茶冷泡: {
    image: camelliaTeaImg,
    tagline: '高海拔山茶嫩芽 · 清雅兰香低苦涩',
    description: '精选春季采摘高山乌龙与白山茶拼配，冷水慢浸析出茶多酚与清甜氨基酸，茶汤金绿透亮，尾调萦绕淡雅山野花香。',
    specs: [
      { label: '净含量', value: '420 ml / 瓶' },
      { label: '茶汤', value: '0 糖 0 脂' },
      { label: '储存', value: '冷藏风味更佳' },
    ],
  },
  桂花乌龙: {
    image: osmanthusOolongImg,
    tagline: '金秋鲜桂窨制 · 温润乌龙蜜韵回甘',
    description: '以轻焙火高山乌龙为茶坯，经金桂花三窨一提工艺，干茶花香馥郁不腻，热泡回甘持久，冷泡清爽解腻。',
    specs: [
      { label: '净含量', value: '80 g / 罐' },
      { label: '工艺', value: '古法鲜花窨制' },
      { label: '储存', value: '密封避光防潮' },
    ],
  },
  珐琅杯: {
    image: enamelMugImg,
    tagline: '钴蓝细边釉面 · 轻盈耐摔露营与办公杯',
    description: '优质钢胎覆烧三层食品级瓷釉，表面温润光滑不串味，不易残留咖啡茶渍，杯口圆润贴唇，居家手冲与户外出行同样合适。',
    specs: [
      { label: '容量', value: '350 ml' },
      { label: '材质', value: '食品级瓷釉钢' },
      { label: '注意', value: '勿入微波炉' },
    ],
  },
  咖啡原液: {
    image: coffeeConcentrateImg,
    tagline: '8 倍高浓冷萃原液 · 3 秒还原门店特调',
    description: '避光琥珀玻璃瓶装高浓度萃取液，无香精、无防腐剂，按 1:6 比例兑入冰水、牛奶或气泡水即可快速完成美式、拿铁与果咖特调。',
    specs: [
      { label: '净含量', value: '200 ml / 瓶' },
      { label: '杯量', value: '约可调 10 杯' },
      { label: '储存', value: '开封后冷藏' },
    ],
  },
  深烘咖啡豆: {
    image: darkRoastBeansImg,
    tagline: '鲜烘整豆单向排气 · 黑巧焦糖浓郁醇厚',
    description: '巴西与曼特宁拼配配方，采用慢火深度烘焙激发黑巧克力、焦糖与烟熏可可风味，油脂饱满，意式浓缩与摩卡壶萃取表现极佳。',
    specs: [
      { label: '净含量', value: '227 g / 袋' },
      { label: '烘焙', value: '中深 / 深烘' },
      { label: '养豆', value: '烘后 7–30 天' },
    ],
  },
  旅行滤纸: {
    image: travelFiltersImg,
    tagline: '未漂白原木浆滤纸 · 磨砂便携收纳套',
    description: '天然原木浆无荧光增白剂，压边紧密不易爆裂，配备防水磨砂便携收纳套，出差露营随包携带，干净保留咖啡本真芳香。',
    specs: [
      { label: '数量', value: '40 片 / 袋' },
      { label: '适配', value: '02 锥形滤杯' },
      { label: '材质', value: '未漂白木浆' },
    ],
  },
  手工咖啡勺: {
    image: coffeeSpoonImg,
    tagline: '整块北美黑胡桃木 · 温润弧线精准取豆',
    description: '匠人手工打磨成型的黑胡桃木量豆勺，表面涂装食品级木蜡油，纹理独一无二，单平勺约 10g 咖啡豆，手感轻盈趁手。',
    specs: [
      { label: '定量', value: '约 10 g / 勺' },
      { label: '材质', value: '北美黑胡桃木' },
      { label: '保养', value: '手洗擦干阴干' },
    ],
  },
  白桃乌龙: {
    image: whitePeachOolongImg,
    tagline: '清甜白桃果香 · 柔和乌龙甘爽回味',
    description: '采用冻干白桃果干与高山轻焙乌龙科学配比，茶汤澄澈泛暖桃琥珀光泽，自然果甜与兰花茶香交织，四季冷热双泡皆宜。',
    specs: [
      { label: '净含量', value: '75 g / 罐' },
      { label: '配料', value: '乌龙茶 / 白桃' },
      { label: '冲泡', value: '85℃ 或冰水' },
    ],
  },
  玻璃分享壶: {
    image: glassServerImg,
    tagline: '高硼硅通透耐温壶身 · 流畅断水鹰嘴',
    description: '人工吹制加厚高硼硅玻璃，通透度高，可直观欣赏手冲咖啡液面与琥珀光影；中空防烫弧形把手搭配精准鹰嘴，收水干脆利落。',
    specs: [
      { label: '容量', value: '500 ml' },
      { label: '材质', value: '加厚高硼硅' },
      { label: '耐温', value: '-20℃ ~ 150℃' },
    ],
  },
};

export function getProductMedia(record: BusinessRecord) {
  const name = String(record.name ?? '');
  const meta = catalogByName[name];
  const rawDesc = String(record.description ?? '').trim();
  const isDefaultStub = !rawDesc || rawDesc === `${name} · 青禾自营`;
  return {
    image: meta?.image,
    tagline: meta?.tagline ?? (record.categoryName ? `${String(record.categoryName)} · 青禾严选` : '青禾自营商品'),
    description: isDefaultStub
      ? (meta?.description ?? '暂无详细商品说明，可在编辑页面补充规格与卖点信息。')
      : rawDesc,
    specs: meta?.specs ?? [],
  };
}
