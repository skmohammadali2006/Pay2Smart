// Generates supabase/migrations/20261212000400_seed.sql
// Edit the catalog here, then run `node scripts/generate-seed.mjs`.
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const q = (s) => `'${String(s).replaceAll("'", "''")}'`;
const arr = (a) => `array[${a.map(q).join(", ")}]::text[]`;

const categories = [
  ["mobile", "Mobile recharge", "Recharge", "plan", "smartphone", null, "Prepaid mobile top-up", "Mobile number", "10-digit number", "mobile", 180, 10],
  ["fastag", "FASTag recharge", "Recharge", "biller", "car", null, "Top up any FASTag wallet", "Vehicle / FASTag ID", "e.g. 34161FA810...", "vehicle", 120, 20],
  ["dth", "DTH", "Recharge", "plan", "satellite-dish", null, "Tata Play, Airtel, Dish & more", "Subscriber ID", "10-digit subscriber ID", "number", 220, 30],
  ["ev", "EV recharge", "Recharge", "biller", "plug-zap", null, "Charge your electric vehicle", "Charger / customer ID", "From your charger app", "text", 150, 40],
  ["electricity", "Electricity", "Daily need bills", "biller", "zap", null, "All state electricity boards", "Consumer number", "As printed on your bill", "text", 80, 50],
  ["credit_card", "Credit card", "Daily need bills", "biller", "credit-card", "Popular", "Pay any credit card bill", "Card number (last 4 suffice)", "For bill fetch use full card number", "number", 90, 60],
  ["loan", "Loan repayment", "Daily need bills", "biller", "landmark", null, "EMI and loan payments", "Loan account number", "From your lender", "text", 60, 70],
  ["lpg", "LPG cylinder", "Daily need bills", "biller", "flame", null, "Indane, HP Gas & Bharat Gas", "Consumer number", "17-digit LPG ID", "number", 100, 80],
  ["postpaid", "Mobile postpaid", "Daily need bills", "biller", "smartphone-charging", null, "Postpaid mobile bills", "Mobile number", "10-digit number", "mobile", 100, 90],
  ["landline", "Landline", "Daily need bills", "biller", "phone", null, "Landline bills", "Landline number", "With STD code", "text", 100, 100],
  ["broadband", "Broadband", "Daily need bills", "biller", "wifi", null, "Fiber and broadband bills", "Account number", "From your ISP", "text", 120, 110],
  ["water", "Water", "Daily need bills", "biller", "droplets", null, "Municipal water bills", "Consumer number", "As printed on your bill", "text", 80, 120],
  ["cable_tv", "Cable TV", "Daily need bills", "biller", "tv", null, "Cable TV subscriptions", "Subscriber ID", "From your operator", "text", 120, 130],
  ["piped_gas", "Piped gas", "Daily need bills", "biller", "flame-kindling", null, "PNG / piped gas bills", "Customer number", "From your gas bill", "text", 100, 140],
  ["insurance", "LIC / insurance", "Daily need bills", "biller", "shield-check", null, "Life and health premiums", "Policy number", "From your policy document", "text", 70, 150],
  ["metro", "Metro", "Travel & gifts", "biller", "train-front", "New", "Recharge metro cards", "Metro card number", "From the back of your card", "number", 100, 160],
  ["gift_cards", "Gift cards", "Travel & gifts", "biller", "gift", null, "Amazon, Flipkart, Google Play", "Email to deliver the card", "We email the gift code", "text", 200, 170],
  ["municipal_services", "Municipal services", "Housing & societies", "biller", "building-2", null, "Certificates and civic fees", "Application / reference number", "From your municipality", "text", 60, 180],
  ["municipal_taxes", "Municipal taxes", "Housing & societies", "biller", "receipt-text", null, "Property tax payments", "Property ID", "From your tax receipt", "text", 80, 190],
  ["housing", "Housing / apartment", "Housing & societies", "biller", "building", null, "Society maintenance dues", "Flat / unit number", "e.g. A-1204", "text", 120, 200],
  ["clubs", "Clubs & association", "Housing & societies", "biller", "users", null, "Club and association dues", "Membership number", "From your club", "text", 120, 210],
  ["education", "Education fees", "Others", "biller", "graduation-cap", null, "School and college fees", "Student ID / application no", "From the institution", "text", 70, 220],
  ["donation", "Donation", "Others", "biller", "heart-handshake", null, "Give with confidence", "Donor reference", "Optional", "text", 0, 230],
  ["traffic_challan", "Traffic challan", "Others", "biller", "ticket", null, "Pay e-challans", "Challan number", "From the e-challan notice", "text", 0, 240],
  ["hospital", "Hospital bills", "Others", "biller", "heart-pulse", null, "Hospital and clinic bills", "Patient / bill number", "From your hospital", "text", 60, 250],
];

