// Health-trend filters: which lab codes and home-reading kinds each one shows.
// The kind is the second part of a series key ("LAB|K|mmol/L", "DIARY|GLUCOSE|mg/dL|FASTING") and is always
// compared whole, so "K" can never match anything but potassium.
export interface TrendGroup { id: string; label: string; /** null = everything */ kinds: readonly string[] | null }

export const TREND_GROUPS: readonly TrendGroup[] = [
  { id: "ALL", label: "All", kinds: null },
  { id: "BP", label: "Blood pressure", kinds: ["BLOOD_PRESSURE"] },
  { id: "SUGAR", label: "Blood sugar", kinds: ["FBS", "PPBS", "RBS", "HBA1C", "GLUCOSE"] },
  { id: "WEIGHT", label: "Weight", kinds: ["WEIGHT"] },
  { id: "HGB", label: "Haemoglobin", kinds: ["HGB"] },
  { id: "CBC", label: "Blood count", kinds: ["HGB", "RBC", "WBC", "PLT", "MCV"] },
  { id: "LIPID", label: "Cholesterol", kinds: ["TCHOL", "LDL", "HDL", "TG"] },
  { id: "THYROID", label: "Thyroid", kinds: ["TSH", "FT4"] },
  { id: "KIDNEY", label: "Kidney and electrolytes", kinds: ["CREAT", "UREA", "NA", "K"] },
];

export const inTrendGroup = (seriesKey: string, group: TrendGroup) => !group.kinds || group.kinds.includes(seriesKey.split("|")[1]);
