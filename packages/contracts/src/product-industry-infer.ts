import {
  INDUSTRY_CATALOG,
  findIndustryGroupBySub,
  normalizeIndustry,
  type IndustryGroup,
} from './job-taxonomy';
import { PRODUCT_INDUSTRY_GROUP } from './sales-matching-engine';
import type { EQUIPMENT_SYSTEM_OPTIONS } from './technical-criteria';

type EquipmentSystemOption = (typeof EQUIPMENT_SYSTEM_OPTIONS)[number];

type ConcreteIndustryGroup = Exclude<IndustryGroup, 'Khác'>;

/**
 * Ánh xạ 17 hệ thống/thiết bị kỹ thuật (EQUIPMENT_SYSTEM_OPTIONS) → 12 nhóm ngành chuẩn.
 * Chỉ dùng để tự động gợi ý/nhận diện ngành trên form JD & AI parse JD; không tác động điểm matching.
 */
export const EQUIPMENT_INDUSTRY_GROUP: Readonly<
  Record<EquipmentSystemOption, ConcreteIndustryGroup>
> = {
  'Cơ khí / Cơ khí chế tạo': 'Cơ khí & Chế tạo máy',
  'Điện / Điện công nghiệp': 'Điện & Năng lượng công nghiệp',
  'Tự động hóa / Điều khiển': 'Tự động hóa & Điều khiển',
  'Điện tử / Điện tử công nghiệp': 'Tự động hóa & Điều khiển',
  'HVAC / Điều hòa – thông gió': 'HVAC & Cơ điện M&E',
  'M&E / MEP': 'HVAC & Cơ điện M&E',
  'Khí nén': 'Thủy lực & Khí nén',
  'Thủy lực': 'Thủy lực & Khí nén',
  'Bơm / Van / Thiết bị công nghiệp': 'Thủy lực & Khí nén',
  'Năng lượng / Điện năng': 'Điện & Năng lượng công nghiệp',
  'Sản xuất / Công nghệ sản xuất': 'Nhà máy & Sản xuất công nghiệp',
  'Bảo trì / Bảo dưỡng công nghiệp': 'Thiết bị & Vật tư MRO',
  'Xây dựng / Công trình kỹ thuật': 'Nhà thầu công nghiệp & EPC',
  PCCC: 'HVAC & Cơ điện M&E',
  'Xử lý nước / Môi trường': 'HVAC & Cơ điện M&E',
  'Đo lường / Thiết bị đo': 'Đo lường & Thiết bị công nghiệp',
  'Robot / Tự động hóa sản xuất': 'Tự động hóa & Điều khiển',
};

