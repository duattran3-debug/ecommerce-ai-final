// Pure data for the seed (no DB access) so it is easy to read and check.

export interface CategorySeed {
  slug: string;
  name: string;
  parentSlug?: string;
}
export interface ProductSeed {
  name: string;
  brand: string;
  price: number; // VND
  categorySlug: string;
  description: string;
}

export const slugify = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');

export const PASSWORD = '123456';

export const CATEGORIES: CategorySeed[] = [
  { slug: 'the-thao-da-ngoai', name: 'Thể thao & Dã ngoại' },
  { slug: 'cau-long', name: 'Cầu lông', parentSlug: 'the-thao-da-ngoai' },
  { slug: 'dien-thoai-phu-kien', name: 'Điện thoại & Phụ kiện' },
  { slug: 'thoi-trang', name: 'Thời trang' },
  { slug: 'nha-cua-doi-song', name: 'Nhà cửa & Đời sống' },
  { slug: 'sach-van-phong-pham', name: 'Sách & Văn phòng phẩm' },
  { slug: 'lam-dep', name: 'Làm đẹp' },
];

export const SELLERS = [
  {
    email: 'seller1@shop.test',
    fullName: 'Nguyễn Văn An',
    shopName: 'Cầu Lông Hà Nội Store',
    province: 'Hà Nội',
    description: 'Chuyên đồ cầu lông chính hãng, giao nhanh nội thành.',
  },
  {
    email: 'seller2@shop.test',
    fullName: 'Trần Thị Bình',
    shopName: 'Sài Gòn Sport & Life',
    province: 'TP. Hồ Chí Minh',
    description: 'Thể thao, thời trang và đời sống cho mọi nhà.',
  },
  {
    email: 'seller3@shop.test',
    fullName: 'Lê Hoàng Cường',
    shopName: 'Đà Nẵng Mart',
    province: 'Đà Nẵng',
    description: 'Cửa hàng tổng hợp miền Trung, giá tốt mỗi ngày.',
  },
];

export interface CustomerSeed {
  email: string;
  fullName: string;
  city: string;
  district: string;
  ward: string;
  phone: string;
}

const BASE_CUSTOMERS: CustomerSeed[] = [
  {
    email: 'customer1@shop.test',
    fullName: 'Phạm Minh Khôi',
    city: 'Hà Nội',
    district: 'Cầu Giấy',
    ward: 'Dịch Vọng',
    phone: '0900000001',
  },
  {
    email: 'customer2@shop.test',
    fullName: 'Võ Thu Hà',
    city: 'TP. Hồ Chí Minh',
    district: 'Quận 3',
    ward: 'Phường 6',
    phone: '0900000002',
  },
  {
    email: 'customer3@shop.test',
    fullName: 'Đặng Quốc Huy',
    city: 'Đà Nẵng',
    district: 'Hải Châu',
    ward: 'Thạch Thang',
    phone: '0900000003',
  },
  {
    email: 'customer4@shop.test',
    fullName: 'Bùi Ngọc Lan',
    city: 'Hải Phòng',
    district: 'Ngô Quyền',
    ward: 'Máy Chai',
    phone: '0900000004',
  },
  {
    email: 'customer5@shop.test',
    fullName: 'Hoàng Gia Bảo',
    city: 'Cần Thơ',
    district: 'Ninh Kiều',
    ward: 'Xuân Khánh',
    phone: '0900000005',
  },
];

const FIRST_NAMES = [
  'An',
  'Bình',
  'Chi',
  'Dũng',
  'Hà',
  'Huy',
  'Lan',
  'Linh',
  'Minh',
  'Nam',
  'Ngọc',
  'Phúc',
  'Quân',
  'Thảo',
  'Trang',
  'Tuấn',
];
const MIDDLE_NAMES = [
  'Hoàng',
  'Thị',
  'Văn',
  'Minh',
  'Gia',
  'Khánh',
  'Đức',
  'Quốc',
];
const LOCATIONS = [
  { city: 'Hà Nội', district: 'Cầu Giấy', ward: 'Dịch Vọng' },
  { city: 'TP. Hồ Chí Minh', district: 'Quận 3', ward: 'Phường 6' },
  { city: 'Đà Nẵng', district: 'Hải Châu', ward: 'Thạch Thang' },
  { city: 'Hải Phòng', district: 'Ngô Quyền', ward: 'Máy Chai' },
  { city: 'Cần Thơ', district: 'Ninh Kiều', ward: 'Xuân Khánh' },
  { city: 'Huế', district: 'Thuận Hóa', ward: 'Vĩnh Ninh' },
];