const circles = [
  "Andhra Pradesh", "Assam", "Bihar & Jharkhand", "Delhi NCR", "Gujarat",
  "Haryana", "Himachal Pradesh", "Jammu & Kashmir", "Karnataka", "Kerala",
  "Kolkata", "Madhya Pradesh & Chhattisgarh", "Maharashtra & Goa", "Mumbai",
  "North East", "Odisha", "Punjab", "Rajasthan", "Tamil Nadu", "UP East",
  "UP West", "West Bengal",
];
const circleCode = (n) => n.toLowerCase().replaceAll("&", "and").replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");

const operators = [
  ["jio", "mobile", "Jio", "Jio", "#0B2A6F", "JIO", 10],
  ["airtel", "mobile", "Airtel", "Airtel", "#E40000", "A", 20],
  ["vi", "mobile", "Vi", "Vi", "#ED1C24", "Vi", 30],
  ["bsnl", "mobile", "BSNL", "BSNL", "#003399", "BSNL", 40],
  ["mtnl", "mobile", "MTNL", "MTNL", "#0055A5", "MTNL", 50],
  ["tata_play", "dth", "Tata Play", "Tata Play", "#1B4FA0", "TP", 10],
  ["airtel_dth", "dth", "Airtel Digital TV", "Airtel DTH", "#E40000", "AD", 20],
  ["dish", "dth", "Dish TV", "Dish", "#ED1C24", "DT", 30],
  ["sun_direct", "dth", "Sun Direct", "Sun Direct", "#F26522", "SD", 40],
  ["d2h", "dth", "d2h", "d2h", "#6A1B9A", "d2h", 50],
];

const mobilePlans = {
  jio: [
    [14900, "20 days", "1 GB/day", "1 GB/day · unlimited calls · 100 SMS/day"],
    [19900, "28 days", "1.5 GB/day", "1.5 GB/day · unlimited calls · 100 SMS/day"],
    [23900, "28 days", "2 GB/day", "2 GB/day · unlimited calls · 100 SMS/day"],
    [29900, "28 days", "2 GB/day", "2 GB/day · unlimited 5G · JioCinema"],
    [34900, "28 days", "2.5 GB/day", "2.5 GB/day · unlimited calls · JioTV"],
    [39900, "56 days", "2 GB/day", "2 GB/day · unlimited calls · 100 SMS/day"],
    [44900, "84 days", "2 GB/day", "2 GB/day · unlimited calls · JioCinema"],
    [71900, "84 days", "2 GB/day", "2 GB/day · unlimited 5G · JioSaavn"],
    [10100, "Top-up", "", "₹101 talktime top-up"],
    [20100, "Top-up", "", "₹201 talktime top-up"],
  ],
  airtel: [
    [15500, "24 days", "1 GB/day", "1 GB/day · unlimited calls · 100 SMS/day"],
    [19900, "28 days", "1.5 GB/day", "1.5 GB/day · unlimited calls · Hello Tunes"],
    [23900, "28 days", "2 GB/day", "2 GB/day · unlimited calls · 100 SMS/day"],
    [29900, "28 days", "2 GB/day", "2 GB/day · unlimited 5G · Xstream Play"],
    [35900, "28 days", "2.5 GB/day", "2.5 GB/day · unlimited calls · Disney+ Hotstar"],
    [39900, "56 days", "2 GB/day", "2 GB/day · unlimited calls · 100 SMS/day"],
    [49900, "84 days", "2 GB/day", "2 GB/day · unlimited calls · Xstream Play"],
    [83900, "84 days", "2.5 GB/day", "2.5 GB/day · unlimited 5G · OTT bundle"],
    [10000, "Top-up", "", "₹100 talktime top-up"],
    [20000, "Top-up", "", "₹200 talktime top-up"],
  ],
  vi: [
    [14900, "20 days", "1 GB/day", "1 GB/day · unlimited calls · 100 SMS/day"],
    [19900, "28 days", "1.5 GB/day", "1.5 GB/day · unlimited calls · 100 SMS/day"],
    [23900, "28 days", "2 GB/day", "2 GB/day · unlimited calls · Weekend rollover"],
    [29900, "28 days", "2 GB/day", "2 GB/day · unlimited calls · Vi Movies & TV"],
    [34900, "28 days", "2.5 GB/day", "2.5 GB/day · unlimited calls · 100 SMS/day"],
    [39900, "56 days", "2 GB/day", "2 GB/day · unlimited calls · 100 SMS/day"],
    [44900, "84 days", "1.5 GB/day", "1.5 GB/day · unlimited calls · Vi Movies & TV"],
    [71900, "84 days", "2 GB/day", "2 GB/day · unlimited calls · 100 SMS/day"],
    [10000, "Top-up", "", "₹100 talktime top-up"],
  ],
  bsnl: [
    [9900, "26 days", "1 GB/day", "1 GB/day · unlimited calls · 100 SMS/day"],
    [14900, "30 days", "1 GB/day", "1 GB/day · unlimited calls · 100 SMS/day"],
    [19900, "52 days", "1 GB/day", "1 GB/day · unlimited calls · 100 SMS/day"],
    [24900, "90 days", "1 GB/day", "1 GB/day · unlimited calls · 100 SMS/day"],
    [29900, "90 days", "2 GB/day", "2 GB/day · unlimited calls · 100 SMS/day"],
    [11000, "Top-up", "", "₹110 talktime top-up"],
  ],
  mtnl: [
    [19900, "30 days", "1.5 GB/day", "1.5 GB/day · unlimited local calls"],
    [29900, "30 days", "2 GB/day", "2 GB/day · unlimited calls · 100 SMS/day"],
    [49900, "90 days", "2 GB/day", "2 GB/day · unlimited calls · 100 SMS/day"],
  ],
};

