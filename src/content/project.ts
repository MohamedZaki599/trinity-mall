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
  unitType: "Commercial" | "Administrative";
  offerType: "Sale" | "Lease";
  areaSqm: number;
  intendedUses: string[];
  image: string;
  imageAlt: string;
  description: string;
  isSampleData: true;
};

export const projectFacts: ProjectFact[] = [
  { label: "Advertised area — measurement to be confirmed", value: "1,250 m²", source: "Published social-media marketing material", verificationStatus: "to-be-confirmed", publicDisplay: true },
  { label: "Published location", value: "New Assiut City", source: "Published social-media marketing material", verificationStatus: "published-claim", publicDisplay: true },
  { label: "As depicted in project posts", value: "3 FLOORS + ROOFTOP", source: "Published renders and posts", verificationStatus: "to-be-confirmed", publicDisplay: true },
  { label: "Opportunity paths", value: "SALE + LEASING", source: "Published social-media marketing material", verificationStatus: "to-be-confirmed", publicDisplay: true },
];

export const units: MallUnit[] = [
  { id: "sample-c01", slug: "sample-retail-frontage", title: "Sample retail frontage", unitType: "Commercial", offerType: "Sale", areaSqm: 92, intendedUses: ["Retail", "Services"], image: "/brand/hero.jpg", imageAlt: "Trinity Mall exterior dusk photo", description: "Illustrative sample for a retail-focused ownership enquiry.", isSampleData: true },
  { id: "sample-c02", slug: "sample-food-beverage-space", title: "Sample food & beverage space", unitType: "Commercial", offerType: "Lease", areaSqm: 140, intendedUses: ["Café", "Restaurant"], image: "/brand/slider-01.jpg", imageAlt: "Trinity Mall commercial space", description: "Illustrative sample for a food and beverage leasing enquiry.", isSampleData: true },
  { id: "sample-a01", slug: "sample-administrative-suite", title: "Sample administrative suite", unitType: "Administrative", offerType: "Sale", areaSqm: 125, intendedUses: ["Office", "Professional services"], image: "/brand/slider-01.jpg", imageAlt: "Trinity Mall administrative suite", description: "Illustrative sample for an administrative ownership enquiry.", isSampleData: true },
  { id: "sample-a02", slug: "sample-corporate-office", title: "Sample corporate office", unitType: "Administrative", offerType: "Lease", areaSqm: 260, intendedUses: ["Corporate office", "Operations"], image: "/brand/hero.jpg", imageAlt: "Trinity Mall corporate office", description: "Illustrative sample for a corporate leasing enquiry.", isSampleData: true },
];

export const unverifiedContact = {
  verified: true,
  primaryPhone: "01222373445",
  primaryPhoneTel: "+201222373445",
  secondaryPhone: "01119027005",
  secondaryPhoneTel: "+201119027005",
  whatsappPhone: "201119027005",
  channels: ["01222373445", "01119027005"],
  email: "trinitymall.asyut@gmail.com",
  facebookUrl: "https://www.facebook.com/trinity.mall.new.asyut",
  facebookHandle: "@trinity.mall.new.asyut",
  websiteUrl: "https://www.trinity-mall.shop",
  googleMapsUrl:
    "https://www.google.com/maps/search/?api=1&query=" +
    encodeURIComponent("Trinity Mall New Assiut City opposite Traffic Department"),
  workingHoursAr: "يومياً من 9:30 صباحاً (الجمعة إجازة)",
  workingHoursEn: "Daily from 9:30 AM (Friday closed)",
  priceNoteAr: "السعر عند المعاينة والتفاوض",
  priceNoteEn: "Price upon site inspection & negotiation",
  paymentTermsAr: "مقدم 50% والباقي على سنة أو سنتين، والسعر عند المعاينة والتفاوض",
  paymentTermsEn: "50% down payment, balance over 1 or 2 years, price on enquiry at viewing",
};

export const publishedLocation = "أسيوط الجديدة — أمام إدارة المرور";
