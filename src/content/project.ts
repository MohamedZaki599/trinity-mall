export type VerificationStatus = "published-claim" | "to-be-confirmed";

export type ProjectFact = {
  label: string;
  value: string;
  source: string;
  verificationStatus: VerificationStatus;
  publicDisplay: boolean;
};

export type MallUnit = {
  id: string;
  slug: string;
  title: string;
  titleAr: string;
  unitType: "Commercial" | "Administrative";
  offerType: "Sale" | "Lease";
  areaSqm: number;
  intendedUses: string[];
  intendedUsesAr: string[];
  image: string;
  imagePosition: string;
  imageAlt: string;
  description: string;
  descriptionAr: string;
  isSampleData: true;
};

export const projectFacts: ProjectFact[] = [
  { label: "مساحة الأرض", value: "1,958 متر", source: "facts-trinity-Mall.md", verificationStatus: "published-claim", publicDisplay: true },
  { label: "مساحة الدور", value: "1,250 متر", source: "facts-trinity-Mall.md", verificationStatus: "published-claim", publicDisplay: true },
  { label: "التكوين المعماري", value: "بدروم + أرضي + 3 أدوار + روف", source: "facts-trinity-Mall.md", verificationStatus: "published-claim", publicDisplay: true },
  { label: "المساحات", value: "تبدأ من 20 متر — تسليم فوري", source: "facts-trinity-Mall.md", verificationStatus: "published-claim", publicDisplay: true },
];

export const units: MallUnit[] = [
  {
    id: "sample-c01",
    slug: "sample-retail-frontage",
    title: "Sample retail frontage",
    titleAr: "واجهة تجارية توضيحية",
    unitType: "Commercial",
    offerType: "Sale",
    areaSqm: 92,
    intendedUses: ["Retail", "Services"],
    intendedUsesAr: ["تجزئة", "معارض", "خدمات"],
    image: "/brand/hero.jpg",
    imagePosition: "right center",
    imageAlt: "Trinity Mall",
    description: "Illustrative sample for a retail-focused ownership enquiry.",
    descriptionAr: "وحدات تجارية وإدارية بمساحات مختلفة، والمبنى متشطّب بالكامل بأعلى مستوى — كل براند يختار المساحة المناسبة ويضع هويته في الجزء الذي يمتلكه أو يستأجره.",
    isSampleData: true,
  },
  {
    id: "sample-c02",
    slug: "sample-food-beverage-space",
    title: "Sample food & beverage space",
    titleAr: "مساحة مطعم أو كافيه توضيحية",
    unitType: "Commercial",
    offerType: "Lease",
    areaSqm: 140,
    intendedUses: ["Café", "Restaurant"],
    intendedUsesAr: ["مطاعم", "كافيهات", "حلويات"],
    image: "/brand/slider-01.jpg",
    imagePosition: "center center",
    imageAlt: "Trinity Mall",
    description: "Illustrative sample for a food and beverage leasing enquiry.",
    descriptionAr: "مسار توضيحي لتأجير الأنشطة التجارية والمطاعم والكافيهات — المساحات تبدأ من 20 متر.",
    isSampleData: true,
  },
  {
    id: "sample-a01",
    slug: "sample-administrative-suite",
    title: "Sample administrative suite",
    titleAr: "مقر إداري توضيحي",
    unitType: "Administrative",
    offerType: "Sale",
    areaSqm: 125,
    intendedUses: ["Office", "Professional services"],
    intendedUsesAr: ["مكاتب إدارية", "خدمات مهنية"],
    image: "/brand/hero.jpg",
    imagePosition: "left top",
    imageAlt: "Trinity Mall",
    description: "Illustrative sample for an administrative ownership enquiry.",
    descriptionAr: "مسار توضيحي لتملّك المساحات الإدارية — المبنى متشطّب بالكامل بأعلى مستوى، وتسليم فوري لتطبيق هوية شركتك الداخلية.",
    isSampleData: true,
  },
  {
    id: "sample-a02",
    slug: "sample-corporate-office",
    title: "Sample corporate office",
    titleAr: "مقر بنكي أو شركة كبرى توضيحي",
    unitType: "Administrative",
    offerType: "Lease",
    areaSqm: 260,
    intendedUses: ["Corporate office", "Operations"],
    intendedUsesAr: ["بنوك", "شركات اتصالات", "توكيلات"],
    image: "/brand/slider-01.jpg",
    imagePosition: "right bottom",
    imageAlt: "Trinity Mall",
    description: "Illustrative sample for a corporate leasing enquiry.",
    descriptionAr: "مسار توضيحي للبنوك وشركات الاتصالات والتوكيلات الكبرى بمساحات مرنة.",
    isSampleData: true,
  },
];

export const unverifiedContact = {
  verified: true,
  primaryPhone: "01134193688",
  primaryPhoneTel: "+201134193688",
  secondaryPhone: "01222373445",
  secondaryPhoneTel: "+201222373445",
  whatsappPhone: "201134193688",
  channels: ["01134193688", "01222373445"],
  email: "trinitymall.asyut@gmail.com",
  facebookUrl: "https://www.facebook.com/trinity.mall.new.asyut",
  facebookHandle: "trinity.mall.new.asyut",
  websiteUrl: "https://www.trinity-mall.shop",
  googleMapsUrl: "https://maps.app.goo.gl/Z7hfwpeZk1fnKsX27",
  googleMapsEmbedUrl:
    "https://www.google.com/maps?q=Trinity+Mall,+New+Assiut,+Assiut+Governorate,+Egypt&output=embed",
  workingHoursAr: "10 صباحاً – 12 منتصف الليل يومياً",
  workingHoursEn: "10:00 AM – 12:00 AM daily",
  openingDateAr: "1 يونيو 2027",
  openingDateEn: "June 1, 2027",
  priceNoteAr: "السعر عند المعاينة والتفاوض",
  priceNoteEn: "Price upon inspection and negotiation",
  paymentTermsAr: "مقدم 50٪ والباقي على سنتين، والسعر عند المعاينة والتفاوض",
  paymentTermsEn: "50% down payment, balance over two years, price upon inspection",
};

export const publishedLocation = "أسيوط الجديدة، أمام إدارة المرور مباشرة";