const dthPlans = {
  tata_play: [
    [19900, "30 days", "", "Hindi Lite · 100+ channels"],
    [29900, "30 days", "", "Hindi Value · 150+ channels"],
    [39900, "30 days", "", "Hindi Value HD · 170+ channels"],
    [49900, "30 days", "", "Premium HD · 250+ channels"],
    [59900, "30 days", "", "Sports & movies HD pack"],
  ],
  airtel_dth: [
    [19900, "30 days", "", "Value pack · 100+ channels"],
    [29900, "30 days", "", "Family pack · 150+ channels"],
    [39900, "30 days", "", "HD family pack · 180+ channels"],
    [49900, "30 days", "", "Sports and entertainment HD"],
  ],
  dish: [
    [19900, "30 days", "", "Dish Lite · 100+ channels"],
    [29900, "30 days", "", "Dish Family · 150+ channels"],
    [39900, "30 days", "", "Dish HD · 180+ channels"],
  ],
  sun_direct: [
    [19900, "30 days", "", "South value pack"],
    [29900, "30 days", "", "South family HD"],
    [44900, "30 days", "", "South premium HD"],
  ],
  d2h: [
    [19900, "30 days", "", "d2h Value · 100+ channels"],
    [29900, "30 days", "", "d2h Family · 150+ channels"],
    [39900, "30 days", "", "d2h HD pack"],
  ],
};