// 200 synthetic customers give order history and role-based demo accounts.
export const CUSTOMERS: CustomerSeed[] = [
  ...BASE_CUSTOMERS,
  ...Array.from({ length: 195 }, (_, i) => {
    const n = i + 6;
    const place = LOCATIONS[i % LOCATIONS.length];
    const first = FIRST_NAMES[i % FIRST_NAMES.length];
    const middle = MIDDLE_NAMES[(i * 3) % MIDDLE_NAMES.length];
    return {
      email: `customer${n}@shop.test`,
      fullName: `${first} ${middle} Demo ${String(n).padStart(3, '0')}`,
      ...place,
      phone: `09${String(10000000 + n).slice(-8)}`,
    };
  }),
];

type Row = [name: string, brand: string, price: number];
const make = (
  categorySlug: string,
  blurb: string,
  rows: Row[],
): ProductSeed[] =>
  rows.map(([name, brand, price]) => ({
    name,
    brand,
    price,
    categorySlug,
    description: `${name} - thương hiệu ${brand}. ${blurb}`,
  }));

// 12 badminton items: 4 rackets, 3 shoes, 3 shuttlecocks, 2 bags (for the AI assistant demo).
const BADMINTON = [
  ...make(
    'cau-long',
    'Vợt cầu lông cho người chơi từ trung cấp đến nâng cao, cân bằng tốt, đã kèm bao vợt.',
    [
      ['Vợt cầu lông Yonex Astrox 77 Pro', 'Yonex', 2850000],
      ['Vợt cầu lông Lining Axforce 80', 'Lining', 2450000],
      ['Vợt cầu lông Victor Thruster K 12', 'Victor', 1890000],
      ['Vợt cầu lông Kawasaki King K8', 'Kawasaki', 690000],
    ],
  ),
  ...make(
    'cau-long',
    'Giày cầu lông đế cao su chống trơn, êm chân, phù hợp sân trong nhà.',
    [
      ['Giày cầu lông Yonex Power Cushion 65Z', 'Yonex', 2190000],
      ['Giày cầu lông Lining AYAS014', 'Lining', 1150000],
      ['Giày cầu lông Kawasaki K-163', 'Kawasaki', 520000],
    ],
  ),
  ...make(
    'cau-long',
    'Ống cầu lông lông vũ bền, bay ổn định, dùng tập luyện và thi đấu.',
    [
      ['Ống cầu lông Yonex Aerosensa 20 (12 quả)', 'Yonex', 890000],
      ['Ống cầu lông Hải Yến S70 (12 quả)', 'Hải Yến', 280000],
      ['Ống cầu lông nhựa Yonex Mavis 350 (6 quả)', 'Yonex', 165000],
    ],
  ),
  ...make('cau-long', 'Túi đựng vợt cầu lông nhiều ngăn, chống thấm nước.', [
    ['Túi vợt cầu lông Yonex BA82031', 'Yonex', 1650000],
    ['Túi vợt cầu lông Lining ABJT003', 'Lining', 790000],
  ]),
];