function normKey(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

const PRODUCT_MAP_LOWER = new Map<string, ConcreteIndustryGroup>(
  Object.entries(PRODUCT_INDUSTRY_GROUP).map(([k, v]) => [normKey(k), v]),
);

const EQUIPMENT_MAP_LOWER = new Map<string, ConcreteIndustryGroup>(
  Object.entries(EQUIPMENT_INDUSTRY_GROUP).map(([k, v]) => [normKey(k), v]),
);

/**
 * Danh sách ngành chi tiết (subIndustries) trong 12 nhóm chuẩn, sắp xếp theo độ dài giảm dần
 * để ưu tiên cụm khớp cụ thể nhất khi NTD tự gõ tên sản phẩm ngoài danh mục.
 */
const SUB_INDUSTRY_ENTRIES: ReadonlyArray<{
  needle: string;
  group: ConcreteIndustryGroup;
}> = INDUSTRY_CATALOG.filter((item) => item.name !== 'Khác')
  .flatMap((item) =>
    item.subIndustries.map((sub) => ({
      needle: normKey(sub),
      group: item.name as ConcreteIndustryGroup,
    })),
  )
  .filter((entry) => entry.needle.length >= 3)
  .sort((a, b) => b.needle.length - a.needle.length);

/** Suy luận 1 nhóm ngành chuẩn từ 1 tên sản phẩm / thiết bị (trả về null nếu không xác định chắc chắn). */
export function inferIndustryFromProduct(raw: string | null | undefined): ConcreteIndustryGroup | null {
  if (!raw?.trim()) return null;
  const key = normKey(raw);
  if (!key || key === 'thiết bị công nghiệp khác' || key === 'khác') return null;

  // 1. Ưu tiên bảng chuẩn 25 sản phẩm Sales từ AI Matching
  const fromProduct = PRODUCT_MAP_LOWER.get(key);
  if (fromProduct) return fromProduct;

  // 2. Bảng chuẩn 17 thiết bị/hệ thống Kỹ thuật
  const fromEquipment = EQUIPMENT_MAP_LOWER.get(key);
  if (fromEquipment) return fromEquipment;

  // 3. Khớp chính xác tên nhóm ngành hoặc ngành chi tiết trong INDUSTRY_CATALOG
  const exactGroup = findIndustryGroupBySub(raw);
  if (exactGroup && exactGroup !== 'Khác') return exactGroup;

  // 4. Khớp gần theo cụm từ sản phẩm trong PRODUCT_INDUSTRY_GROUP (VD: "Máy nén khí trục vít")
  for (const [prodKey, group] of PRODUCT_MAP_LOWER.entries()) {
    if (prodKey.length >= 4 && (key.includes(prodKey) || prodKey.includes(key))) {
      return group;
    }
  }

  // 5. Khớp gần theo ngành chi tiết trong INDUSTRY_CATALOG (VD: "Xe nâng điện", "Máy ép nhựa")
  for (const entry of SUB_INDUSTRY_ENTRIES) {
    if (key.includes(entry.needle)) {
      return entry.group;
    }
  }

  return null;
}

/** Suy luận danh sách nhóm ngành chuẩn (không trùng, giữ thứ tự) từ danh sách sản phẩm / thiết bị. */
export function inferIndustriesFromProducts(
  items: readonly string[] | null | undefined,
): ConcreteIndustryGroup[] {
  const out: ConcreteIndustryGroup[] = [];
  const seen = new Set<ConcreteIndustryGroup>();
  for (const item of items ?? []) {
    const group = inferIndustryFromProduct(item);
    if (group && !seen.has(group)) {
      seen.add(group);
      out.push(group);
    }
  }
  return out;
}

/**
 * Chuẩn hoá & bổ sung danh sách ngành khi AI (hoặc fallback regex) trích xuất JD:
 * - Nếu AI bỏ trống ngành → điền tự động từ sản phẩm/thiết bị.
 * - Nếu AI chỉ gán chung chung mục đầu tiên ("Máy móc & Thiết bị sản xuất") hoặc "Khác"
 *   trong khi sản phẩm chỉ rõ nhóm ngành chuyên biệt khác → ưu tiên nhóm ngành chuẩn từ sản phẩm.
 * - Ngược lại → hợp nhất ngành AI chọn và ngành suy ra từ sản phẩm (bỏ trùng, bỏ "Khác" nếu đã có ngành chuẩn).
 */
export function mergeInferredIndustries(
  aiIndustries: readonly string[] | null | undefined,
  products: readonly string[] | null | undefined,
): string[] {
  const normalizedAi: IndustryGroup[] = [];
  const seenAi = new Set<IndustryGroup>();
  for (const raw of aiIndustries ?? []) {
    const g = normalizeIndustry(raw);
    if (g && !seenAi.has(g)) {
      seenAi.add(g);
      normalizedAi.push(g);
    }
  }

  const inferred = inferIndustriesFromProducts(products);
  if (inferred.length === 0) return normalizedAi;
  if (normalizedAi.length === 0) return inferred;

  const onlyGenericFirst =
    normalizedAi.every(
      (g) => g === 'Máy móc & Thiết bị sản xuất' || g === 'Khác',
    ) && !inferred.includes('Máy móc & Thiết bị sản xuất');

  if (onlyGenericFirst) {
    return inferred;
  }

  const merged: IndustryGroup[] = [];
  const seen = new Set<IndustryGroup>();
  for (const g of [...normalizedAi, ...inferred]) {
    if (g === 'Khác') continue;
    if (!seen.has(g)) {
      seen.add(g);
      merged.push(g);
    }
  }
  return merged;
}