const billers = {
  fastag: [
    ["fastag_icici", "ICICI Bank FASTag", "ICICI", "All India", true],
    ["fastag_hdfc", "HDFC Bank FASTag", "HDFC", "All India", true],
    ["fastag_sbi", "SBI FASTag", "SBI", "All India", true],
    ["fastag_axis", "Axis Bank FASTag", "Axis", "All India", true],
    ["fastag_paytm", "Paytm FASTag", "Paytm", "All India", true],
    ["fastag_airtel", "Airtel Payments Bank FASTag", "Airtel", "All India", true],
    ["fastag_idfc", "IDFC FIRST Bank FASTag", "IDFC", "All India", true],
    ["fastag_kotak", "Kotak Mahindra FASTag", "Kotak", "All India", true],
    ["fastag_bob", "Bank of Baroda FASTag", "BOB", "All India", true],
    ["fastag_ihmcl", "NETC / IHMCL FASTag", "NETC", "All India", true],
  ],
  ev: [
    ["ev_tata_power", "Tata Power EZ Charge", "Tata Power", "All India", true],
    ["ev_statiq", "Statiq Charging", "Statiq", "All India", true],
    ["ev_chargezone", "ChargeZone", "ChargeZone", "All India", true],
    ["ev_jiobp", "Jio-bp pulse", "Jio-bp", "All India", true],
    ["ev_ather", "Ather Grid", "Ather", "All India", true],
  ],
  electricity: [
    ["elec_mseb", "Maharashtra State Electricity Board", "MSEB", "Maharashtra", true],
    ["elec_tata_power", "Tata Power Mumbai", "Tata Power", "Maharashtra", true],
    ["elec_adani_mumbai", "Adani Electricity Mumbai", "Adani", "Maharashtra", true],
    ["elec_bses_rajdhani", "BSES Rajdhani", "BSES", "Delhi", true],
    ["elec_bses_yamuna", "BSES Yamuna", "BSES", "Delhi", true],
    ["elec_bescom", "BESCOM", "BESCOM", "Karnataka", true],
    ["elec_tneb", "Tamil Nadu Electricity Board", "TNEB", "Tamil Nadu", true],
    ["elec_uppcl", "UPPCL", "UPPCL", "Uttar Pradesh", true],
    ["elec_cesc", "CESC Kolkata", "CESC", "West Bengal", true],
    ["elec_pspcl", "PSPCL", "PSPCL", "Punjab", true],
    ["elec_kseb", "KSEB", "KSEB", "Kerala", true],
    ["elec_torrent_ahmedabad", "Torrent Power Ahmedabad", "Torrent", "Gujarat", true],
    ["elec_mpeb", "MPPKVVCL (MPEB)", "MPEB", "Madhya Pradesh", true],
    ["elec_cesu", "CESU Odisha", "CESU", "Odisha", true],
    ["elec_apspdcl", "APSPDCL", "APSPDCL", "Andhra Pradesh", true],
  ],
  water: [
    ["water_djb", "Delhi Jal Board", "DJB", "Delhi", true],
    ["water_bwssb", "BWSSB Bengaluru", "BWSSB", "Karnataka", true],
    ["water_mjp", "Mumbai Water (MJP)", "MJP", "Maharashtra", true],
    ["water_hmwssb", "Hyderabad Water Board", "HMWSSB", "Telangana", true],
    ["water_pmc", "Pune Municipal Water", "PMC", "Maharashtra", true],
    ["water_kmc", "Kolkata Municipal Water", "KMC", "West Bengal", true],
  ],
  piped_gas: [
    ["gas_mgl", "Mahanagar Gas", "MGL", "Maharashtra", true],
    ["gas_igl", "Indraprastha Gas", "IGL", "Delhi NCR", true],
    ["gas_adani_total", "Adani Total Gas", "Adani", "Gujarat", true],
    ["gas_gujarat", "Gujarat Gas", "GGL", "Gujarat", true],
    ["gas_torrent", "Torrent Gas", "Torrent", "Uttar Pradesh", true],
  ],
  cable_tv: [
    ["cable_hathway", "Hathway", "Hathway", "All India", false],
    ["cable_den", "DEN Networks", "DEN", "All India", false],
    ["cable_siti", "Siti Networks", "Siti", "All India", false],
    ["cable_gtpl", "GTPL", "GTPL", "Gujarat", false],
    ["cable_fastway", "Fastway", "Fastway", "Punjab", false],
  ],
  broadband: [
    ["bb_jiofiber", "JioFiber", "Jio", "All India", true],
    ["bb_airtel", "Airtel Xstream Fiber", "Airtel", "All India", true],
    ["bb_act", "ACT Fibernet", "ACT", "All India", true],
    ["bb_bsnl", "BSNL Broadband", "BSNL", "All India", true],
    ["bb_hathway", "Hathway Broadband", "Hathway", "All India", true],
    ["bb_excitel", "Excitel", "Excitel", "All India", true],
  ],
  landline: [
    ["ll_airtel", "Airtel Landline", "Airtel", "All India", true],
    ["ll_bsnl", "BSNL Landline", "BSNL", "All India", true],
    ["ll_mtnl_delhi", "MTNL Delhi", "MTNL", "Delhi", true],
    ["ll_mtnl_mumbai", "MTNL Mumbai", "MTNL", "Maharashtra", true],
    ["ll_jio", "Jio Fixed Voice", "Jio", "All India", true],
  ],
  lpg: [
    ["lpg_indane", "Indane (IndianOil)", "Indane", "All India", true],
    ["lpg_hp", "HP Gas", "HP Gas", "All India", true],
    ["lpg_bharat", "Bharat Gas", "Bharat", "All India", true],
  ],
  credit_card: [
    ["cc_hdfc", "HDFC Bank Credit Card", "HDFC", "All India", true],
    ["cc_icici", "ICICI Bank Credit Card", "ICICI", "All India", true],
    ["cc_sbi", "SBI Card", "SBI", "All India", true],
    ["cc_axis", "Axis Bank Credit Card", "Axis", "All India", true],
    ["cc_kotak", "Kotak Credit Card", "Kotak", "All India", true],
    ["cc_amex", "American Express", "Amex", "All India", true],
    ["cc_rbl", "RBL Bank Credit Card", "RBL", "All India", true],
    ["cc_idfc", "IDFC FIRST Credit Card", "IDFC", "All India", true],
  ],
  loan: [
    ["loan_bajaj", "Bajaj Finserv", "Bajaj", "All India", true],
    ["loan_hdfc", "HDFC Loans", "HDFC", "All India", true],
    ["loan_tata", "Tata Capital", "Tata", "All India", true],
    ["loan_idfc", "IDFC FIRST Loans", "IDFC", "All India", true],
    ["loan_chola", "Chola Finance", "Chola", "All India", true],
    ["loan_muthoot", "Muthoot Finance", "Muthoot", "All India", true],
  ],
  insurance: [
    ["ins_lic", "LIC of India", "LIC", "All India", true],
    ["ins_hdfc_life", "HDFC Life", "HDFC Life", "All India", true],
    ["ins_icici_pru", "ICICI Prudential Life", "ICICI Pru", "All India", true],
    ["ins_sbi_life", "SBI Life", "SBI Life", "All India", true],
    ["ins_max_life", "Max Life", "Max Life", "All India", true],
    ["ins_star_health", "Star Health", "Star", "All India", true],
    ["ins_new_india", "New India Assurance", "NIA", "All India", true],
  ],
  metro: [
    ["metro_delhi", "Delhi Metro Card", "DMRC", "Delhi", false],
    ["metro_mumbai", "Mumbai Metro Card", "MMRC", "Maharashtra", false],
    ["metro_bengaluru", "Namma Metro Card", "BMRCL", "Karnataka", false],
    ["metro_hyderabad", "Hyderabad Metro Card", "L&T Metro", "Telangana", false],
    ["metro_chennai", "Chennai Metro Card", "CMRL", "Tamil Nadu", false],
  ],
  gift_cards: [
    ["gift_amazon", "Amazon Pay Gift Card", "Amazon", "All India", false],
    ["gift_flipkart", "Flipkart Gift Card", "Flipkart", "All India", false],
    ["gift_googleplay", "Google Play Gift Card", "Google Play", "All India", false],
    ["gift_swiggy", "Swiggy Money", "Swiggy", "All India", false],
    ["gift_zomato", "Zomato Gift Card", "Zomato", "All India", false],
    ["gift_myntra", "Myntra Gift Card", "Myntra", "All India", false],
  ],
  municipal_taxes: [
    ["tax_bbmp", "BBMP Property Tax", "BBMP", "Karnataka", true],
    ["tax_mcd", "MCD Property Tax", "MCD", "Delhi", true],
    ["tax_bmc", "BMC Property Tax", "BMC", "Maharashtra", true],
    ["tax_ghmc", "GHMC Property Tax", "GHMC", "Telangana", true],
    ["tax_pmc", "Pune Property Tax", "PMC", "Maharashtra", true],
  ],
  municipal_services: [
    ["mun_bmc_services", "BMC Citizen Services", "BMC", "Maharashtra", false],
    ["mun_bbmp_services", "BBMP Citizen Services", "BBMP", "Karnataka", false],
    ["mun_mcd_services", "MCD Citizen Services", "MCD", "Delhi", false],
  ],
  housing: [
    ["housing_mygate", "MyGate Society Dues", "MyGate", "All India", false],
    ["housing_nobrokerhood", "NoBrokerHood Dues", "NoBrokerHood", "All India", false],
    ["housing_apnacomplex", "ApnaComplex Dues", "ApnaComplex", "All India", false],
    ["housing_adda", "ADDA Maintenance", "ADDA", "All India", false],
  ],
  clubs: [
    ["club_generic", "Club / association dues", "Club", "All India", false],
    ["club_sports", "Sports club membership", "Sports", "All India", false],
  ],
  education: [
    ["edu_school_fee", "School fees (generic)", "School", "All India", false],
    ["edu_college_fee", "College fees (generic)", "College", "All India", false],
    ["edu_coaching", "Coaching / tuition fees", "Coaching", "All India", false],
    ["edu_exam_fee", "Exam / application fee", "Exam", "All India", false],
  ],
  donation: [
    ["don_akshaya_patra", "Akshaya Patra", "APF", "All India", false],
    ["don_cry", "CRY", "CRY", "All India", false],
    ["don_goonj", "Goonj", "Goonj", "All India", false],
    ["don_giveindia", "GiveIndia", "Give", "All India", false],
  ],
  traffic_challan: [
    ["challan_delhi", "Delhi Traffic Police", "Delhi", "Delhi", false],
    ["challan_mumbai", "Mumbai Traffic Police", "Mumbai", "Maharashtra", false],
    ["challan_parivahan", "Parivahan e-Challan", "Parivahan", "All India", false],
  ],
  hospital: [
    ["hosp_apollo", "Apollo Hospitals", "Apollo", "All India", false],
    ["hosp_fortis", "Fortis Healthcare", "Fortis", "All India", false],
    ["hosp_max", "Max Healthcare", "Max", "All India", false],
    ["hosp_manipal", "Manipal Hospitals", "Manipal", "All India", false],
  ],
};