const OTHERS = [
  ...make(
    'the-thao-da-ngoai',
    'Dụng cụ thể thao và dã ngoại bền đẹp, dùng hằng ngày.',
    [
      ['Bóng đá Động Lực số 5', 'Động Lực', 320000],
      ['Thảm tập yoga TPE 6mm', 'Liforme', 280000],
      ['Dây nhảy thể lực lõi thép', 'Adidas', 120000],
      ['Tạ tay bọc cao su 5kg (cặp)', 'Kamachi', 450000],
      ['Giày chạy bộ Nike Revolution 7', 'Nike', 1890000],
      ['Balo dã ngoại 30L chống nước', 'Quechua', 650000],
      ['Bình giữ nhiệt thể thao 750ml', 'Lock&Lock', 210000],
      ['Găng tay tập gym chống trượt', 'Aolikes', 95000],
    ],
  ),
  ...make(
    'dien-thoai-phu-kien',
    'Phụ kiện điện thoại chính hãng, bảo hành 12 tháng.',
    [
      ['Sạc nhanh 20W USB-C', 'Anker', 290000],
      ['Cáp sạc USB-C to Lightning 1m', 'Baseus', 150000],
      ['Tai nghe Bluetooth TWS Pro', 'Soundpeats', 790000],
      ['Pin dự phòng 10000mAh', 'Xiaomi', 420000],
      ['Ốp lưng chống sốc iPhone 15', 'Spigen', 350000],
      ['Kính cường lực Galaxy S24', 'Nillkin', 90000],
      ['Giá đỡ điện thoại để bàn', 'Ugreen', 120000],
      ['Loa Bluetooth mini chống nước', 'JBL', 1290000],
      ['Điện thoại Redmi 13C 128GB', 'Xiaomi', 2790000],
    ],
  ),
  ...make('thoi-trang', 'Chất liệu thoáng mát, form chuẩn, dễ phối đồ.', [
    ['Áo thun cotton basic nam', 'Coolmate', 149000],
    ['Áo sơ mi nữ công sở', 'Owen', 390000],
    ['Quần jeans nam slimfit', "Levi's", 990000],
    ['Váy midi xếp ly', 'Yody', 320000],
    ['Áo khoác gió 2 lớp', 'The North Face', 1490000],
    ['Giày sneaker trắng unisex', "Biti's Hunter", 850000],
    ['Nón lưỡi trai thêu logo', 'MLB', 450000],
    ['Tất cổ cao (set 5 đôi)', 'Uniqlo', 99000],
    ['Túi tote vải canvas', 'Canvas Lab', 85000],
  ]),
  ...make(
    'nha-cua-doi-song',
    'Đồ gia dụng thiết kế gọn, tiết kiệm điện, dễ vệ sinh.',
    [
      ['Nồi chiên không dầu 5L', 'Philips', 2490000],
      ['Bình đun siêu tốc 1.8L', 'Sunhouse', 260000],
      ['Bộ chén đĩa sứ 16 món', 'Minh Long', 690000],
      ['Chảo chống dính 26cm', 'Tefal', 450000],
      ['Quạt đứng điều khiển từ xa', 'Senko', 780000],
      ['Bộ ga giường cotton 1m6', 'Everon', 590000],
      ['Hộp cơm giữ nhiệt 3 ngăn', 'Lock&Lock', 220000],
      ['Đèn bàn LED chống cận', 'Rạng Đông', 240000],
      ['Máy hút bụi cầm tay mini', 'Xiaomi', 1190000],
    ],
  ),
  ...make(
    'sach-van-phong-pham',
    'Sách và văn phòng phẩm chất lượng cho học tập, làm việc.',
    [
      ['Sách Nhà giả kim', 'NXB Hội Nhà Văn', 79000],
      ['Sách Đắc nhân tâm', 'First News', 86000],
      ['Sổ tay bìa da A5', 'Kokuyo', 120000],
      ['Bút bi gel (hộp 12 cây)', 'Thiên Long', 60000],
      ['Máy tính Casio fx-580VN X', 'Casio', 650000],
      ['Balo laptop 15.6 inch', 'Targus', 560000],
    ],
  ),
  ...make('lam-dep', 'Chăm sóc da và cơ thể dịu nhẹ, phù hợp da Việt.', [
    ['Sữa rửa mặt dịu nhẹ 150ml', 'Cerave', 250000],
    ['Kem chống nắng SPF50+ 50ml', 'Anessa', 480000],
    ['Nước tẩy trang 400ml', 'Bioderma', 380000],
    ['Dầu gội thảo dược 650ml', 'Cocoon', 190000],
    ['Son thỏi lì màu đỏ gạch', '3CE', 330000],
    ['Máy sấy tóc ion 1800W', 'Panasonic', 790000],
    ['Mặt nạ giấy dưỡng ẩm (hộp 10)', 'Mediheal', 150000],
  ]),
];

const CURATED_PRODUCTS: ProductSeed[] = [...BADMINTON, ...OTHERS];
const PRODUCT_ADJECTIVES = [
  'bản tiêu chuẩn',
  'phiên bản nâng cấp',
  'mẫu tiết kiệm',
  'bản cao cấp',
  'mẫu mới',
];

// Deterministic Vietnamese catalog expansion for local demos; no external data or API is needed.
export const PRODUCTS: ProductSeed[] = [
  ...CURATED_PRODUCTS,
  ...Array.from({ length: 700 }, (_, i) => {
    const base = CURATED_PRODUCTS[i % CURATED_PRODUCTS.length];
    const model = String(i + 1).padStart(3, '0');
    const priceFactor = 0.75 + ((i * 17) % 61) / 100;
    return {
      ...base,
      name: `${base.name} ${PRODUCT_ADJECTIVES[i % PRODUCT_ADJECTIVES.length]} ${model}`,
      price: Math.max(
        10000,
        Math.round((base.price * priceFactor) / 10000) * 10000,
      ),
      description: `${base.description} Mã mẫu ${model}; dữ liệu minh họa cho môi trường đồ án, có thể tìm kiếm theo thương hiệu, loại sản phẩm và ngân sách.`,
    };
  }),
];

export const CURATED_PRODUCT_COUNT = CURATED_PRODUCTS.length;