const coupons = [
  ["WELCOME10", "10% off your first payment", "Up to ₹50 off on payments above ₹99", "percent", 1000, 0, 5000, 9900, ["mobile", "dth", "electricity", "fastag", "broadband", "credit_card"], 0, 1],
  ["RECHARGE20", "Flat ₹20 off", "Flat ₹20 off mobile recharges above ₹199", "flat", 0, 2000, 0, 19900, ["mobile"], 0, 1],
  ["BILL50", "Flat ₹50 off bills", "Flat ₹50 off any bill above ₹500", "flat", 0, 5000, 0, 50000, ["electricity", "water", "piped_gas", "broadband", "credit_card", "insurance"], 200, 1],
  ["DTH15", "15% off DTH", "Up to ₹40 off DTH recharges", "percent", 1500, 0, 4000, 14900, ["dth"], 500, 2],
];

const banners = [
  ["Recharge in seconds", "Instant mobile and DTH top-ups, 24×7", null, "category", "mobile", 10],
  ["Pay bills, earn cashback", "Electricity, water, gas and more in one place", null, "category", "electricity", 20],
  ["Add money, pay instantly", "Top up your wallet with UPI and never miss a bill", null, "wallet", null, 30],
];

let sql = `-- Pay2Smart — seed catalogue (generated by scripts/generate-seed.mjs)
-- Demo catalogue for India. Review tariffs and biller coverage before going live.

insert into public.app_settings (id) values (1) on conflict (id) do nothing;

update public.app_settings set
  support_whatsapp = '919999999999',
  support_phone = '+919999999999',
  support_email = 'care@pay2smart.example',
  upi_vpa = 'pay2smart@upi',
  upi_name = 'Pay2Smart',
  provider_mode = 'demo',
  provider_name = 'demo'
where id = 1
  and support_whatsapp = '919999999999';

`;

sql += `insert into public.categories
  (id, name, group_name, kind, icon, badge, tagline, input_label, input_hint, input_type, commission_bps, sort_order)
values\n`;
sql += categories.map((c) =>
  `  (${q(c[0])}, ${q(c[1])}, ${q(c[2])}, ${q(c[3])}, ${q(c[4])}, ${c[5] === null ? "null" : q(c[5])}, ${q(c[6])}, ${q(c[7])}, ${q(c[8])}, ${q(c[9])}, ${c[10]}, ${c[11]})`
).join(",\n");
sql += `\non conflict (id) do update set
  name = excluded.name, group_name = excluded.group_name, kind = excluded.kind,
  icon = excluded.icon, badge = excluded.badge, tagline = excluded.tagline,
  input_label = excluded.input_label, input_hint = excluded.input_hint,
  input_type = excluded.input_type, commission_bps = excluded.commission_bps,
  sort_order = excluded.sort_order;\n\n`;

sql += `insert into public.circles (code, name, sort_order) values\n`;
sql += circles.map((c, i) => `  (${q(circleCode(c))}, ${q(c)}, ${(i + 1) * 10})`).join(",\n");
sql += `\non conflict (code) do update set name = excluded.name, sort_order = excluded.sort_order;\n\n`;

sql += `insert into public.operators (code, category_id, name, short_name, color, logo_text, sort_order) values\n`;
sql += operators.map((o) => `  (${q(o[0])}, ${q(o[1])}, ${q(o[2])}, ${q(o[3])}, ${q(o[4])}, ${q(o[5])}, ${o[6]})`).join(",\n");
sql += `\non conflict (code) do update set category_id = excluded.category_id, name = excluded.name,
  short_name = excluded.short_name, color = excluded.color, logo_text = excluded.logo_text,
  sort_order = excluded.sort_order;\n\n`;

const planRows = [];
for (const [op, rows] of Object.entries(mobilePlans)) {
  rows.forEach((r, i) => {
    planRows.push([op, null, r[0], "prepaid", r[1], r[2], r[3], i < 3, i * 10]);
  });
}
for (const [op, rows] of Object.entries(dthPlans)) {
  rows.forEach((r, i) => {
    planRows.push([op, null, r[0], "dth", r[1], r[2], r[3], i === 1, i * 10]);
  });
}
sql += `-- Plans are seeded once; delete and re-run this section after tariff changes.\n`;
sql += `insert into public.plans (operator_code, circle_code, amount_paise, plan_type, validity_label, data_label, description, is_popular, sort_order)\nselect v.* from (values\n`;
sql += planRows.map((p) => `  (${q(p[0])}, ${p[1] === null ? "null::text" : q(p[1])}, ${p[2]}, ${q(p[3])}, ${q(p[4])}, ${q(p[5])}, ${q(p[6])}, ${p[7]}, ${p[8]})`).join(",\n");
sql += `\n) as v(operator_code, circle_code, amount_paise, plan_type, validity_label, data_label, description, is_popular, sort_order)\nwhere not exists (select 1 from public.plans);\n\n`;

const billerRows = [];
for (const [cat, rows] of Object.entries(billers)) {
  rows.forEach((b, i) => {
    billerRows.push([cat, b[0], b[1], b[2], b[3], b[4], i * 10]);
  });
}
sql += `insert into public.billers
  (category_id, code, name, short_name, state, supports_fetch, sort_order)
values\n`;
sql += billerRows.map((b) =>
  `  (${q(b[0])}, ${q(b[1])}, ${q(b[2])}, ${q(b[3])}, ${q(b[4])}, ${b[5]}, ${b[6]})`
).join(",\n");
sql += `\non conflict (code) do update set category_id = excluded.category_id, name = excluded.name,
  short_name = excluded.short_name, state = excluded.state,
  supports_fetch = excluded.supports_fetch, sort_order = excluded.sort_order;\n\n`;

sql += `insert into public.coupons
  (code, title, description, discount_type, percent_bps, flat_paise, max_discount_paise,
   min_order_paise, categories, max_uses, per_user_limit)
values\n`;
sql += coupons.map((c) =>
  `  (${q(c[0])}, ${q(c[1])}, ${q(c[2])}, ${q(c[3])}, ${c[4]}, ${c[5]}, ${c[6]}, ${c[7]}, ${arr(c[8])}, ${c[9]}, ${c[10]})`
).join(",\n");
sql += `\non conflict (code) do update set title = excluded.title, description = excluded.description,
  discount_type = excluded.discount_type, percent_bps = excluded.percent_bps,
  flat_paise = excluded.flat_paise, max_discount_paise = excluded.max_discount_paise,
  min_order_paise = excluded.min_order_paise, categories = excluded.categories,
  per_user_limit = excluded.per_user_limit;\n\n`;

sql += `insert into public.banners (title, subtitle, image_url, action_type, action_value, sort_order)\nselect v.* from (values\n`;
sql += banners.map((b) => `  (${q(b[0])}, ${q(b[1])}, ${b[2] === null ? "null::text" : q(b[2])}, ${q(b[3])}, ${b[4] === null ? "null::text" : q(b[4])}, ${b[5]})`).join(",\n");
sql += `\n) as v(title, subtitle, image_url, action_type, action_value, sort_order)\nwhere not exists (select 1 from public.banners);\n\n`;

const contentPages = [
  [
    "privacy",
    "Privacy Policy",
    `Pay2Smart respects your privacy. We collect only the information needed to create your account and process recharges and bill payments: your name, email address, optional phone number, wallet activity and the bill details you enter.

We never store your card PIN, UPI PIN, net-banking password or biller passwords. Payment proof screenshots you upload are used only to verify wallet top-ups and are stored on Cloudflare R2.

We share the minimum required details with billers and payment partners to complete a transaction. We do not sell personal data. You can request a copy or deletion of your data by writing to support.

Cookies and local storage are used to keep you signed in and to remember your preferences. Contact us for any privacy request.`,
  ],
  [
    "terms",
    "Terms & Conditions",
    `By creating a Pay2Smart account you agree to use the service lawfully and to provide accurate recharge and bill details.

Wallet balance is a prepaid balance for buying services inside Pay2Smart. It is not a bank deposit and does not earn interest. Top-ups are verified manually; false payment proof may lead to suspension.

Recharges and bill payments are fulfilled through partner networks. If a transaction fails, the amount is refunded to your wallet. Cashback and coupon benefits are credited after a successful transaction.

We may pause a service for maintenance or decline a transaction that looks fraudulent. Accounts found abusing offers or chargebacks may be blocked. These terms are governed by Indian law.`,
  ],
  [
    "about",
    "About Pay2Smart",
    `Pay2Smart is an India-first recharge and bill payment app. One wallet pays your mobile, DTH, FASTag, electricity, water, gas, broadband, credit card, loan, insurance, metro, municipal and other bills.

We focus on three things: a clean experience, honest pricing and fast refunds. Payments are protected by a 4-digit TPIN and every transaction has a receipt in the app.

Pay2Smart is built with a Rust mobile app, a Supabase backend and a separate operations console for our support team.`,
  ],
  [
    "refunds",
    "Refund Policy",
    `If a recharge or bill payment fails at the biller, the full amount is credited back to your Pay2Smart wallet automatically, usually within minutes.

If the biller confirms success but you believe the service was not delivered, raise a support ticket with the order number within 7 days. We coordinate with the biller and update you in the ticket.

Wallet top-ups are verified manually. If a top-up is rejected because the UTR or screenshot could not be verified, no money is deducted from your wallet. Contact support with the UPI reference for a review.

Cashback already credited may be reversed if an order is refunded.`,
  ],
  [
    "contact",
    "Contact Us",
    `Customer support is available from the Support tab in the app.

WhatsApp: use the green WhatsApp button for the fastest reply.
Email: care@pay2smart.example
Phone: +91 99999 99999

Support hours: Monday to Saturday, 9:00 AM to 9:00 PM IST. Payment issues are prioritised.`,
  ],
  [
    "faq",
    "Frequently Asked Questions",
    `How long does a recharge take? Most mobile recharges complete in seconds. Bills can take a few minutes.

What if a payment fails? The money returns to your wallet automatically.

How do I add money? Open Wallet, enter an amount, pay the shown UPI ID or scan the QR, then submit the UTR and a screenshot. Our team verifies it.

I forgot my TPIN. Open Profile, Payment TPIN and set a new one. Staff will never ask for your TPIN.

Why is my top-up pending? Manual verification usually takes a few minutes during support hours. You will get a notification when it is approved.`,
  ],
];

sql += `-- ---------------------------------------------------------------------------
-- Legal / informational pages (editable from the admin website)
-- ---------------------------------------------------------------------------
insert into public.content_pages (slug, title, body) values\n`;
sql += contentPages
  .map(([slug, title, body]) => `  (${q(slug)}, ${q(title)}, ${q(body)})`)
  .join(",\n");
sql += `\non conflict (slug) do update set title = excluded.title, body = excluded.body;\n\n`;

sql += `update public.app_settings set
  app_tagline = 'Every bill. One wallet.',
  upi_instructions = 'Pay the exact amount to the UPI ID below, then submit the 12-digit UTR and a screenshot of the payment. Your wallet is credited after our team verifies it.',
  upi_qr_url = ''
where id = 1;\n`;

writeFileSync(join(root, "supabase/migrations/20261212000400_seed.sql"), sql);
console.log(`seed written: ${categories.length} categories, ${operators.length} operators, ${planRows.length} plans, ${billerRows.length} billers, ${coupons.length} coupons`);
